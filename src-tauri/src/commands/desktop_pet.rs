//! Desktop pet: the active 3D avatar in its own transparent, borderless window on the desktop.
//!
//! The window loads `index.html?pet=true`. A click-through window gets no mouse events, so it
//! could not tell when the pointer is back over the avatar; a background thread therefore sends
//! the global pointer position (`pet:cursor`), and the pet decides per frame whether the pixel
//! under it belongs to the avatar.

use crate::state::AppState;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

pub const PET_LABEL: &str = "desktop_pet";
/// The second, decorative pet (a guest figure; no chat, no inner state of its own).
pub const GUEST_LABEL: &str = "desktop_pet_guest";
/// The toy ball the user throws for the pet.
const BALL_LABEL: &str = "pet_ball";
/// Covers one monitor while the user marks what the pet shall look at.
const PICKER_LABEL: &str = "pet_picker";
/// Both pet windows, the main one first.
#[cfg(windows)]
const PET_LABELS: [&str; 2] = [PET_LABEL, GUEST_LABEL];

/// Pointer polling rate: smooth enough for head tracking, cheap for the main thread.
const CURSOR_INTERVAL: std::time::Duration = std::time::Duration::from_millis(33);

/// Where the pet window last stood and how large it was (remembered by the interface).
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PetPlacement {
    /// Physical screen position of the window's top-left corner.
    pub x: Option<i32>,
    pub y: Option<i32>,
    /// Logical window size.
    pub width: f64,
    pub height: f64,
}

/// Pointer relative to the pet window, in logical pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
struct PetCursor {
    x: f64,
    y: f64,
    inside: bool,
    /// Left mouse button held (Windows, Linux over X11); the pet ends a drag and throws on release.
    button: Option<bool>,
    /// Whether clicks may go through the window's empty parts (false in a Wayland session,
    /// where the position above stands still over other programs).
    through: bool,
    /// Global pointer position (physical px) and when it was read (ms on this thread's
    /// clock): the speed of a throw, measured here rather than from late window events.
    gx: f64,
    gy: f64,
    t: f64,
}

fn notify_open(app: &AppHandle, open: bool) {
    let _ = app.emit_to("main", "pet:visibility", open);
}

/// Bottom right of the primary work area (above the taskbar / dock).
fn default_position(app: &AppHandle, width: f64, height: f64) -> Option<(i32, i32)> {
    let monitor = app.primary_monitor().ok().flatten()?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let (w, h) = ((width * scale) as i32, (height * scale) as i32);
    let margin = (24.0 * scale) as i32;
    Some((
        area.position.x + area.size.width as i32 - w - margin,
        area.position.y + area.size.height as i32 - h,
    ))
}

/// A remembered position counts only while its top-left part is still on a monitor.
fn position_on_screen(app: &AppHandle, x: i32, y: i32) -> bool {
    let Ok(monitors) = app.available_monitors() else {
        return false;
    };
    monitors.iter().any(|m| {
        let (pos, size) = (m.position(), m.size());
        x + 40 >= pos.x
            && y + 40 >= pos.y
            && x + 40 <= pos.x + size.width as i32
            && y + 40 <= pos.y + size.height as i32
    })
}

fn spawn_cursor_watch(app: AppHandle, label: &'static str) {
    std::thread::spawn(move || {
        let mut last: Option<PetCursor> = None;
        let clock = std::time::Instant::now();
        loop {
            std::thread::sleep(CURSOR_INTERVAL);
            let Some(window) = app.get_webview_window(label) else {
                break;
            };
            if !window.is_visible().unwrap_or(false) {
                last = None;
                continue;
            }
            let (Ok(cursor), Ok(origin), Ok(size), Ok(scale)) = (
                app.cursor_position(),
                window.inner_position(),
                window.inner_size(),
                window.scale_factor(),
            ) else {
                continue;
            };
            // KDE Wayland: XWayland's pointer stands still over other programs, KWin's does not.
            #[cfg(target_os = "linux")]
            let cursor = {
                crate::modules::kwin_bridge::set_scale(scale);
                crate::modules::kwin_bridge::cursor()
                    .map(|(x, y)| tauri::PhysicalPosition::new(x, y))
                    .unwrap_or(cursor)
            };
            let through = crate::modules::desktop_windows::click_through_reliable();
            let x = (cursor.x - origin.x as f64) / scale;
            let y = (cursor.y - origin.y as f64) / scale;
            let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);
            let next = PetCursor {
                x,
                y,
                inside: x >= 0.0 && y >= 0.0 && x < w && y < h,
                button: crate::modules::desktop_windows::primary_button_down(),
                through,
                gx: cursor.x,
                gy: cursor.y,
                t: clock.elapsed().as_secs_f64() * 1000.0,
            };
            let moved = last.is_none_or(|prev| {
                (prev.x - next.x).abs() > 0.5
                    || (prev.y - next.y).abs() > 0.5
                    || prev.inside != next.inside
                    || prev.button != next.button
                    || prev.through != next.through
                    // While the window is dragged the pointer keeps its place in it.
                    || (prev.gx - next.gx).abs() > 0.5
                    || (prev.gy - next.gy).abs() > 0.5
            });
            if moved {
                let _ = window.emit_to(label, "pet:cursor", next);
                last = Some(next);
            }
        }
    });
}

