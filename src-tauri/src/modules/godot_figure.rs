//! The figure drawn by Godot (roadmap G2): one Godot process with a click-through window over all
//! monitors. The pet's webview computes everything (behaviour, pose, camera) and sends one frame
//! per drawn picture; this module starts the process, adds where the pet window stands and keeps
//! the figure window right below the pet window, which holds bubbles, menus and takes the clicks.
//!
//! Only Windows so far, and only where Godot was set up with `tools/fetch_godot.mjs`; everywhere
//! else `installed` is `None` and the pet draws itself as before.

use parking_lot::Mutex;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Answers of the figure for a pet window: `opened`, `failed` (with `reason`) or `lost`.
pub const EVENT: &str = "pet:figure";
/// Loading Godot and its add-ons takes one to three seconds; a cold disk longer.
const START_TIMEOUT: Duration = Duration::from_secs(30);
/// How often the window order and the monitors are checked.
#[cfg(windows)]
const WATCH_INTERVAL: Duration = Duration::from_millis(500);

/// Godot and the project it runs.
#[derive(Debug, Clone)]
pub struct Installed {
    pub godot: PathBuf,
    pub project: PathBuf,
}

/// Where Godot is, if it was set up: `OTAKUSOUL_GODOT` and `OTAKUSOUL_FIGURE_PROJECT`, in
/// development builds also the places `tools/fetch_godot.mjs` uses.
pub fn installed() -> Option<Installed> {
    if !cfg!(windows) {
        return None;
    }
    let var = |name: &str| std::env::var_os(name).map(PathBuf::from);
    #[cfg(debug_assertions)]
    let root = Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."));
    #[cfg(not(debug_assertions))]
    let root: Option<PathBuf> = None;
    let godot = var("OTAKUSOUL_GODOT").or_else(|| {
        Some(
            root.as_ref()?
                .join("target/godot/godot/Godot_v4.8-stable_win64.exe"),
        )
    })?;
    let project =
        var("OTAKUSOUL_FIGURE_PROJECT").or_else(|| Some(root.as_ref()?.join("figure")))?;
    // Without the class list of the first import the VRM add-on cannot be loaded.
    let ready = godot.is_file()
        && project.join("addons/vrm").is_dir()
        && project
            .join(".godot/global_script_class_cache.cfg")
            .is_file();
    ready.then_some(Installed { godot, project })
}

/// One pet window whose figure Godot draws.
#[derive(Debug, Default)]
struct Pet {
    #[cfg_attr(not(windows), allow(dead_code))]
    hwnd: isize,
    /// The newest frame sent; calls may overtake each other.
    sequence: u32,
    /// Where its content starts on the desktop, physical pixels.
    at: (i32, i32),
}

struct Running {
    out: Arc<Mutex<TcpStream>>,
    child: std::process::Child,
    #[cfg_attr(not(windows), allow(dead_code))]
    hwnd: isize,
    pets: BTreeMap<String, Pet>,
    /// All monitors as `win::desktop` describes them, and where the window is now.
    #[cfg_attr(not(windows), allow(dead_code))]
    desktop: Value,
    area: Area,
}

/// x, y, width and height on the desktop, physical pixels.
type Area = [i32; 4];
/// A single figure's window is this much wider and higher than its pet window (`ROOM` in
/// `streamed.gd`).
#[cfg(any(windows, test))]
const ROOM: (i32, i32) = (3, 2);

/// Where the figure window belongs: around a single pet window (a window over all monitors costs
/// hundreds of MB), over the whole desktop for more.
#[cfg(any(windows, test))]
fn area_for(pets: &[Area], desktop: Area) -> Area {
    let &[[x, y, width, height]] = pets else {
        return desktop;
    };
    let wide = (width * ROOM.0).clamp(2, 4096);
    let high = (height * ROOM.1).clamp(2, 4096);
    [x + (width - wide) / 2, y + (height - high) / 2, wide, high]
}

