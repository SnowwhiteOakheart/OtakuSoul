//! Feasibility check for the Godot figure (roadmap G1): starts the Godot project, sends it the
//! window edges from `desktop_windows` and prints what the figure reports. Lines on stdin go to the
//! figure unchanged, so a test can steer it.
//!
//! `cargo run -p otakusoul --example figure_bridge -- <godot.exe> <project folder> [args for the figure]`

use otakusoul_lib::modules::desktop_windows::scan;
#[cfg(windows)]
use otakusoul_lib::modules::godot_figure::win;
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
    per_monitor_aware();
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
        win::cover(hwnd, &desktop, true);
        win::raise(hwnd);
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
        if let Some(now) = pointer_position()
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

#[cfg(windows)]
fn per_monitor_aware() {
    use windows::Win32::UI::HiDpi::{
        DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext,
    };
    // SAFETY: plain call before any window exists.
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
}

#[cfg(windows)]
fn pointer_position() -> Option<(i32, i32)> {
    let mut point = windows::Win32::Foundation::POINT::default();
    // SAFETY: `point` is a valid out pointer.
    unsafe { windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut point) }.ok()?;
    Some((point.x, point.y))
}