/// Window edges are read this often: often enough that a pet riding on a dragged window keeps
/// up smoothly (a scan takes about a millisecond, and only changes are sent).
#[cfg(any(windows, target_os = "linux"))]
const PLATFORM_INTERVAL: std::time::Duration = std::time::Duration::from_millis(100);

/// Sends the top edges of the other windows (`pet:platforms`) and whether a fullscreen window or
/// the lock screen is in front (`pet:screen`) whenever they change, and every two seconds also
/// unchanged: the first ones may come before the pet's webview listens. On Linux the window
/// edges come from KWin (`kwin_bridge`, KDE Wayland only), elsewhere there none yet.
#[cfg(any(windows, target_os = "linux"))]
fn spawn_platform_watch(app: AppHandle, label: &'static str) {
    std::thread::spawn(move || {
        let mut last: Option<Vec<crate::modules::desktop_windows::Platform>> = None;
        let mut last_screen = crate::modules::desktop_windows::ScreenState::default();
        let mut tick: u32 = 0;
        loop {
            std::thread::sleep(PLATFORM_INTERVAL);
            tick = tick.wrapping_add(1);
            let repeat = tick.is_multiple_of(20);
            let Some(window) = app.get_webview_window(label) else {
                break;
            };
            if !window.is_visible().unwrap_or(false) {
                last = None;
                continue;
            }
            #[cfg(windows)]
            let own = window.hwnd().map(|h| h.0 as isize).unwrap_or_default();
            #[cfg(not(windows))]
            let own = 0;
            let mut state = crate::modules::desktop_windows::screen_state(own);
            if crate::modules::test_window::background() {
                // A test run goes on beside whatever the user plays: the pet neither steps back
                // for that game nor rises above it.
                state.fullscreen = false;
                state.locked = false;
            }
            let screen = crate::modules::desktop_windows::with_summon(state);
            if screen != last_screen || repeat {
                let _ = window.emit_to(label, "pet:screen", screen);
                // A game that is itself "always on top" covers the pet when it comes to the
                // front: the pet goes back above it, without taking the focus.
                #[cfg(windows)]
                if screen.fullscreen && !screen.locked {
                    crate::modules::desktop_windows::raise_above(own);
                }
                last_screen = screen;
            }
            #[cfg(windows)]
            let main = app
                .get_webview_window("main")
                .and_then(|w| w.hwnd().ok())
                .map(|h| h.0 as isize)
                .unwrap_or_default();
            #[cfg(not(windows))]
            let main = 0;
            let front = screen.focus;
            crate::modules::desktop_windows::note_window(
                front,
                main,
                crate::modules::desktop_windows::is_own_window(front),
            );
            let platforms = crate::modules::desktop_windows::scan(own);
            if last.as_ref() != Some(&platforms) || repeat {
                let _ = window.emit_to(label, "pet:platforms", &platforms);
                last = Some(platforms);
            }
        }
    });
}

/// Reads the loudness of the default output while the pet is shown and tells it whether music
/// plays (`pet:music`, bool) and when a beat falls (`pet:beat`).
#[cfg(windows)]
fn spawn_music_watch(app: AppHandle) {
    use crate::modules::desktop_audio::{BeatDetector, Meter};
    std::thread::spawn(move || {
        let mut meter: Option<Meter> = None;
        let mut detector = BeatDetector::default();
        let mut music = false;
        loop {
            let Some(window) = app.get_webview_window(PET_LABEL) else {
                break;
            };
            if !window.is_visible().unwrap_or(false) {
                meter = None;
                std::thread::sleep(std::time::Duration::from_millis(500));
                continue;
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
            if meter.is_none() {
                meter = Meter::open();
                if meter.is_none() {
                    // No output device (or none readable): look again later.
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    continue;
                }
            }
            let Some(peak) = meter.as_ref().and_then(Meter::peak) else {
                meter = None;
                continue;
            };
            let sample = detector.push(peak, std::time::Instant::now());
            // The guest dances along: both pets hear the same music.
            if let Some(playing) = sample.music {
                music = playing;
                for label in PET_LABELS {
                    let _ = app.emit_to(label, "pet:music", playing);
                }
            }
            if sample.beat && music {
                for label in PET_LABELS {
                    let _ = app.emit_to(label, "pet:beat", ());
                }
            }
            if let Some(level) = sample.level {
                for label in PET_LABELS {
                    let _ = app.emit_to(label, "pet:audio-level", level);
                }
            }
        }
    });
}

#[tauri::command]
pub async fn toggle_desktop_pet(
    app: AppHandle,
    state: State<'_, AppState>,
    enable: bool,
    placement: Option<PetPlacement>,
) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window(PET_LABEL) {
        if enable {
            let _ = window.show();
        } else {
            // Closed, not hidden: a hidden pet would keep its webview and the model in VRAM.
            let _ = window.destroy();
            // The guest only lives next to the pet.
            if let Some(guest) = app.get_webview_window(GUEST_LABEL) {
                let _ = guest.destroy();
            }
            if let Some(ball) = app.get_webview_window(BALL_LABEL) {
                let _ = ball.destroy();
            }
            end_pick(&app, None);
        }
    } else if enable {
        let (width, height) = placement
            .map(|p| (p.width.clamp(160.0, 900.0), p.height.clamp(220.0, 1200.0)))
            .unwrap_or((300.0, 440.0));
        let remembered = placement
            .and_then(|p| p.x.zip(p.y))
            .filter(|&(x, y)| position_on_screen(&app, x, y));

        let mut builder = tauri::WebviewWindowBuilder::new(
            &app,
            PET_LABEL,
            tauri::WebviewUrl::App("index.html?pet=true".into()),
        )
        .title("OtakuSoul Pet")
        .inner_size(width, height)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        // Opening the pet must not take the keyboard from the window the user works in.
        .focused(false);
        builder = crate::modules::test_window::prepare(builder);
        // All webviews of one process share the data folder (WebView2 refuses a second one).
        if let Some(home) = crate::modules::paths::isolated_home() {
            builder = builder.data_directory(home.join("webview"));
        }

        let window = builder
            .build()
            .map_err(|e| crate::err!("backend.companion.overlayWindow", error = e))?;
        if let Some((x, y)) = remembered.or_else(|| default_position(&app, width, height)) {
            let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
        }
        if crate::modules::test_window::background() {
            crate::modules::test_window::show(&window);
        }
        let handle = app.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::Destroyed = event {
                #[cfg(target_os = "linux")]
                std::thread::spawn(crate::modules::kwin_bridge::stop);
                handle
                    .state::<AppState>()
                    .companion_engine
                    .set_overlay_active(false);
                notify_open(&handle, false);
            }
        });
        spawn_cursor_watch(app.clone(), PET_LABEL);
        // KDE Wayland: pointer, fullscreen and window edges from KWin (D-Bus calls block).
        #[cfg(target_os = "linux")]
        std::thread::spawn(|| {
            if crate::modules::kwin_bridge::start() {
                tracing::info!("Desktop-Pet: KWin-Skript läuft");
            }
        });
        #[cfg(any(windows, target_os = "linux"))]
        spawn_platform_watch(app.clone(), PET_LABEL);
        #[cfg(windows)]
        spawn_music_watch(app.clone());
    }
    state.companion_engine.set_overlay_active(enable);
    notify_open(&app, enable);
    Ok(enable)
}

