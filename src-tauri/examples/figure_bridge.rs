//! Feasibility check for the Godot figure (roadmap G1): starts the Godot project, sends it the
//! window edges from `desktop_windows` and prints what the figure reports. Lines on stdin go to the
//! figure unchanged, so a test can steer it.
//!
//! `cargo run -p otakusoul --example figure_bridge -- <godot.exe> <project folder> [args for the figure]`

use otakusoul_lib::modules::desktop_windows::scan;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::time::Duration;

/// One message per write: two threads write here, pieces of their lines must not mix.
fn send(mut to: &std::net::TcpStream, message: &serde_json::Value) -> std::io::Result<()> {
    to.write_all(format!("{message}\n").as_bytes())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args_os().skip(1);
    let (Some(godot), Some(project)) = (args.next(), args.next()) else {
        return Err("figure_bridge <godot> <project>".into());
    };
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let token = format!("{:032x}", rand::random::<u128>());
    #[cfg(windows)]
    win::per_monitor_aware();
    let mut child = std::process::Command::new(godot)
        .arg("--path")
        .arg(project)
        .arg("--")
        .args(args)
        .env(
            "OTAKUSOUL_FIGURE_PORT",
            listener.local_addr()?.port().to_string(),
        )
        .env("OTAKUSOUL_FIGURE_TOKEN", &token)
        .spawn()?;
    println!("{{\"type\":\"started\",\"pid\":{}}}", child.id());
    let (stream, _) = listener.accept()?;
    stream.set_nodelay(true)?;
    let mut lines = BufReader::new(stream.try_clone()?).lines();
    let hello: serde_json::Value = serde_json::from_str(&lines.next().ok_or("no greeting")??)?;
    if hello["token"] != token.as_str() {
        child.kill()?;
        return Err("wrong token".into());
    }
    #[cfg(windows)]
    let hwnd = hello["window"].as_i64().unwrap_or_default() as isize;
    #[cfg(windows)]
    {
        win::prepare(hwnd);
        let desktop = win::desktop();
        send(&stream, &desktop)?;
        win::cover(hwnd, &desktop);
    }
    std::thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            #[cfg(windows)]
            if let Ok(message) = serde_json::from_str::<serde_json::Value>(&line)
                && message["type"] == "hover"
            {
                win::click_through(hwnd, message["on"] != true);
            }
            println!("{line}");
        }
    });
    let mut typed = stream.try_clone()?;
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if typed.write_all(format!("{line}\n").as_bytes()).is_err() {
                break;
            }
        }
        // The test is over: closing the connection ends the figure.
        let _ = typed.shutdown(std::net::Shutdown::Both);
    });
    let out = stream;
    let mut last = None;
    #[cfg(windows)]
    let mut pointer = None;
    while child.try_wait()?.is_none() {
        let platforms = scan(0);
        if last.as_ref() != Some(&platforms) {
            let message = serde_json::json!({ "type": "platforms", "list": platforms });
            if send(&out, &message).is_err() {
                break;
            }
            last = Some(platforms);
        }
        #[cfg(windows)]
        if let Some(now) = win::pointer()
            && pointer != Some(now)
        {
            let message = serde_json::json!({ "type": "pointer", "x": now.0, "y": now.1 });
            if send(&out, &message).is_err() {
                break;
            }
            pointer = Some(now);
        }
        std::thread::sleep(Duration::from_millis(16));
    }
    child.wait()?;
    Ok(())
}

/// What Godot cannot do with its own window (4.8): let clicks through to other programs, stay out
/// of the taskbar, and know the monitors in physical pixels.
#[cfg(windows)]
mod win {
    use serde_json::{Value, json};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    };
    use windows::Win32::UI::HiDpi::{
        DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForMonitor, MDT_EFFECTIVE_DPI,
        SetProcessDpiAwarenessContext,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GWL_EXSTYLE, GetCursorPos, GetWindowLongPtrW, HWND_TOPMOST, LWA_ALPHA, SW_HIDE, SW_SHOWNA,
        SWP_NOACTIVATE, SetLayeredWindowAttributes, SetWindowLongPtrW, SetWindowPos, ShowWindow,
        WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };

    pub fn per_monitor_aware() {
        // SAFETY: plain call before any window exists.
        let _ =
            unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    }

    fn window(hwnd: isize) -> HWND {
        HWND(hwnd as *mut _)
    }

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

    pub fn pointer() -> Option<(i32, i32)> {
        let mut point = POINT::default();
        // SAFETY: `point` is a valid out pointer.
        unsafe { GetCursorPos(&mut point) }.ok()?;
        Some((point.x, point.y))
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

    pub fn cover(hwnd: isize, desktop: &Value) {
        let at = |i: usize| desktop["bounds"][i].as_i64().unwrap_or_default() as i32;
        // SAFETY: a stale handle only makes these calls fail.
        unsafe {
            let _ = SetWindowPos(
                window(hwnd),
                Some(HWND_TOPMOST),
                at(0),
                at(1),
                at(2),
                at(3),
                SWP_NOACTIVATE,
            );
            let _ = ShowWindow(window(hwnd), SW_SHOWNA);
        }
    }
}
