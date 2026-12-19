//! Showing and hiding the main window. Hiding a window leaves its webview "visible" (WebView2 is
//! not told, `document.hidden` stays false), so the 3D figure kept drawing in the tray. Every
//! place that hides or shows the main window goes through here and reports it to the interface,
//! which then pauses its figures. The page itself keeps running: proactive messages, the pet and
//! the phone's page live in it.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

/// Event for the main window: `true` on the screen, `false` in the tray or minimized.
pub const SHOWN_EVENT: &str = "main-window:shown";

static SHOWN: AtomicBool = AtomicBool::new(true);

/// Tells the interface when the main window left or returned to the screen (only changes).
pub fn report(window: &WebviewWindow) {
    // Only Windows announces restoring reliably (as a resize); elsewhere a missed event would
    // leave the figure frozen.
    let minimized = cfg!(windows) && window.is_minimized().unwrap_or(false);
    let shown = window.is_visible().unwrap_or(true) && !minimized;
    if SHOWN.swap(shown, Ordering::SeqCst) != shown {
        let _ = window.emit_to("main", SHOWN_EVENT, shown);
    }
}

/// Whether the main window is on the screen, for a page that loads while it is not.
pub fn is_shown() -> bool {
    SHOWN.load(Ordering::SeqCst)
}

pub fn hide(window: &WebviewWindow) -> tauri::Result<()> {
    window.hide()?;
    super::test_window::hide(window);
    report(window);
    Ok(())
}

pub fn show(window: &WebviewWindow) -> tauri::Result<()> {
    window.show()?;
    report(window);
    Ok(())
}

/// Brings the main window to the front, also from the tray or the taskbar.
pub fn bring_to_front(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = show(&window);
        let _ = window.set_focus();
    }
}