impl Running {
    /// Moves the figure window to where its figures are now.
    fn follow(&mut self) {
        #[cfg(windows)]
        {
            let pets: Vec<Area> = self
                .pets
                .values()
                .filter_map(|pet| win::client_area(pet.hwnd))
                .collect();
            let area = area_for(&pets, win::bounds(&self.desktop));
            if area != self.area {
                win::place(self.hwnd, area);
                self.area = area;
            }
        }
    }
}

static RUNNING: Mutex<Option<Running>> = Mutex::new(None);
/// Only one start at a time (two pets may ask together).
static STARTING: Mutex<()> = Mutex::new(());

/// One message per write: several threads write here, pieces of their lines must not mix.
fn send(out: &Mutex<TcpStream>, message: &str) -> std::io::Result<()> {
    let mut line = String::with_capacity(message.len() + 1);
    line.push_str(message);
    line.push('\n');
    out.lock().write_all(line.as_bytes())
}

/// Waits for the figure's greeting; it must know the one-time token.
fn greet(
    listener: &TcpListener,
    token: &str,
    mut ended: impl FnMut() -> bool,
) -> Result<(BufReader<TcpStream>, isize), String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + START_TIMEOUT;
    while Instant::now() < deadline {
        if ended() {
            return Err("Godot ended at once".into());
        }
        let Ok((stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(20));
            continue;
        };
        let prepared = stream
            .set_nonblocking(false)
            .and_then(|()| stream.set_nodelay(true))
            .and_then(|()| stream.set_read_timeout(Some(Duration::from_secs(5))));
        if prepared.is_err() {
            continue;
        }
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() {
            continue;
        }
        let hello: Value = serde_json::from_str(&line).unwrap_or_default();
        // Another local program knocking here does not stop the real one from coming.
        if hello["token"] != token {
            continue;
        }
        let _ = reader.get_ref().set_read_timeout(None);
        let hwnd = hello["window"].as_i64().unwrap_or_default() as isize;
        return Ok((reader, hwnd));
    }
    Err("Godot did not answer".into())
}

/// Starts Godot unless it runs; blocks until it is ready. `forward` gets `(pet window, answer)`.
fn ensure_running(forward: impl Fn(&str, Value) + Send + 'static) -> Result<(), String> {
    let _one = STARTING.lock();
    if RUNNING.lock().is_some() {
        return Ok(());
    }
    let place = installed().ok_or("Godot is not set up")?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = format!("{:032x}", rand::random::<u128>());
    let mut child = std::process::Command::new(&place.godot)
        .arg("--path")
        .arg(&place.project)
        .arg("res://app.tscn")
        .env("OTAKUSOUL_FIGURE_PORT", port.to_string())
        .env("OTAKUSOUL_FIGURE_TOKEN", &token)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let (reader, hwnd) = match greet(&listener, &token, || !matches!(child.try_wait(), Ok(None))) {
        Ok(ready) => ready,
        Err(e) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
    };
    let out = Arc::new(Mutex::new(
        reader.get_ref().try_clone().map_err(|e| e.to_string())?,
    ));
    #[cfg(windows)]
    {
        win::prepare(hwnd);
    }
    tracing::info!("Figur: Godot läuft (PID {})", child.id());
    let pid = child.id();
    *RUNNING.lock() = Some(Running {
        out: out.clone(),
        child,
        hwnd,
        pets: BTreeMap::new(),
        #[cfg(windows)]
        desktop: win::desktop(),
        #[cfg(not(windows))]
        desktop: Value::Null,
        area: [0; 4],
    });
    std::thread::spawn(move || read_answers(reader, pid, forward));
    #[cfg(windows)]
    std::thread::spawn(move || watch_windows(pid));
    Ok(())
}