/// Opens or closes the guest pet: a second, decorative figure next to the pet (it needs the
/// pet to be open). It has no chat of its own; the main window feeds it its figure and the
/// pointer, window edges and music come from the same watchers as for the pet.
#[tauri::command]
pub async fn toggle_pet_guest(
    app: AppHandle,
    enable: bool,
    placement: Option<PetPlacement>,
) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window(GUEST_LABEL) {
        if enable {
            let _ = window.show();
        } else {
            let _ = window.destroy();
        }
        return Ok(enable);
    }
    if !enable || app.get_webview_window(PET_LABEL).is_none() {
        return Ok(false);
    }
    let (width, height) = placement
        .map(|p| (p.width.clamp(160.0, 900.0), p.height.clamp(220.0, 1200.0)))
        .unwrap_or((260.0, 380.0));
    let remembered = placement
        .and_then(|p| p.x.zip(p.y))
        .filter(|&(x, y)| position_on_screen(&app, x, y));
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        GUEST_LABEL,
        tauri::WebviewUrl::App("index.html?pet=true&guest=true".into()),
    )
    .title("OtakuSoul Pet Guest")
    .inner_size(width, height)
    .resizable(false)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .focused(false);
    builder = crate::modules::test_window::prepare(builder);
    if let Some(home) = crate::modules::paths::isolated_home() {
        builder = builder.data_directory(home.join("webview"));
    }
    let window = builder
        .build()
        .map_err(|e| crate::err!("backend.companion.overlayWindow", error = e))?;
    // Left of the pet's default place unless a position was remembered.
    let fallback = default_position(&app, width, height).map(|(x, y)| (x - (width as i32) - 40, y));
    if let Some((x, y)) = remembered.or(fallback) {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
    if crate::modules::test_window::background() {
        crate::modules::test_window::show(&window);
    }
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            let _ = handle.emit_to("main", "pet:guest-visibility", false);
        }
    });
    spawn_cursor_watch(app.clone(), GUEST_LABEL);
    #[cfg(any(windows, target_os = "linux"))]
    spawn_platform_watch(app.clone(), GUEST_LABEL);
    let _ = app.emit_to("main", "pet:guest-visibility", true);
    Ok(true)
}

/// Puts the toy ball on the desktop or takes it away: a small window of its own that the user
/// grabs and throws and the pet fetches (it needs the pet to be open).
#[tauri::command]
pub async fn toggle_pet_ball(
    app: AppHandle,
    enable: bool,
    placement: Option<PetPlacement>,
) -> Result<bool, String> {
    if let Some(window) = app.get_webview_window(BALL_LABEL) {
        if !enable {
            let _ = window.destroy();
        }
        return Ok(enable);
    }
    if !enable || app.get_webview_window(PET_LABEL).is_none() {
        return Ok(false);
    }
    // As `BALL_WINDOW` in `petBall.ts`.
    const SIZE: f64 = 56.0;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        BALL_LABEL,
        tauri::WebviewUrl::App("index.html?pet=true&ball=true".into()),
    )
    .title("OtakuSoul Ball")
    .inner_size(SIZE, SIZE)
    .resizable(false)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .focused(false);
    builder = crate::modules::test_window::prepare(builder);
    if let Some(home) = crate::modules::paths::isolated_home() {
        builder = builder.data_directory(home.join("webview"));
    }
    let window = builder
        .build()
        .map_err(|e| crate::err!("backend.companion.overlayWindow", error = e))?;
    let start = placement
        .and_then(|p| p.x.zip(p.y))
        .filter(|&(x, y)| position_on_screen(&app, x, y));
    if let Some((x, y)) = start.or_else(|| default_position(&app, SIZE, SIZE)) {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
    if crate::modules::test_window::background() {
        crate::modules::test_window::show(&window);
    }
    Ok(true)
}

