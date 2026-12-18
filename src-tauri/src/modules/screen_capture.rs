//! Screenshots for the companion and the desktop pet: the primary monitor, one window, or a
//! marked part of one monitor. What was asked for is what gets photographed: a window or monitor
//! that is gone is an error, never a picture of the whole screen instead.

use image::RgbaImage;
use serde_json::Value;

/// What to photograph (the tool call's arguments, shown to the user for approval).
#[derive(Debug, Clone, PartialEq)]
pub enum Target {
    /// The primary monitor.
    Screen,
    /// One window by its system id (`window_id`).
    Window(u32),
    /// The first window whose title or program contains this, lower-case (`window_title`).
    Titled(String),
    /// The monitor under this physical desktop position (`monitor: {x, y}`).
    Monitor(i32, i32),
}

/// A rectangle in pixels or, all values within `0..=1`, as shares of the picture.
type Region = (f64, f64, f64, f64);

/// Reads the tool call's arguments; a malformed target is refused rather than ignored.
pub fn parse(args: Option<&Value>) -> Result<(Target, Option<Region>), String> {
    let field = |name: &str| args.and_then(|v| v.get(name)).filter(|v| !v.is_null());
    let bad = || "Ungültiges Ziel für den Screenshot.".to_string();
    let target = if let Some(id) = field("window_id") {
        Target::Window(
            id.as_u64()
                .and_then(|id| u32::try_from(id).ok())
                .ok_or_else(bad)?,
        )
    } else if let Some(title) = field("window_title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Target::Titled(title.to_lowercase())
    } else if let Some(at) = field("monitor") {
        let axis = |name: &str| at.get(name).and_then(Value::as_f64).map(|v| v as i32);
        Target::Monitor(axis("x").ok_or_else(bad)?, axis("y").ok_or_else(bad)?)
    } else {
        Target::Screen
    };
    let region = match field("region") {
        Some(r) => {
            let number = |names: [&str; 2]| names.iter().find_map(|n| r.get(n)?.as_f64());
            let width = number(["width", "w"])
                .ok_or_else(|| "Screenshot-Region benötigt 'width'.".to_string())?;
            let height = number(["height", "h"])
                .ok_or_else(|| "Screenshot-Region benötigt 'height'.".to_string())?;
            let x = number(["x", "x"]).unwrap_or(0.0);
            let y = number(["y", "y"]).unwrap_or(0.0);
            Some((x, y, width, height))
        }
        None => None,
    };
    Ok((target, region))
}

/// Crops a pixel or normalized (`0..=1`) rectangle from an RGBA screenshot.
pub fn crop_image_region(
    img: &RgbaImage,
    (x, y, width, height): Region,
) -> Result<RgbaImage, String> {
    if ![x, y, width, height].iter().all(|v| v.is_finite())
        || x < 0.0
        || y < 0.0
        || width <= 0.0
        || height <= 0.0
    {
        return Err("Ungültiger Screenshot-Bereich.".to_string());
    }
    let (img_w, img_h) = img.dimensions();
    if img_w == 0 || img_h == 0 {
        return Err("Leeres Screenshot-Bild.".to_string());
    }
    let normalized = x <= 1.0 && y <= 1.0 && width <= 1.0 && height <= 1.0;
    let (sx, sy) = if normalized {
        (img_w as f64, img_h as f64)
    } else {
        (1.0, 1.0)
    };
    let (left, top) = ((x * sx).floor(), (y * sy).floor());
    if left >= img_w as f64 || top >= img_h as f64 {
        return Err("Screenshot-Bereich liegt außerhalb des Bildes.".to_string());
    }
    let (left, top) = (left as u32, top as u32);
    let w = ((width * sx).round() as u32).min(img_w - left);
    let h = ((height * sy).round() as u32).min(img_h - top);
    if w == 0 || h == 0 {
        return Err("Screenshot-Bereich ist leer.".to_string());
    }
    Ok(image::imageops::crop_imm(img, left, top, w, h).to_image())
}

/// Index of the rectangle (x, y, width, height) that holds the point.
fn holding(rects: &[(f64, f64, f64, f64)], x: f64, y: f64) -> Option<usize> {
    rects
        .iter()
        .position(|&(left, top, w, h)| x >= left && y >= top && x < left + w && y < top + h)
}