/// Passes the figure's answers on until it is gone; then every open pet draws itself again.
fn read_answers(reader: BufReader<TcpStream>, pid: u32, forward: impl Fn(&str, Value)) {
    for line in reader.lines().map_while(Result::ok) {
        let Ok(answer) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if answer["type"] == "failed" {
            tracing::warn!("Figur: {}", answer["reason"]);
        }
        if let Some(id) = answer["id"].as_str() {
            forward(id, answer.clone());
        }
    }
    let Some(mut gone) = take(pid) else {
        return;
    };
    let _ = gone.child.kill();
    let _ = gone.child.wait();
    for id in gone.pets.keys() {
        tracing::warn!("Figur: Godot ist weg, {id} zeichnet wieder selbst");
        forward(id, json!({ "type": "lost" }));
    }
}

/// Takes the running figure out, if it is still the one with this process id.
fn take(pid: u32) -> Option<Running> {
    let mut running = RUNNING.lock();
    if running.as_ref().is_some_and(|r| r.child.id() == pid) {
        running.take()
    } else {
        None
    }
}

/// Keeps the figure window right below the pet windows and over all monitors.
#[cfg(windows)]
fn watch_windows(pid: u32) {
    loop {
        std::thread::sleep(WATCH_INTERVAL);
        let (hwnd, pets) = {
            let mut running = RUNNING.lock();
            let Some(now) = running.as_mut().filter(|r| r.child.id() == pid) else {
                return;
            };
            // Monitors come and go; the next picture tells Godot where its window is then.
            now.desktop = win::desktop();
            now.follow();
            let pets: Vec<isize> = now.pets.values().map(|p| p.hwnd).collect();
            (now.hwnd, pets)
        };
        win::stack(&pets, hwnd);
    }
}

/// Shows `model` for the pet window `id`. `open` comes from the pet: the file, its glTF nodes
/// in frame order and their rest places.
pub fn open(
    id: &str,
    hwnd: isize,
    at: (i32, i32),
    mut open: Value,
    forward: impl Fn(&str, Value) + Send + 'static,
) -> Result<(), String> {
    let path = open["path"].as_str().unwrap_or_default().to_owned();
    if !std::path::Path::new(&path).is_file() {
        return Err("no such model file".into());
    }
    ensure_running(forward)?;
    open["type"] = json!("open");
    open["id"] = json!(id);
    let mut running = RUNNING.lock();
    let now = running.as_mut().ok_or("Godot is gone")?;
    now.pets.insert(
        id.to_owned(),
        Pet {
            hwnd,
            sequence: 0,
            at,
        },
    );
    now.follow();
    #[cfg(windows)]
    {
        win::show(now.hwnd);
        let pets: Vec<isize> = now.pets.values().map(|p| p.hwnd).collect();
        win::stack(&pets, now.hwnd);
    }
    let out = now.out.clone();
    drop(running);
    send(&out, &open.to_string()).map_err(|e| e.to_string())
}

/// One picture: little-endian floats as `figureStream.ts` packs them, after a sequence number.
pub fn frame(id: &str, bytes: &[u8]) -> Result<(), String> {
    use base64::Engine;
    let (number, data) = bytes.split_first_chunk::<4>().ok_or("frame too short")?;
    let number = u32::from_le_bytes(*number);
    let mut running = RUNNING.lock();
    let now = running.as_mut().ok_or("Godot is gone")?;
    let pet = now.pets.get_mut(id).ok_or("no figure open")?;
    if number <= pet.sequence {
        return Ok(());
    }
    pet.sequence = number;
    #[cfg(windows)]
    if let Some(at) = win::client_origin(pet.hwnd) {
        pet.at = at;
    }
    let (x, y) = pet.at;
    now.follow();
    let [left, top, ..] = now.area;
    let out = now.out.clone();
    drop(running);
    let data = base64::engine::general_purpose::STANDARD.encode(data);
    // Both sides are plain (a window label, base64): no need to build a JSON tree 60 times a second.
    let message = format!(
        r#"{{"type":"frame","id":{},"left":{left},"top":{top},"x":{x},"y":{y},"data":"{data}"}}"#,
        json!(id)
    );
    send(&out, &message).map_err(|e| e.to_string())
}