/// Global shortcut for the pet: Ctrl+Alt+Shift+P (Cmd on macOS). Unusual on purpose – a global
/// shortcut takes the keys from every other program, and AltGr+P (= Ctrl+Alt) stays free.
#[cfg(desktop)]
pub const PET_SHORTCUT: &str = "CommandOrControl+Alt+Shift+P";
/// The second one: begins talking with the pet by microphone and ends it. Not T: JetBrains IDEs
/// and Photoshop use that one.
#[cfg(desktop)]
pub const PET_TALK_SHORTCUT: &str = "CommandOrControl+Alt+Shift+M";

/// Which of the pet's global shortcuts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PetKey {
    Toggle,
    Talk,
}

#[cfg(desktop)]
impl PetKey {
    const ALL: [PetKey; 2] = [PetKey::Toggle, PetKey::Talk];

    fn default_keys(self) -> &'static str {
        match self {
            PetKey::Toggle => PET_SHORTCUT,
            PetKey::Talk => PET_TALK_SHORTCUT,
        }
    }

    fn other(self) -> PetKey {
        match self {
            PetKey::Toggle => PetKey::Talk,
            PetKey::Talk => PetKey::Toggle,
        }
    }
}

/// Tray menu or shortcut: the main window toggles the pet, so its remembered state ("open at
/// start") stays in one place.
pub fn request_toggle(app: &AppHandle) {
    let _ = app.emit_to("main", "pet:toggle", ());
}

/// One of the pet's shortcuts was pressed.
#[cfg(desktop)]
pub fn shortcut_pressed(app: &AppHandle, pressed: &tauri_plugin_global_shortcut::Shortcut) {
    match pressed_key(pressed, chosen_shortcut) {
        Some(PetKey::Toggle) => toggle_pressed(app),
        Some(PetKey::Talk) => talk_pressed(app),
        None => {}
    }
}

#[cfg(desktop)]
fn pressed_key(
    pressed: &tauri_plugin_global_shortcut::Shortcut,
    chosen: impl Fn(PetKey) -> String,
) -> Option<PetKey> {
    PetKey::ALL.into_iter().find(|key| {
        chosen(*key)
            .parse::<tauri_plugin_global_shortcut::Shortcut>()
            .is_ok_and(|shortcut| shortcut.id() == pressed.id())
    })
}

/// The talk shortcut: the main window holds the conversation and begins or ends it; it also
/// learns whether the pet would step back from what is in front, to call it there.
#[cfg(desktop)]
fn talk_pressed(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        #[cfg(windows)]
        let own = pet_handle(&app);
        #[cfg(not(windows))]
        let own = 0;
        let screen = crate::modules::desktop_windows::screen_state(own);
        let _ = app.emit_to(
            "main",
            "pet:talk-key",
            serde_json::json!({ "fullscreen": screen.fullscreen, "ignored": screen.ignored }),
        );
    });
}

/// Over a fullscreen window or an ignored program: turns the pet's stepping back around or not.
#[tauri::command]
pub fn summon_pet(on: bool) {
    crate::modules::desktop_windows::set_summon(on);
}

/// The toggle shortcut: on and off - but over a fullscreen window (a game) or an ignored program,
/// where the pet steps back, it calls the pet there or sends it away again (`summoned`); a
/// closed pet opens and shows itself there.
#[cfg(desktop)]
fn toggle_pressed(app: &AppHandle) {
    let app = app.clone();
    // Reading what is in front may ask the session bus (Linux): not on the event loop.
    std::thread::spawn(move || {
        #[cfg(windows)]
        let own = app
            .get_webview_window(PET_LABEL)
            .and_then(|window| window.hwnd().ok())
            .map(|h| h.0 as isize)
            .unwrap_or_default();
        #[cfg(not(windows))]
        let own = 0;
        let screen = crate::modules::desktop_windows::screen_state(own);
        // The pet itself in front (clicked over the game): the game behind it still counts.
        let steps_back = screen.fullscreen
            || screen.ignored
            || (crate::modules::desktop_windows::own_in_front(own)
                && crate::modules::desktop_windows::steps_back_behind());
        tracing::info!(
            "Pet-Kürzel: Vollbild {}, ignoriert {}, Pet vorne {}, tritt zurück {steps_back}",
            screen.fullscreen,
            screen.ignored,
            crate::modules::desktop_windows::own_in_front(own)
        );
        if !steps_back {
            request_toggle(&app);
        } else if pet_shown(&app) {
            crate::modules::desktop_windows::flip_summon();
        } else {
            crate::modules::desktop_windows::set_summon(true);
            request_toggle(&app);
        }
    });
}

/// Is the pet window open and shown?
fn pet_shown(app: &AppHandle) -> bool {
    app.get_webview_window(PET_LABEL)
        .and_then(|window| window.is_visible().ok())
        .unwrap_or(false)
}