/// A monitor's place in physical pixels (xcap divides by the scale under Linux, not under Windows).
fn physical_rect(monitor: &xcap::Monitor) -> (f64, f64, f64, f64) {
    let scale = if cfg!(target_os = "linux") {
        f64::from(monitor.scale_factor().unwrap_or(1.0))
    } else {
        1.0
    };
    (
        f64::from(monitor.x().unwrap_or(0)) * scale,
        f64::from(monitor.y().unwrap_or(0)) * scale,
        f64::from(monitor.width().unwrap_or(0)) * scale,
        f64::from(monitor.height().unwrap_or(0)) * scale,
    )
}

fn capture_window(matches: impl Fn(&xcap::Window) -> bool) -> Result<RgbaImage, String> {
    let gone = || crate::err!("backend.companion.windowGone");
    let window = xcap::Window::all()
        .map_err(|_| gone())?
        .into_iter()
        .find(|w| !w.is_minimized().unwrap_or(false) && matches(w))
        .ok_or_else(gone)?;
    window
        .capture_image()
        .map_err(|e| format!("Fensteraufnahme fehlgeschlagen: {e}"))
}

fn capture(target: &Target) -> Result<RgbaImage, String> {
    let monitor = match target {
        Target::Window(id) => return capture_window(|w| w.id().is_ok_and(|w| w == *id)),
        Target::Titled(query) => {
            return capture_window(|w| {
                [w.title(), w.app_name()]
                    .into_iter()
                    .flatten()
                    .any(|name| name.to_lowercase().contains(query))
            });
        }
        Target::Monitor(x, y) => {
            let mut monitors = monitors()?;
            let rects: Vec<_> = monitors.iter().map(physical_rect).collect();
            holding(&rects, f64::from(*x), f64::from(*y)).map(|i| monitors.swap_remove(i))
        }
        Target::Screen => {
            let mut monitors = monitors()?;
            let primary = monitors
                .iter()
                .position(|m| m.is_primary().unwrap_or(false))
                .unwrap_or(0);
            (!monitors.is_empty()).then(|| monitors.swap_remove(primary))
        }
    };
    monitor
        .ok_or_else(|| "Kein aktiver Monitor für Screenshot gefunden.".to_string())?
        .capture_image()
        .map_err(|e| format!("Bildschirmaufnahme fehlgeschlagen: {e}"))
}

fn monitors() -> Result<Vec<xcap::Monitor>, String> {
    xcap::Monitor::all().map_err(|e| format!("Monitore konnten nicht abgefragt werden: {e}"))
}

/// Takes the screenshot the arguments describe, as a PNG `data:` URL.
pub async fn screenshot(args: Option<&Value>) -> Result<String, String> {
    let (target, region) = parse(args)?;
    // The platform capture blocks.
    tokio::task::spawn_blocking(move || {
        let mut img = capture(&target)?;
        if let Some(region) = region {
            img = crop_image_region(&img, region)?;
        }
        let mut png = std::io::Cursor::new(Vec::new());
        img.write_to(&mut png, image::ImageFormat::Png)
            .map_err(|e| format!("PNG-Konvertierung fehlgeschlagen: {e}"))?;
        use base64::Engine;
        let b64 = base64::engine::general_purpose::STANDARD.encode(png.into_inner());
        Ok(format!("data:image/png;base64,{b64}"))
    })
    .await
    .map_err(|e| format!("Tokio-Task fehlgeschlagen: {e}"))?
}

/// An open window of another program, to choose what the character sees in a voice call.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct OpenWindow {
    pub id: u32,
    pub title: String,
}

/// Smaller windows are helpers of the system or a program, nothing anyone wants to show.
const MIN_WINDOW_SIDE: u32 = 120;
/// So many windows are offered at most, the topmost first.
const MAX_WINDOWS: usize = 12;

/// The open windows of other programs, topmost first (none in a Wayland session, where programs
/// cannot see each other's windows).
pub fn open_windows() -> Vec<OpenWindow> {
    let own = std::process::id();
    let Ok(windows) = xcap::Window::all() else {
        return Vec::new();
    };
    windows
        .into_iter()
        .filter(|w| {
            w.pid().is_ok_and(|pid| pid != own)
                && !w.is_minimized().unwrap_or(true)
                && w.width().is_ok_and(|side| side >= MIN_WINDOW_SIDE)
                && w.height().is_ok_and(|side| side >= MIN_WINDOW_SIDE)
        })
        .filter_map(|w| {
            let title: String = w.title().ok()?.trim().chars().take(120).collect();
            // The desktop itself is a window under Windows.
            let shell = title.is_empty() || title == "Program Manager";
            (!shell).then_some(OpenWindow {
                id: w.id().ok()?,
                title,
            })
        })
        .take(MAX_WINDOWS)
        .collect()
}