/// The pet window moved: the figure follows at once, not only with its next picture.
pub fn moved(id: &str) {
    let mut running = RUNNING.lock();
    let Some(now) = running.as_mut() else { return };
    let Some(pet) = now.pets.get_mut(id) else {
        return;
    };
    #[cfg(windows)]
    if let Some(at) = win::client_origin(pet.hwnd) {
        pet.at = at;
    }
    let (x, y) = pet.at;
    now.follow();
    let [left, top, ..] = now.area;
    let out = now.out.clone();
    drop(running);
    let _ = send(
        &out,
        &json!({ "type": "at", "id": id, "left": left, "top": top, "x": x, "y": y }).to_string(),
    );
}

/// What the figure wears, which parts are hidden, whether it is away.
pub fn change(id: &str, mut message: Value) -> Result<(), String> {
    // `shot` writes a picture of the figure window to a file: only for test runs.
    let allowed = match message["type"].as_str() {
        Some("parts" | "toon" | "wear" | "away") => true,
        Some("shot") => crate::modules::test_window::background(),
        _ => false,
    };
    if !allowed {
        return Err("unknown figure message".into());
    }
    message["id"] = json!(id);
    let out = {
        let running = RUNNING.lock();
        let now = running.as_ref().ok_or("Godot is gone")?;
        now.out.clone()
    };
    send(&out, &message.to_string()).map_err(|e| e.to_string())
}

/// The pet window closed or draws itself; without any figure left Godot ends.
pub fn close(id: &str) {
    let mut running = RUNNING.lock();
    let Some(now) = running.as_mut() else { return };
    if now.pets.remove(id).is_none() {
        return;
    }
    if now.pets.is_empty() {
        let done = running.take();
        drop(running);
        if let Some(done) = done {
            stop(done);
        }
    } else {
        let _ = send(&now.out, &json!({ "type": "close", "id": id }).to_string());
    }
}

/// Ends Godot with the app.
pub fn stop_all() {
    let running = RUNNING.lock().take();
    if let Some(running) = running {
        stop(running);
    }
}

/// A closed connection ends the figure by itself; it is our own process, so it is not waited for long.
fn stop(mut running: Running) {
    let _ = running.out.lock().shutdown(std::net::Shutdown::Both);
    let _ = running.child.kill();
    let _ = running.child.wait();
}

/// What Godot cannot do with its own window (4.8): let clicks through to other programs, stay out
/// of the taskbar, and know the monitors in physical pixels.
#[cfg(windows)]
pub mod win {
    use serde_json::{Value, json};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        ClientToScreen, EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::WindowsAndMessaging::{
        GW_HWNDPREV, GWL_EXSTYLE, GetClientRect, GetWindow, GetWindowLongPtrW, HWND_TOPMOST,
        LWA_ALPHA, SW_HIDE, SW_SHOWNA, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER, SetLayeredWindowAttributes, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
        WS_EX_TRANSPARENT,
    };

    fn window(hwnd: isize) -> HWND {
        HWND(hwnd as *mut _)
    }

    /// Hidden, click-through, never in front of the keyboard, not in the taskbar.
    pub fn prepare(hwnd: isize) {
        let window = window(hwnd);
        // SAFETY: a stale handle only makes these calls fail.
        unsafe {
            let _ = ShowWindow(window, SW_HIDE);
            let style = GetWindowLongPtrW(window, GWL_EXSTYLE) as u32 & !WS_EX_APPWINDOW.0;
            let wanted = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
            SetWindowLongPtrW(window, GWL_EXSTYLE, (style | wanted.0) as isize);
            let _ = SetLayeredWindowAttributes(window, COLORREF(0), 255, LWA_ALPHA);
        }
    }