/// "Komm her" from the tray (menu or double click): the open pet comes to the pointer.
pub fn request_come(app: &AppHandle) {
    if pet_shown(app) {
        let _ = app.emit_to(PET_LABEL, "pet:come", ());
    }
}

/// Windows' default double-click time; a single tray click waits this long while the pet is open.
const DOUBLE_CLICK: std::time::Duration = std::time::Duration::from_millis(500);
/// Counts tray clicks: a waiting single click only acts if no other click came meanwhile.
static TRAY_CLICKS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static LAST_DOUBLE_CLICK: std::sync::Mutex<Option<std::time::Instant>> =
    std::sync::Mutex::new(None);

/// Left click on the tray icon (released): brings the main window back. While the pet is open
/// it waits for a possible double click first, so calling the pet does not also pop up the app.
pub fn tray_click(app: &AppHandle) {
    use std::sync::atomic::Ordering;
    let click = TRAY_CLICKS.fetch_add(1, Ordering::SeqCst) + 1;
    // The release that belongs to a double click.
    let after_double = LAST_DOUBLE_CLICK
        .lock()
        .ok()
        .and_then(|last| *last)
        .is_some_and(|at| at.elapsed() < DOUBLE_CLICK);
    if after_double {
        return;
    }
    if !pet_shown(app) {
        show_main_window(app.clone());
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(DOUBLE_CLICK);
        if TRAY_CLICKS.load(Ordering::SeqCst) == click {
            show_main_window(app);
        }
    });
}

/// Double click on the tray icon (Windows): the open pet comes to the pointer.
pub fn tray_double_click(app: &AppHandle) {
    TRAY_CLICKS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    if let Ok(mut last) = LAST_DOUBLE_CLICK.lock() {
        *last = Some(std::time::Instant::now());
    }
    request_come(app);
}

/// File in the config folder with the shortcut the user chose (absent = the default).
#[cfg(desktop)]
fn shortcut_file(key: PetKey) -> std::path::PathBuf {
    crate::modules::paths::base_dirs().0.join(match key {
        PetKey::Toggle => "pet_shortcut.txt",
        PetKey::Talk => "pet_talk_shortcut.txt",
    })
}

/// The shortcut in use: the chosen one, else the default.
#[cfg(desktop)]
fn chosen_shortcut(key: PetKey) -> String {
    std::fs::read_to_string(shortcut_file(key))
        .map(|text| text.trim().to_string())
        .ok()
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| key.default_keys().to_string())
}

/// A shortcut another program holds already is no reason to fail the start.
#[cfg(desktop)]
pub fn register_shortcuts(app: &AppHandle) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    for key in PetKey::ALL {
        let shortcut = chosen_shortcut(key);
        if let Err(e) = app.global_shortcut().register(shortcut.as_str()) {
            tracing::warn!("Tastenkürzel {shortcut} für das Desktop-Pet nicht belegt: {e}");
        }
    }
}

/// Whether two combinations are the same keys (however they are written).
#[cfg(desktop)]
fn same_keys(a: &str, b: &str) -> bool {
    use tauri_plugin_global_shortcut::Shortcut;
    match (a.parse::<Shortcut>(), b.parse::<Shortcut>()) {
        (Ok(a), Ok(b)) => a.id() == b.id(),
        _ => false,
    }
}

/// One of the pet's shortcuts for the settings tab.
#[derive(serde::Serialize)]
pub struct PetShortcut {
    pub shortcut: String,
    pub default: String,
    /// Whether the system accepted it at the start (false: another program holds it).
    pub registered: bool,
}

#[cfg(desktop)]
fn shortcut_info(app: &AppHandle, key: PetKey) -> PetShortcut {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let shortcut = chosen_shortcut(key);
    let registered = shortcut
        .parse::<tauri_plugin_global_shortcut::Shortcut>()
        .map(|parsed| app.global_shortcut().is_registered(parsed))
        .unwrap_or(false)
        // Both the same (chosen before the second one existed): the keys show and hide it.
        && (key == PetKey::Toggle || !same_keys(&shortcut, &chosen_shortcut(key.other())));
    PetShortcut {
        shortcut,
        default: key.default_keys().to_string(),
        registered,
    }
}

#[cfg(not(desktop))]
fn shortcut_info(_app: &AppHandle, _key: PetKey) -> PetShortcut {
    PetShortcut {
        shortcut: String::new(),
        default: String::new(),
        registered: false,
    }
}

#[tauri::command]
pub fn get_pet_shortcut(app: AppHandle, key: PetKey) -> PetShortcut {
    shortcut_info(&app, key)
}