/// Title of an open window (its program where it has none), `None` when it is gone or minimised.
pub fn window_title(id: u32) -> Option<String> {
    let window = xcap::Window::all()
        .ok()?
        .into_iter()
        .find(|w| w.id().is_ok_and(|w| w == id) && !w.is_minimized().unwrap_or(false))?;
    let name = window
        .title()
        .ok()
        .filter(|t| !t.trim().is_empty())
        .or_else(|| window.app_name().ok())?;
    Some(name.trim().chars().take(120).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn crops_normalized_and_pixel_regions_and_refuses_invalid_ones() {
        let img = RgbaImage::from_fn(200, 100, |x, y| image::Rgba([x as u8, y as u8, 255, 255]));
        let norm = crop_image_region(&img, (0.25, 0.5, 0.5, 0.5)).unwrap();
        assert_eq!(norm.dimensions(), (100, 50));
        assert_eq!(norm.get_pixel(0, 0).0, [50, 50, 255, 255]);
        let px = crop_image_region(&img, (10.0, 20.0, 400.0, 30.0)).unwrap();
        assert_eq!(px.dimensions(), (190, 30));
        assert_eq!(px.get_pixel(0, 0).0, [10, 20, 255, 255]);
        assert!(crop_image_region(&img, (-1.0, 0.0, 10.0, 10.0)).is_err());
        assert!(crop_image_region(&img, (0.0, 0.0, 0.0, 10.0)).is_err());
        assert!(crop_image_region(&img, (200.0, 0.0, 10.0, 10.0)).is_err());
    }

    #[test]
    fn reads_the_target_and_refuses_a_broken_one() {
        assert_eq!(parse(None).unwrap(), (Target::Screen, None));
        assert_eq!(parse(Some(&json!({}))).unwrap().0, Target::Screen);
        // The title beside an id only tells the user what they approve.
        let window = json!({ "window_id": 42, "window_title": "Editor" });
        assert_eq!(parse(Some(&window)).unwrap().0, Target::Window(42));
        let area = json!({ "monitor": { "x": -900, "y": 500 }, "region": { "x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4 } });
        assert_eq!(
            parse(Some(&area)).unwrap(),
            (Target::Monitor(-900, 500), Some((0.1, 0.2, 0.3, 0.4)))
        );
        assert!(parse(Some(&json!({ "window_id": "42" }))).is_err());
        assert!(parse(Some(&json!({ "monitor": { "x": 1 } }))).is_err());
        assert!(parse(Some(&json!({ "region": { "x": 1 } }))).is_err());
    }

    #[test]
    fn a_point_belongs_to_one_monitor_or_none() {
        let rects = [(0.0, 0.0, 1920.0, 1080.0), (-1280.0, 0.0, 1280.0, 1024.0)];
        assert_eq!(holding(&rects, 10.0, 10.0), Some(0));
        assert_eq!(holding(&rects, -10.0, 10.0), Some(1));
        assert_eq!(holding(&rects, 1920.0, 10.0), None);
    }

    #[tokio::test]
    async fn a_missing_window_is_an_error_not_the_whole_screen() {
        let args = json!({ "window_title": "kein-fenster-heisst-so-7f3a91" });
        assert!(screenshot(Some(&args)).await.is_err());
        assert!(
            screenshot(Some(&json!({ "window_id": 4_294_967_295u32 })))
                .await
                .is_err()
        );
    }

    /// Photographs the window named in `OTAKUSOUL_SHOT_TITLE` into `OTAKUSOUL_SHOT_FILE`.
    #[tokio::test]
    #[ignore = "needs a desktop"]
    async fn photographs_a_window() {
        let title = std::env::var("OTAKUSOUL_SHOT_TITLE").unwrap();
        let url = screenshot(Some(&json!({ "window_title": title })))
            .await
            .unwrap();
        use base64::Engine;
        let png = base64::engine::general_purpose::STANDARD
            .decode(url.split_once(',').unwrap().1)
            .unwrap();
        std::fs::write(std::env::var("OTAKUSOUL_SHOT_FILE").unwrap(), png).unwrap();
    }
}