    /// Where the window's content starts on the desktop, physical pixels.
    pub fn client_origin(hwnd: isize) -> Option<(i32, i32)> {
        let mut point = POINT::default();
        // SAFETY: `point` is a valid out pointer; a stale handle only makes the call fail.
        unsafe { ClientToScreen(window(hwnd), &mut point) }
            .as_bool()
            .then_some((point.x, point.y))
    }

    unsafe extern "system" fn visit(
        monitor: HMONITOR,
        _dc: HDC,
        _rect: *mut RECT,
        list: LPARAM,
    ) -> windows::core::BOOL {
        // SAFETY: `list` is the vector handed over in `desktop`, alive for the whole call.
        let list = unsafe { &mut *(list.0 as *mut Vec<Value>) };
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let (mut dpi, mut dpi_y) = (96, 96);
        // SAFETY: valid out pointers; the size of `info` is set.
        unsafe {
            let _ = GetMonitorInfoW(monitor, &mut info);
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
        }
        let rect = |r: RECT| json!([r.left, r.top, r.right - r.left, r.bottom - r.top]);
        list.push(json!({
            "area": rect(info.rcMonitor), "work": rect(info.rcWork), "scale": dpi as f64 / 96.0,
        }));
        true.into()
    }

    /// All monitors and the rectangle around them, physical pixels.
    pub fn desktop() -> Value {
        let mut list: Vec<Value> = Vec::new();
        // SAFETY: `list` outlives the call.
        let _ =
            unsafe { EnumDisplayMonitors(None, None, Some(visit), LPARAM(&raw mut list as isize)) };
        let edge = |at: usize, far: bool| {
            let sides = list.iter().map(|m| {
                let start = m["area"][at].as_i64().unwrap_or_default();
                if far {
                    start + m["area"][at + 2].as_i64().unwrap_or_default()
                } else {
                    start
                }
            });
            if far { sides.max() } else { sides.min() }.unwrap_or_default()
        };
        // One row short: a window that fills a monitor exactly counts as a fullscreen program.
        let bounds = [
            edge(0, false),
            edge(1, false),
            edge(0, true) - edge(0, false),
            edge(1, true) - edge(1, false) - 1,
        ];
        json!({ "type": "desktop", "bounds": bounds, "monitors": list })
    }

    /// The rectangle around all monitors of `desktop`.
    pub fn bounds(desktop: &Value) -> [i32; 4] {
        [0, 1, 2, 3].map(|i| desktop["bounds"][i].as_i64().unwrap_or_default() as i32)
    }

    /// Where the window's content is, physical pixels.
    pub fn client_area(hwnd: isize) -> Option<[i32; 4]> {
        let (x, y) = client_origin(hwnd)?;
        let mut size = RECT::default();
        // SAFETY: `size` is a valid out pointer; a stale handle only makes the call fail.
        unsafe { GetClientRect(window(hwnd), &mut size) }.ok()?;
        (size.right > 0 && size.bottom > 0).then_some([x, y, size.right, size.bottom])
    }

    /// Moves the window without waiting for its program and without changing the order.
    pub fn place(hwnd: isize, [x, y, width, height]: [i32; 4]) {
        let how = SWP_NOACTIVATE | SWP_NOZORDER | SWP_ASYNCWINDOWPOS;
        // SAFETY: a stale handle only makes this call fail.
        unsafe {
            let _ = SetWindowPos(window(hwnd), None, x, y, width, height, how);
        }
    }

    /// Over all monitors, without changing the order of the windows.
    pub fn cover(hwnd: isize, desktop: &Value, visible: bool) {
        let at = |i: usize| desktop["bounds"][i].as_i64().unwrap_or_default() as i32;
        // SAFETY: a stale handle only makes this call fail.
        unsafe {
            let _ = SetWindowPos(
                window(hwnd),
                None,
                at(0),
                at(1),
                at(2),
                at(3),
                SWP_NOACTIVATE | SWP_NOZORDER,
            );
        }
        if visible {
            show(hwnd);
        }
    }