/// Chooses a new shortcut (empty = the default). A combination another program holds, or one
/// that does not parse, is refused and the old one stays.
#[tauri::command]
pub fn set_pet_shortcut(
    app: AppHandle,
    key: PetKey,
    shortcut: String,
) -> Result<PetShortcut, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
        let wanted = match shortcut.trim() {
            "" => key.default_keys().to_string(),
            text => text.to_string(),
        };
        let parsed: Shortcut = wanted.parse().map_err(|e| format!("{e}"))?;
        let old = chosen_shortcut(key);
        let taken = chosen_shortcut(key.other());
        if same_keys(&wanted, &taken) {
            return Err(crate::err!("backend.pet.shortcutSame"));
        }
        if old != wanted {
            let manager = app.global_shortcut();
            // Both the same so far: the other one keeps its keys.
            let old_is_own = !same_keys(&old, &taken);
            if old_is_own && let Ok(previous) = old.parse::<Shortcut>() {
                let _ = manager.unregister(previous);
            }
            if let Err(e) = manager.register(parsed) {
                // Back to the old one, which was free a moment ago.
                if old_is_own && let Ok(previous) = old.parse::<Shortcut>() {
                    let _ = manager.register(previous);
                }
                return Err(format!("{e}"));
            }
            let file = shortcut_file(key);
            if wanted == key.default_keys() {
                let _ = std::fs::remove_file(&file);
            } else {
                if let Some(dir) = file.parent() {
                    let _ = std::fs::create_dir_all(dir);
                }
                std::fs::write(&file, &wanted).map_err(|e| format!("{e}"))?;
            }
        }
    }
    #[cfg(not(desktop))]
    let _ = &shortcut;
    Ok(shortcut_info(&app, key))
}

/// "Back to OtakuSoul" from the pet's menu: also brings the main window back from the tray.
#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    crate::modules::main_window::bring_to_front(&app);
}

/// What the pet can be shown besides the whole screen.
#[derive(Debug, Serialize)]
pub struct PetLookTargets {
    /// The other program's window that was in front last.
    window: Option<PetLookWindow>,
    /// A part of the screen can be marked (not in a Wayland session, where no window can be
    /// placed over a monitor; not yet on macOS).
    area: bool,
}

#[derive(Debug, Serialize)]
struct PetLookWindow {
    id: u32,
    title: String,
}

#[tauri::command]
pub async fn get_pet_look_targets() -> Result<PetLookTargets, String> {
    #[cfg(target_os = "linux")]
    let placeable = !crate::modules::desktop_windows::wayland_session();
    #[cfg(not(target_os = "linux"))]
    let placeable = cfg!(windows);
    let window = tokio::task::spawn_blocking(move || {
        let id = crate::modules::desktop_windows::last_window().filter(|_| placeable)?;
        let title = crate::modules::screen_capture::window_title(id)?;
        Some(PetLookWindow { id, title })
    })
    .await
    .unwrap_or_default();
    Ok(PetLookTargets {
        window,
        area: placeable,
    })
}

/// The running pick's number; an older one's time limit does not end a newer pick.
static PICK: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
/// A picker nobody uses goes away by itself: it lies over everything.
const PICK_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(60);

/// Lays a see-through window over the pet's monitor on which the user marks what the pet shall
/// look at. It answers with `pet:picked` (shares of the monitor, `null` = cancelled). Returns the
/// monitor's middle (physical), by which the screenshot finds it again. Nothing is photographed
/// here: that still needs the approval.
#[tauri::command]
pub async fn open_pet_picker(app: AppHandle) -> Result<(i32, i32), String> {
    use std::sync::atomic::Ordering::SeqCst;
    let pet = app
        .get_webview_window(PET_LABEL)
        .ok_or_else(|| crate::err!("backend.pet.noMonitor"))?;
    end_pick(&app, None);
    let monitor = pet
        .current_monitor()
        .ok()
        .flatten()
        .ok_or_else(|| crate::err!("backend.pet.noMonitor"))?;
    let (at, size) = (*monitor.position(), *monitor.size());
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        PICKER_LABEL,
        tauri::WebviewUrl::App("index.html?pet=true&picker=true".into()),
    )
    .title("OtakuSoul")
    .resizable(false)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .visible(false);
    builder = crate::modules::test_window::prepare(builder);
    if let Some(home) = crate::modules::paths::isolated_home() {
        builder = builder.data_directory(home.join("webview"));
    }
    crate::modules::desktop_windows::set_picking(true);
    let window = builder.build().map_err(|e| {
        crate::modules::desktop_windows::set_picking(false);
        crate::err!("backend.companion.overlayWindow", error = e)
    })?;
    // Twice: crossing to a monitor with another scale may resize the window.
    for _ in 0..2 {
        let _ = window.set_position(at);
        let _ = window.set_size(size);
    }
    let handle = app.clone();
    window.on_window_event(move |event| match event {
        tauri::WindowEvent::Destroyed => crate::modules::desktop_windows::set_picking(false),
        // The user turned to something else.
        tauri::WindowEvent::Focused(false) if !crate::modules::test_window::background() => {
            end_pick(&handle, None);
        }
        _ => {}
    });
    crate::modules::test_window::show(&window);
    if !crate::modules::test_window::background() {
        let _ = window.set_focus();
    }
    let pick = PICK.fetch_add(1, SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(PICK_TIMEOUT).await;
        if PICK.load(SeqCst) == pick {
            end_pick(&app, None);
        }
    });
    Ok((at.x + size.width as i32 / 2, at.y + size.height as i32 / 2))
}

/// The marked part of the monitor, as shares of its size.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct PetPick {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// The picker reports: the marked part, or nothing (cancelled). Closes it.
#[tauri::command]
pub fn finish_pet_picker(app: AppHandle, area: Option<PetPick>) {
    end_pick(&app, area);
}

/// Closes an open picker and tells the pet; without one nothing happens.
fn end_pick(app: &AppHandle, area: Option<PetPick>) {
    static ENDING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let Some(picker) = ({
        let _one = ENDING.lock();
        app.get_webview_window(PICKER_LABEL)
            .filter(|_| crate::modules::desktop_windows::take_picking())
    }) else {
        return;
    };
    let _ = picker.destroy();
    let _ = app.emit_to(PET_LABEL, "pet:picked", area);
}