    pub fn show(hwnd: isize) {
        // SAFETY: as above.
        unsafe {
            let _ = ShowWindow(window(hwnd), SW_SHOWNA);
        }
    }

    /// Puts the window above all others that are not "always on top" (the demo without a pet window).
    pub fn raise(hwnd: isize) {
        // SAFETY: as above.
        unsafe {
            let _ = SetWindowPos(window(hwnd), Some(HWND_TOPMOST), 0, 0, 0, 0, STAY);
        }
    }

    const STAY: windows::Win32::UI::WindowsAndMessaging::SET_WINDOW_POS_FLAGS =
        windows::Win32::UI::WindowsAndMessaging::SET_WINDOW_POS_FLAGS(
            SWP_NOACTIVATE.0 | SWP_NOMOVE.0 | SWP_NOSIZE.0,
        );

    /// Clicks on the window itself (`false`) or on what lies below it.
    pub fn click_through(hwnd: isize, on: bool) {
        let window = window(hwnd);
        // SAFETY: as above.
        unsafe {
            let style = GetWindowLongPtrW(window, GWL_EXSTYLE) as u32;
            let bit = WS_EX_TRANSPARENT.0;
            let next = if on { style | bit } else { style & !bit };
            SetWindowLongPtrW(window, GWL_EXSTYLE, next as isize);
        }
    }

    fn topmost(hwnd: isize) -> bool {
        // SAFETY: as above.
        let style = unsafe { GetWindowLongPtrW(window(hwnd), GWL_EXSTYLE) } as u32;
        style & WS_EX_TOPMOST.0 != 0
    }

    /// The pet windows stay together with the figure directly below them: bubbles and menus in
    /// front of it, other programs behind both.
    pub fn stack(pets: &[isize], figure: isize) {
        let Some(mut above) = pets.first().copied() else {
            return;
        };
        for &next in pets[1..].iter().chain([&figure]) {
            // SAFETY: as above; only the order changes, no activation.
            unsafe {
                let before = GetWindow(window(next), GW_HWNDPREV).unwrap_or_default();
                if before != window(above) || topmost(next) != topmost(above) {
                    if topmost(above) && !topmost(next) {
                        raise(next);
                    }
                    let _ = SetWindowPos(window(next), Some(window(above)), 0, 0, 0, 0, STAY);
                }
            }
            above = next;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_messages_and_figures_are_refused() {
        assert!(change("pet", json!({ "type": "open" })).is_err());
        assert!(frame("pet", &[1, 0, 0]).is_err());
        assert!(frame("pet", &[1, 0, 0, 0, 0, 0, 0, 0]).is_err());
        // Nothing runs: closing and moving are harmless.
        close("pet");
        moved("pet");
    }

    #[test]
    fn one_figure_gets_a_window_around_it_more_share_the_desktop() {
        let desktop = [0, 0, 4480, 1599];
        let pet = [700, 300, 300, 440];
        assert_eq!(area_for(&[pet], desktop), [400, 80, 900, 880]);
        assert_eq!(area_for(&[pet, pet], desktop), desktop);
        assert_eq!(area_for(&[], desktop), desktop);
    }

    #[test]
    fn a_stranger_on_the_port_does_not_get_in() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let client = std::thread::spawn(move || {
            let mut stranger = TcpStream::connect(address).unwrap();
            stranger
                .write_all(b"{\"token\":\"wrong\",\"window\":1}\n")
                .unwrap();
            let mut figure = TcpStream::connect(address).unwrap();
            figure
                .write_all(b"{\"token\":\"right\",\"window\":7}\n")
                .unwrap();
            (stranger, figure)
        });
        let (_, window) = greet(&listener, "right", || false).unwrap();
        assert_eq!(window, 7);
        drop(client.join().unwrap());
    }
}