/// How the main window stood before the pet brought it up for an approval.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Before {
    Front,
    Behind,
    Minimized,
    Hidden,
}

static BEFORE_CONSENT: std::sync::Mutex<Option<Before>> = std::sync::Mutex::new(None);
/// Until a hidden window is really off the screen (the system's closing animation).
const STEP_ASIDE: std::time::Duration = std::time::Duration::from_millis(400);

/// Brings the main window up so the user can approve a look at the screen; `step_aside` puts it
/// back, since it would cover what the user wanted to show.
#[tauri::command]
pub fn show_main_for_consent(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let before = if !window.is_visible().unwrap_or(true) {
            Before::Hidden
        } else if window.is_minimized().unwrap_or(false) {
            Before::Minimized
        } else if window.is_focused().unwrap_or(false)
            || crate::modules::desktop_windows::main_in_front()
        {
            Before::Front
        } else {
            Before::Behind
        };
        if let Ok(mut noted) = BEFORE_CONSENT.lock() {
            *noted = Some(before);
        }
    }
    show_main_window(app);
}

/// Takes the main window off the screen before an approved look, if the pet had brought it up.
/// The returned value goes to `step_back` after the picture is taken.
pub async fn step_aside(app: &AppHandle) -> bool {
    let before = BEFORE_CONSENT.lock().ok().and_then(|mut b| b.take());
    let Some(window) = app.get_webview_window("main") else {
        return false;
    };
    let done = match before {
        None | Some(Before::Front) => return false,
        // Only Windows can put it back behind the others; elsewhere it goes to the taskbar.
        Some(Before::Behind) if !cfg!(windows) => window.minimize(),
        Some(Before::Minimized) => window.minimize(),
        Some(Before::Hidden | Before::Behind) => crate::modules::main_window::hide(&window),
    };
    if done.is_ok() {
        tokio::time::sleep(STEP_ASIDE).await;
    }
    cfg!(windows) && before == Some(Before::Behind)
}

/// Shows the main window again if it had been on the screen before the approval: behind the others,
/// as before. On top it would cover what the next look is meant to show.
pub fn step_back(app: &AppHandle, again: bool) {
    if again && let Some(window) = app.get_webview_window("main") {
        if crate::modules::test_window::show_behind(&window) {
            crate::modules::main_window::report(&window);
        } else {
            let _ = crate::modules::main_window::show(&window);
        }
    }
}

/// The approval was refused or ran out: the main window stays where it is.
pub fn forget_consent() {
    if let Ok(mut before) = BEFORE_CONSENT.lock() {
        *before = None;
    }
}

/// The programs the pet steps back for (like in fullscreen), by file name; sent by the pet
/// whenever its list changes. Only the verdict goes back (`pet:screen.ignored`).
#[tauri::command]
pub fn set_pet_ignored_apps(apps: Vec<String>) {
    crate::modules::desktop_windows::set_ignored_apps(&apps);
}

/// One short line of the pet about what just happened to it; nothing goes into the chat.
#[tauri::command]
pub async fn pet_remark(
    state: tauri::State<'_, crate::state::AppState>,
    request: crate::modules::pet_remark::PetRemarkRequest,
) -> Result<String, String> {
    use crate::modules::providers::{LlmProviderType, ProviderRegistry};
    if request.event != crate::modules::pet_remark::PetEvent::Screen {
        return crate::modules::pet_remark::remark(&state.inference_client, request).await;
    }
    // A look at the screen: only the picture the user approved, and only to a model that sees.
    let local = ProviderRegistry::detect_provider(&request.endpoint_url, request.provider.as_ref())
        == LlmProviderType::LocalLlama;
    let vision = !local
        || state
            .llama_manager
            .running_config()
            .await
            .and_then(|c| c.mmproj_path)
            .is_some_and(|p| !p.trim().is_empty());
    if !vision {
        return Err(crate::err!("backend.pet.noVision"));
    }
    // Taken only now: a model that cannot see does not use the picture up.
    let url = request
        .screen_call
        .as_deref()
        .and_then(|id| state.companion_engine.take_screen(id))
        .ok_or_else(|| crate::err!("backend.pet.noScreen"))?;
    let png = url
        .split_once(',')
        .and_then(|(_, b64)| {
            use base64::Engine;
            base64::engine::general_purpose::STANDARD.decode(b64).ok()
        })
        .ok_or_else(|| crate::err!("backend.pet.noScreen"))?;
    let screen = crate::modules::attachments::inline_image("screen", &png)?;
    crate::modules::pet_remark::remark_seeing(&state.inference_client, request, Some(screen)).await
}

/// One short line of the character about a mini-game move; nothing is stored, no chat touched.
#[tauri::command]
pub async fn game_remark(
    state: tauri::State<'_, crate::state::AppState>,
    request: crate::modules::game_remark::GameRemarkRequest,
) -> Result<String, String> {
    crate::modules::game_remark::remark(&state.inference_client, request).await
}

/// The guest pet answers what the user said to it (one bubble; nothing stored, no chat touched).
#[tauri::command]
pub async fn pet_guest_chat(
    state: tauri::State<'_, crate::state::AppState>,
    request: crate::modules::pet_guest_chat::PetGuestChatRequest,
) -> Result<String, String> {
    crate::modules::pet_guest_chat::reply(&state.inference_client, request).await
}

/// The program that was in front last (not the pet), for "ignore this program"; empty if unknown.
#[tauri::command]
pub fn get_pet_last_app() -> String {
    crate::modules::desktop_windows::last_app()
}

/// Average colours of the desktop beside the pet window (left, right), for the figure's lights;
/// `None` when the pet is closed or the system cannot say. Windows only; nothing is stored.
#[tauri::command]
pub fn sample_pet_ambient(app: AppHandle) -> Option<crate::modules::desktop_windows::Ambient> {
    let window = app.get_webview_window(PET_LABEL)?;
    if !window.is_visible().unwrap_or(false) {
        return None;
    }
    let position = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    crate::modules::desktop_windows::sample_ambient(
        position.x,
        position.y,
        size.width as i32,
        size.height as i32,
    )
}

/// When the user last pressed a key or moved the mouse (system tick, ms; only the time), for the
/// pet's break reminder; `None` where the system cannot say. Linux: a counter that goes up with
/// each input seen (from the session's idle time), not a tick.
#[tauri::command]
pub fn pet_input_stamp() -> Option<u32> {
    crate::modules::desktop_windows::last_input_tick()
}

/// The pet kicks the window it stands on: moves it `dx` physical px sideways (only when the user
/// allowed it in the pet's settings; at most 64 px; never maximised or fullscreen windows).
/// Windows and KDE Wayland (there the KWin script moves it within 100 ms).
#[tauri::command]
pub fn nudge_pet_window(app: AppHandle, id: String, dx: i32) -> bool {
    #[cfg(windows)]
    let own = app
        .get_webview_window(PET_LABEL)
        .and_then(|window| window.hwnd().ok())
        .map(|h| h.0 as isize)
        .unwrap_or_default();
    #[cfg(not(windows))]
    let own = {
        let _ = &app;
        0
    };
    crate::modules::desktop_windows::nudge_window(&id, dx, own)
}

fn pet_handle(app: &AppHandle) -> isize {
    #[cfg(windows)]
    {
        app.get_webview_window(PET_LABEL)
            .and_then(|window| window.hwnd().ok())
            .map(|h| h.0 as isize)
            .unwrap_or_default()
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        0
    }
}

/// Hide and seek: the windows the pet could hide behind (Windows; elsewhere an empty list, then
/// it hides at the side of the screen).
#[tauri::command]
pub fn pet_hiding_spots(app: AppHandle) -> Vec<crate::modules::desktop_windows::HidingSpot> {
    crate::modules::desktop_windows::hiding_spots(pet_handle(&app))
}

/// Hide and seek: the pet leaves "always on top" and goes right below the window `id`, so only
/// the part sticking out beside it can be seen. Whether it is behind it now (else it is on top
/// again).
#[tauri::command]
pub fn pet_hide_behind(app: AppHandle, id: String) -> bool {
    let Some(window) = app.get_webview_window(PET_LABEL) else {
        return false;
    };
    let _ = window.set_always_on_top(false);
    if crate::modules::desktop_windows::tuck_behind(pet_handle(&app), &id) {
        return true;
    }
    let _ = window.set_always_on_top(true);
    false
}

/// Hide and seek is over: the pet is on top of all windows again.
#[tauri::command]
pub fn pet_stop_hiding(app: AppHandle) {
    if let Some(window) = app.get_webview_window(PET_LABEL) {
        let _ = window.set_always_on_top(true);
    }
    #[cfg(windows)]
    crate::modules::desktop_windows::raise_above(pet_handle(&app));
}

/// The weather at the place the user typed for the pet (umbrella, snow); only asked when the
/// user switched the pet's weather on.
#[tauri::command]
pub async fn pet_weather(city: String) -> Result<crate::modules::pet_weather::PetWeather, String> {
    crate::modules::pet_weather::weather(&city).await
}

#[cfg(all(test, desktop))]
mod shortcut_tests {
    use super::*;
    use tauri_plugin_global_shortcut::Shortcut;

    fn keys(text: &str) -> Shortcut {
        text.parse().expect("gültiges Kürzel")
    }

    #[test]
    fn the_pressed_keys_decide_between_showing_and_talking() {
        let default = |key: PetKey| key.default_keys().to_string();
        assert_eq!(
            pressed_key(&keys(PET_SHORTCUT), default),
            Some(PetKey::Toggle)
        );
        assert_eq!(
            pressed_key(&keys(PET_TALK_SHORTCUT), default),
            Some(PetKey::Talk)
        );
        assert_eq!(pressed_key(&keys("Control+Alt+KeyQ"), default), None);
        // The same keys for both (chosen before the second one existed): show and hide wins.
        let same = |_: PetKey| PET_TALK_SHORTCUT.to_string();
        assert_eq!(
            pressed_key(&keys(PET_TALK_SHORTCUT), same),
            Some(PetKey::Toggle)
        );
    }

    #[test]
    fn the_same_keys_count_however_they_are_written() {
        assert!(same_keys("Control+Alt+Shift+KeyT", "Shift+Alt+Control+T"));
        assert!(!same_keys(PET_SHORTCUT, PET_TALK_SHORTCUT));
        assert!(!same_keys("", ""));
    }
}
