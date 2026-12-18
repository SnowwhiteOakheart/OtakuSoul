//! Top edges of the visible windows on the desktop, for the desktop pet to stand and walk on.
//!
//! Windows come top to bottom (z-order); a window's top edge counts only where no higher
//! window covers that line. Coordinates are physical screen pixels. The scan itself exists on
//! Windows only (`EnumWindows` + DWM frame bounds); elsewhere the pet keeps to the floor.
//!
//! On Linux the pet reads the mouse button over X11 (also XWayland) and the lock screen over
//! D-Bus. Under KDE Wayland a KWin script (`kwin_bridge`) reports pointer, active window and
//! window edges; in an X11 session fullscreen window and edges come from the window manager
//! (`_NET_ACTIVE_WINDOW`, `_NET_CLIENT_LIST_STACKING`).

use serde::Serialize;

/// A walkable stretch of a window's top edge.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Platform {
    /// The window it belongs to (stays the same while the window lives).
    pub id: String,
    pub left: i32,
    pub right: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WinRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

/// Stretches narrower than this are left out (nothing to stand on).
const MIN_PLATFORM: i32 = 60;

/// The uncovered stretches of each window's top edge; `windows` top to bottom.
pub fn visible_edges(windows: &[(String, WinRect)]) -> Vec<Platform> {
    let mut platforms = Vec::new();
    for (index, (id, rect)) in windows.iter().enumerate() {
        let y = rect.top;
        let mut spans = vec![(rect.left, rect.right)];
        for (_, above) in &windows[..index] {
            if above.top > y || above.bottom <= y {
                continue;
            }
            spans = spans
                .into_iter()
                .flat_map(|(left, right)| {
                    let mut rest = Vec::with_capacity(2);
                    if above.left > left {
                        rest.push((left, right.min(above.left)));
                    }
                    if above.right < right {
                        rest.push((left.max(above.right), right));
                    }
                    rest
                })
                .filter(|(left, right)| right > left)
                .collect();
            if spans.is_empty() {
                break;
            }
        }
        platforms.extend(
            spans
                .into_iter()
                .filter(|(left, right)| right - left >= MIN_PLATFORM)
                .map(|(left, right)| Platform {
                    id: id.clone(),
                    left,
                    right,
                    y,
                }),
        );
    }
    platforms
}

/// What the desktop is doing that the pet should step back for.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenState {
    /// The window in front fills its whole monitor (game, video, presentation).
    pub fullscreen: bool,
    /// The session is locked (lock screen, user switch, UAC prompt).
    pub locked: bool,
    /// Handle of the window in front (0: none, the pet itself or the shell) - only to notice
    /// that it changed; nothing of its title or content is read.
    pub focus: isize,
    /// The program in front is on the user's ignore list (the pet steps back like in fullscreen).
    /// Only this verdict leaves Rust; the program's name does not.
    pub ignored: bool,
    /// The user pressed the pet's shortcut while it stepped back (fullscreen game, ignored
    /// program): it shows itself after all - or, shown there anyway, goes away. Reset once
    /// neither has been in front for a while (`with_summon`); meanwhile it does not count.
    pub summoned: bool,
}

/// The shortcut's wish for the current fullscreen window or ignored program (see `summoned`).
static SUMMONED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// The shortcut was pressed over a fullscreen window or an ignored program: turns the wish.
pub fn flip_summon() {
    SUMMONED.fetch_xor(true, std::sync::atomic::Ordering::SeqCst);
}

/// The pet opens by the shortcut over a fullscreen window: it shows itself there.
pub fn set_summon(on: bool) {
    SUMMONED.store(on, std::sync::atomic::Ordering::SeqCst);
}

/// How long the shortcut's wish outlasts a look away from the game (the start menu, a quick
/// switch to the desktop); matches the game's own grace time in the pet (`GAME_GRACE_MS`).
pub const SUMMON_GRACE: std::time::Duration = std::time::Duration::from_secs(180);
/// When a fullscreen window or an ignored program was last in front.
static LAST_IN_FRONT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

/// Adds the shortcut's wish to what is in front; forgets it once nothing to step back for has
/// been in front for `SUMMON_GRACE`.
pub fn with_summon(state: ScreenState) -> ScreenState {
    with_summon_at(state, std::time::Instant::now())
}

fn with_summon_at(mut state: ScreenState, now: std::time::Instant) -> ScreenState {
    let mut last = LAST_IN_FRONT.lock().unwrap_or_else(|e| e.into_inner());
    if state.fullscreen || state.ignored {
        *last = Some(now);
    } else if last.is_none_or(|at| now.saturating_duration_since(at) >= SUMMON_GRACE) {
        SUMMONED.store(false, std::sync::atomic::Ordering::SeqCst);
    }
    state.summoned = SUMMONED.load(std::sync::atomic::Ordering::SeqCst);
    state
}

/// Lower-case program names (`game.exe`) the user wants the pet to step back for.
static IGNORED_APPS: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
/// The program that was in front last (not the pet itself), lower-case; for "ignore this one".
static LAST_APP: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

/// The window of another program that was in front last (0 = none yet), for "look at this window".
static LAST_WINDOW: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);
/// The app's main window was the last one in front (and not one of another program).
static MAIN_IN_FRONT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// The last window of another program in front was fullscreen or an ignored program (what the
/// pet steps back for). Clicking the pet over a game makes the pet the window in front, which
/// `screen_state` leaves out; the shortcut then still knows the game is there (`steps_back_behind`).
static STEPS_BACK_BEHIND: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Notes what the window in front means for the pet; a state without a window of another program
/// in front (`focus` 0: the pet itself, the shell) keeps the last verdict.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn note_steps_back(state: &ScreenState) {
    if state.focus != 0 {
        STEPS_BACK_BEHIND.store(
            state.fullscreen || state.ignored,
            std::sync::atomic::Ordering::SeqCst,
        );
    }
}

/// Whether the last other program in front was one the pet steps back for (see `STEPS_BACK_BEHIND`).
pub fn steps_back_behind() -> bool {
    STEPS_BACK_BEHIND.load(std::sync::atomic::Ordering::SeqCst)
}

/// The area picker covers a monitor (it must not count as a fullscreen program).
static PICKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Notes the window in front: 0 (pet, shell) changes nothing, `main` is the app's own window,
/// `own` any other window of the app.
pub fn note_window(focus: isize, main: isize, own: bool) {
    use std::sync::atomic::Ordering::SeqCst;
    if focus == 0 {
    } else if focus == main {
        MAIN_IN_FRONT.store(true, SeqCst);
    } else if !own {
        LAST_WINDOW.store(focus, SeqCst);
        MAIN_IN_FRONT.store(false, SeqCst);
    }
}

/// The other program's window that was in front last, in the form `screen_capture` knows it.
pub fn last_window() -> Option<u32> {
    let id = LAST_WINDOW.load(std::sync::atomic::Ordering::SeqCst);
    (id != 0).then_some(id as u32)
}

pub fn main_in_front() -> bool {
    MAIN_IN_FRONT.load(std::sync::atomic::Ordering::SeqCst)
}

pub fn set_picking(on: bool) {
    PICKING.store(on, std::sync::atomic::Ordering::SeqCst);
}

/// Ends the pick; whether one was running (only the first caller gets `true`).
pub fn take_picking() -> bool {
    PICKING.swap(false, std::sync::atomic::Ordering::SeqCst)
}

/// Whether the window belongs to this process (Linux leaves own windows out by itself).
pub fn is_own_window(handle: isize) -> bool {
    #[cfg(windows)]
    {
        win::is_own(handle)
    }
    #[cfg(not(windows))]
    {
        let _ = handle;
        false
    }
}

/// Replaces the ignore list (names compared case-insensitively, without path).
pub fn set_ignored_apps(apps: &[String]) {
    let mut list: Vec<String> = apps
        .iter()
        .map(|a| a.trim().to_lowercase())
        .filter(|a| !a.is_empty() && a.len() <= 128)
        .collect();
    list.sort();
    list.dedup();
    list.truncate(64);
    if let Ok(mut guard) = IGNORED_APPS.lock() {
        *guard = list;
    }
}

/// The program that was in front last, for the "ignore the last program" menu entry.
pub fn last_app() -> String {
    LAST_APP.lock().map(|g| g.clone()).unwrap_or_default()
}

/// Notes the program in front and says whether it is on the ignore list.
#[cfg(any(windows, target_os = "linux", test))]
fn note_foreground(name: Option<String>) -> bool {
    let Some(name) = name.map(|n| n.to_lowercase()) else {
        return false;
    };
    if let Ok(mut last) = LAST_APP.lock()
        && *last != name
    {
        *last = name.clone();
    }
    IGNORED_APPS
        .lock()
        .map(|list| list.contains(&name))
        .unwrap_or(false)
}

#[cfg(windows)]
pub fn screen_state(exclude: isize) -> ScreenState {
    let state = ScreenState {
        fullscreen: win::foreground_fullscreen(exclude)
            && !PICKING.load(std::sync::atomic::Ordering::SeqCst),
        locked: win::session_locked(),
        focus: win::foreground_handle(exclude),
        ignored: note_foreground(win::foreground_app(exclude)),
        summoned: false,
    };
    note_steps_back(&state);
    state
}

/// The pet's own window is the one in front (clicked, or shown with focus).
#[cfg(windows)]
pub fn own_in_front(own: isize) -> bool {
    own != 0 && win::foreground_is(own)
}

#[cfg(not(windows))]
pub fn own_in_front(_own: isize) -> bool {
    false
}

/// On Linux `exclude` is unused: the pet's own window is told apart by its process id.
#[cfg(target_os = "linux")]
pub fn screen_state(_exclude: isize) -> ScreenState {
    let (fullscreen, focus) =
        crate::modules::kwin_bridge::screen().unwrap_or_else(linux::active_window);
    let state = ScreenState {
        fullscreen,
        locked: linux::session_locked(),
        focus,
        // KDE Wayland: KWin's resource class (e.g. `firefox`) instead of the file name.
        ignored: note_foreground(crate::modules::kwin_bridge::program()),
        summoned: false,
    };
    note_steps_back(&state);
    state
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn screen_state(_exclude: isize) -> ScreenState {
    ScreenState::default()
}

/// Average colours of the desktop left and right of the pet window (RGB), for tinting its lights.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Ambient {
    pub left: [u8; 3],
    pub right: [u8; 3],
}

/// Average colour of 32-bit BGRA pixels (alpha ignored); mid grey for an empty buffer.
pub fn average_bgra(pixels: &[u8]) -> [u8; 3] {
    let count = pixels.len() / 4;
    if count == 0 {
        return [128, 128, 128];
    }
    let (mut b, mut g, mut r) = (0u64, 0u64, 0u64);
    for p in pixels.as_chunks::<4>().0 {
        b += u64::from(p[0]);
        g += u64::from(p[1]);
        r += u64::from(p[2]);
    }
    let n = count as u64;
    [(r / n) as u8, (g / n) as u8, (b / n) as u8]
}

/// How wide the strips beside the pet window are (physical px).
pub const AMBIENT_BAND: i32 = 160;

/// Colours of the desktop beside the window at (`x`,`y`) of `width`×`height` physical px.
/// Only two averages leave; the pixels are not kept. Windows only.
#[cfg(windows)]
pub fn sample_ambient(x: i32, y: i32, width: i32, height: i32) -> Option<Ambient> {
    Some(Ambient {
        left: win::average_region(x - AMBIENT_BAND, y, AMBIENT_BAND, height)?,
        right: win::average_region(x + width, y, AMBIENT_BAND, height)?,
    })
}

#[cfg(not(windows))]
pub fn sample_ambient(_x: i32, _y: i32, _width: i32, _height: i32) -> Option<Ambient> {
    None
}

/// Whether the pet may let clicks through to the desktop. It then sees the pointer only through
/// the global position: in a Wayland session (also under XWayland) that position stands still
/// while the pointer is over other programs, so the pet could never be grabbed again and stays
/// clickable as a whole window instead - unless KWin reports the pointer (`kwin_bridge`).
pub fn click_through_reliable() -> bool {
    #[cfg(target_os = "linux")]
    {
        !linux::wayland_session() || crate::modules::kwin_bridge::alive()
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

/// Whether the left mouse button is held (the pet sees the end of a system drag at once);
/// `None` where that cannot be read.
#[cfg(windows)]
pub fn primary_button_down() -> Option<bool> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    // SAFETY: plain query; the high bit means the button is down now.
    Some(unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) } < 0)
}

#[cfg(target_os = "linux")]
pub fn primary_button_down() -> Option<bool> {
    linux::primary_button_down()
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn primary_button_down() -> Option<bool> {
    None
}

/// When the user last pressed a key or moved the mouse: the system's tick count (ms) at that
/// moment, only the time and nothing about what. The pet sees from it how long the user has been
/// at the computer without a pause. `None` where that cannot be read.
#[cfg(windows)]
pub fn last_input_tick() -> Option<u32> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    // SAFETY: `info` is a LASTINPUTINFO with its size set, as the call requires.
    unsafe { GetLastInputInfo(&mut info) }
        .as_bool()
        .then_some(info.dwTime)
}

/// Linux: the session's idle time (`org.freedesktop.ScreenSaver`, KDE and others) gives no
/// moment, so a counter stands in for it that goes up whenever the idle time fell (an input).
#[cfg(target_os = "linux")]
pub fn last_input_tick() -> Option<u32> {
    linux::input_stamp()
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn last_input_tick() -> Option<u32> {
    None
}

/// How the idle-time counter goes on: counter `before`, read `elapsed_ms` ago, and the idle
/// time `idle_ms` now. An input happened in between when the idle time is shorter than the time
/// passed (it started anew since the last read), whatever the poll interval.
#[cfg(any(target_os = "linux", test))]
pub fn next_input_stamp(before: Option<u32>, elapsed_ms: u32, idle_ms: u32) -> u32 {
    match before {
        None => 0,
        Some(stamp) if idle_ms < elapsed_ms => stamp.wrapping_add(1),
        Some(stamp) => stamp,
    }
}

/// Moves the window with this platform id (see `scan`) `dx` physical px sideways (at most 64),
/// when it is one the pet could stand on: visible, not minimised, maximised or fullscreen.
/// Whether it moved.
#[cfg(windows)]
pub fn nudge_window(id: &str, dx: i32, exclude: isize) -> bool {
    win::nudge(id, dx.clamp(-64, 64), exclude)
}

/// KDE Wayland: the KWin script moves it (`kwin_bridge::nudge`); X11: the window manager
/// (`_NET_MOVERESIZE_WINDOW`).
#[cfg(target_os = "linux")]
pub fn nudge_window(id: &str, dx: i32, _exclude: isize) -> bool {
    let dx = dx.clamp(-64, 64);
    if dx == 0 {
        return false;
    }
    if crate::modules::kwin_bridge::alive() {
        return crate::modules::kwin_bridge::nudge(id, dx);
    }
    u32::from_str_radix(id, 16).is_ok_and(|window| linux::nudge(window, dx))
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn nudge_window(_id: &str, _dx: i32, _exclude: isize) -> bool {
    false
}

/// Puts the window `hwnd` (the pet) on top of the always-on-top windows again, without
/// activating, moving or resizing it.
#[cfg(windows)]
pub fn raise_above(hwnd: isize) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos,
    };
    if hwnd == 0 {
        return;
    }
    // SAFETY: only the z-order of the pet's own live window changes; no activation.
    let _ = unsafe {
        SetWindowPos(
            HWND(hwnd as *mut core::ffi::c_void),
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
        )
    };
}

/// A window the pet can hide behind (hide and seek): its frame in physical px; `order` counts
/// from the top window down (0 = in front), so the pet can tell which parts others cover.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HidingSpot {
    pub id: String,
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
    pub order: u32,
}

/// The windows the pet could hide behind, top to bottom: the ones it could stand on, without
/// maximised or fullscreen windows (nothing to peek out from). Windows only; elsewhere none.
#[cfg(windows)]
pub fn hiding_spots(exclude: isize) -> Vec<HidingSpot> {
    win::visible_windows(exclude)
        .into_iter()
        .enumerate()
        .filter(|(_, (id, _))| win::plain_window(id))
        .map(|(order, (id, rect))| HidingSpot {
            id,
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            order: order as u32,
        })
        .collect()
}

#[cfg(not(windows))]
pub fn hiding_spots(_exclude: isize) -> Vec<HidingSpot> {
    Vec::new()
}

/// Puts the pet's window `own` right below the window `id` (one of `hiding_spots`) in the
/// z-order, without activating anything. The caller takes the pet off "always on top" first.
/// Whether it worked; Windows only.
#[cfg(windows)]
pub fn tuck_behind(own: isize, id: &str) -> bool {
    own != 0 && win::tuck(own, id)
}

#[cfg(not(windows))]
pub fn tuck_behind(_own: isize, _id: &str) -> bool {
    false
}

/// The platforms of all visible windows except `exclude` (the pet's own window handle).
#[cfg(windows)]
pub fn scan(exclude: isize) -> Vec<Platform> {
    visible_edges(&win::visible_windows(exclude))
}

/// Under KDE Wayland from the KWin script, in an X11 session from the window manager's
/// stacking list; elsewhere (GNOME Wayland …) none.
#[cfg(target_os = "linux")]
pub fn scan(_exclude: isize) -> Vec<Platform> {
    crate::modules::kwin_bridge::windows()
        .or_else(|| linux::clients().map(|stack| x11_windows(&stack)))
        .map(|windows| visible_edges(&windows))
        .unwrap_or_default()
}

#[cfg(target_os = "linux")]
pub fn wayland_session() -> bool {
    linux::wayland_session()
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn scan(_exclude: isize) -> Vec<Platform> {
    Vec::new()
}

/// One managed window of an X11 session as the scan sees it (physical px, root coordinates).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XClient {
    pub id: u32,
    /// The client area's origin and size (without the window manager's frame).
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    /// `_NET_FRAME_EXTENTS` (left, right, top, bottom): the frame the window manager draws around.
    pub frame: Option<[u32; 4]>,
    /// `_GTK_FRAME_EXTENTS`: the shadow a client-side decorated window draws inside its area.
    pub gtk_frame: Option<[u32; 4]>,
    /// A normal window or a dialog (not a dock, panel, desktop, menu or tooltip).
    pub normal: bool,
    /// Minimised (`_NET_WM_STATE_HIDDEN`).
    pub hidden: bool,
    /// On the current virtual desktop (or on all of them).
    pub on_desktop: bool,
    /// One of the app's own overlay windows (the pet and its companions).
    pub own_overlay: bool,
    /// Neither maximised nor fullscreen.
    pub plain: bool,
}

/// Smaller X11 windows (tooltips that slipped through, tiny popups) are skipped, as on Windows.
const X_MIN_WIDTH: i32 = 120;
const X_MIN_HEIGHT: i32 = 60;

impl XClient {
    /// The visible outline: the client area plus the window manager's frame (title bar), minus
    /// the invisible shadow of client-side decorations.
    pub fn outline(&self) -> WinRect {
        let [fl, fr, ft, fb] = self.frame.unwrap_or_default().map(|v| v as i32);
        let [gl, gr, gt, gb] = self.gtk_frame.unwrap_or_default().map(|v| v as i32);
        let right = self.x + self.width as i32;
        let bottom = self.y + self.height as i32;
        WinRect {
            left: self.x - fl + gl,
            top: self.y - ft + gt,
            right: right + fr - gr,
            bottom: bottom + fb - gb,
        }
    }
}

/// The windows to stand on from `_NET_CLIENT_LIST_STACKING` (bottom to top), top to bottom
/// like `visible_edges` wants them; ids as hex like on Windows.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn x11_windows(stack: &[XClient]) -> Vec<(String, WinRect)> {
    stack
        .iter()
        .rev()
        .filter(|c| c.normal && !c.hidden && c.on_desktop && !c.own_overlay)
        .map(|c| (format!("{:x}", c.id), c.outline()))
        .filter(|(_, r)| r.right - r.left >= X_MIN_WIDTH && r.bottom - r.top >= X_MIN_HEIGHT)
        .collect()
}

#[cfg(target_os = "linux")]
mod linux {
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{Atom, AtomEnum, ConnectionExt, KeyButMask, Window};
    use x11rb::rust_connection::RustConnection;

    struct X11 {
        conn: RustConnection,
        root: Window,
        active: Atom,
        state: Atom,
        fullscreen: Atom,
        pid: Atom,
        atoms: ScanAtoms,
    }

    impl X11 {
        fn open() -> Option<Self> {
            let (conn, screen) = x11rb::connect(None).ok()?;
            let root = conn.setup().roots.get(screen)?.root;
            let atom = |name: &str| -> Option<Atom> {
                Some(
                    conn.intern_atom(false, name.as_bytes())
                        .ok()?
                        .reply()
                        .ok()?
                        .atom,
                )
            };
            Some(Self {
                active: atom("_NET_ACTIVE_WINDOW")?,
                state: atom("_NET_WM_STATE")?,
                fullscreen: atom("_NET_WM_STATE_FULLSCREEN")?,
                pid: atom("_NET_WM_PID")?,
                atoms: ScanAtoms {
                    stacking: atom("_NET_CLIENT_LIST_STACKING")?,
                    window_type: atom("_NET_WM_WINDOW_TYPE")?,
                    type_normal: atom("_NET_WM_WINDOW_TYPE_NORMAL")?,
                    type_dialog: atom("_NET_WM_WINDOW_TYPE_DIALOG")?,
                    hidden: atom("_NET_WM_STATE_HIDDEN")?,
                    skip_taskbar: atom("_NET_WM_STATE_SKIP_TASKBAR")?,
                    maximized_vert: atom("_NET_WM_STATE_MAXIMIZED_VERT")?,
                    maximized_horz: atom("_NET_WM_STATE_MAXIMIZED_HORZ")?,
                    desktop: atom("_NET_WM_DESKTOP")?,
                    current_desktop: atom("_NET_CURRENT_DESKTOP")?,
                    frame_extents: atom("_NET_FRAME_EXTENTS")?,
                    gtk_frame_extents: atom("_GTK_FRAME_EXTENTS")?,
                    move_resize: atom("_NET_MOVERESIZE_WINDOW")?,
                },
                conn,
                root,
            })
        }

        fn property(&self, window: Window, name: Atom, kind: AtomEnum) -> Option<Vec<u32>> {
            self.property_long(window, name, kind, 64)
        }

        /// Up to `length` 32-bit values of a property; `None` when it is missing or of another type.
        fn property_long(
            &self,
            window: Window,
            name: Atom,
            kind: AtomEnum,
            length: u32,
        ) -> Option<Vec<u32>> {
            let reply = self
                .conn
                .get_property(false, window, name, kind, 0, length)
                .ok()?
                .reply()
                .ok()?;
            Some(reply.value32()?.collect())
        }

        /// What the scan needs to know about one managed window (`_NET_CLIENT_LIST_STACKING`).
        fn client(&self, window: Window, current_desktop: Option<u32>) -> Option<super::XClient> {
            let geometry = self.conn.get_geometry(window).ok()?.reply().ok()?;
            let origin = self
                .conn
                .translate_coordinates(window, self.root, 0, 0)
                .ok()?
                .reply()
                .ok()?;
            let types = self
                .property(window, self.atoms.window_type, AtomEnum::ATOM)
                .unwrap_or_default();
            let states = self
                .property(window, self.state, AtomEnum::ATOM)
                .unwrap_or_default();
            let desktop = self
                .property(window, self.atoms.desktop, AtomEnum::CARDINAL)
                .and_then(|d| d.first().copied());
            let own = self
                .property(window, self.pid, AtomEnum::CARDINAL)
                .and_then(|pid| pid.first().copied())
                .is_some_and(|pid| pid == std::process::id());
            let extents = |name: Atom| {
                self.property(window, name, AtomEnum::CARDINAL)
                    .filter(|values| values.len() == 4)
                    .map(|v| [v[0], v[1], v[2], v[3]])
            };
            let a = &self.atoms;
            Some(super::XClient {
                id: window,
                x: i32::from(origin.dst_x),
                y: i32::from(origin.dst_y),
                width: u32::from(geometry.width),
                height: u32::from(geometry.height),
                frame: extents(a.frame_extents),
                gtk_frame: extents(a.gtk_frame_extents),
                normal: types.is_empty()
                    || types
                        .iter()
                        .any(|t| *t == a.type_normal || *t == a.type_dialog),
                hidden: states.contains(&a.hidden),
                on_desktop: match (desktop, current_desktop) {
                    (Some(0xFFFF_FFFF), _) | (None, _) | (_, None) => true,
                    (Some(desktop), Some(current)) => desktop == current,
                },
                // The pet's own windows (always on top, not in the task bar); the main window counts.
                own_overlay: own && states.contains(&a.skip_taskbar),
                plain: !states.iter().any(|s| {
                    *s == self.fullscreen || *s == a.maximized_vert || *s == a.maximized_horz
                }),
            })
        }
    }

    /// Atoms of the window scan; interned once with the connection.
    struct ScanAtoms {
        stacking: Atom,
        window_type: Atom,
        type_normal: Atom,
        type_dialog: Atom,
        hidden: Atom,
        skip_taskbar: Atom,
        maximized_vert: Atom,
        maximized_horz: Atom,
        desktop: Atom,
        current_desktop: Atom,
        frame_extents: Atom,
        gtk_frame_extents: Atom,
        move_resize: Atom,
    }

    /// One connection for the pet's watch threads; dropped on an error and opened again later.
    static X: Mutex<Option<X11>> = Mutex::new(None);
    /// After a failed connection the next try waits this long (no X server: no spam).
    const RETRY: Duration = Duration::from_secs(10);
    static LAST_TRY: Mutex<Option<Instant>> = Mutex::new(None);

    fn with_x11<T>(read: impl FnOnce(&X11) -> Option<T>) -> Option<T> {
        let mut guard = X.lock().ok()?;
        if guard.is_none() {
            let mut last = LAST_TRY.lock().ok()?;
            if last.is_some_and(|at| at.elapsed() < RETRY) {
                return None;
            }
            *last = Some(Instant::now());
            *guard = X11::open();
        }
        let value = read(guard.as_ref()?);
        if value.is_none() {
            *guard = None;
        }
        value
    }

    pub fn wayland_session() -> bool {
        std::env::var_os("WAYLAND_DISPLAY").is_some()
            || std::env::var("XDG_SESSION_TYPE").is_ok_and(|kind| kind == "wayland")
    }

    pub fn primary_button_down() -> Option<bool> {
        with_x11(|x| {
            let reply = x.conn.query_pointer(x.root).ok()?.reply().ok()?;
            Some(reply.mask.contains(KeyButMask::BUTTON1))
        })
    }

    /// Whether the active window is fullscreen, and its id; the pet's own window counts as
    /// none. Only in an X11 session: under Wayland KWin keeps `_NET_ACTIVE_WINDOW` on the last
    /// X11 window while a Wayland window is in front (a fullscreen game would hide the pet for
    /// good), so it is not read there.
    pub fn active_window() -> (bool, isize) {
        if wayland_session() {
            return (false, 0);
        }
        with_x11(|x| {
            let active = x
                .property(x.root, x.active, AtomEnum::WINDOW)?
                .first()
                .copied()
                .unwrap_or(0);
            if active == 0 {
                return Some((false, 0));
            }
            let own = x
                .property(active, x.pid, AtomEnum::CARDINAL)
                .and_then(|pid| pid.first().copied())
                .is_some_and(|pid| pid == std::process::id());
            if own {
                return Some((false, 0));
            }
            // A window closed in between has no properties any more: not fullscreen.
            let fullscreen = x
                .property(active, x.state, AtomEnum::ATOM)
                .is_some_and(|states| states.contains(&x.fullscreen));
            Some((fullscreen, active as isize))
        })
        .unwrap_or((false, 0))
    }

    /// The managed windows of an X11 session, bottom to top (`_NET_CLIENT_LIST_STACKING`).
    /// `None` under Wayland (XWayland only knows its own windows) or without an EWMH window
    /// manager.
    pub fn clients() -> Option<Vec<super::XClient>> {
        if wayland_session() {
            return None;
        }
        with_x11(|x| {
            let stack = x.property_long(x.root, x.atoms.stacking, AtomEnum::WINDOW, 4096)?;
            let current = x
                .property(x.root, x.atoms.current_desktop, AtomEnum::CARDINAL)
                .and_then(|d| d.first().copied());
            // A window closed between list and query is simply left out.
            Some(
                stack
                    .into_iter()
                    .filter_map(|window| x.client(window, current))
                    .collect(),
            )
        })
    }

    /// Asks the window manager to move the window `id` `dx` px sideways (`_NET_MOVERESIZE_WINDOW`,
    /// static gravity: the client's own position, frame left alone).
    pub fn nudge(id: u32, dx: i32) -> bool {
        use x11rb::protocol::xproto::{ClientMessageEvent, EventMask};
        if wayland_session() {
            return false;
        }
        with_x11(|x| {
            let current = x
                .property(x.root, x.atoms.current_desktop, AtomEnum::CARDINAL)
                .and_then(|d| d.first().copied());
            let Some(client) = x.client(id, current) else {
                return Some(false);
            };
            if !client.plain || !client.normal || client.hidden || client.own_overlay {
                return Some(false);
            }
            // Bits 8/9: x and y given; bits 12-15: source 2 (a pager-like tool); gravity 10: static.
            let flags: u32 = (1 << 8) | (1 << 9) | (2 << 12) | 10;
            let event = ClientMessageEvent::new(
                32,
                id,
                x.atoms.move_resize,
                [flags, (client.x + dx) as u32, client.y as u32, 0, 0],
            );
            x.conn
                .send_event(
                    false,
                    x.root,
                    EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY,
                    event,
                )
                .ok()?;
            x.conn.flush().ok()?;
            Some(true)
        })
        .unwrap_or(false)
    }

    /// The lock screen asks the session bus; it changes rarely, so the answer is kept a second.
    const LOCK_CHECK: Duration = Duration::from_secs(1);
    static LOCK: Mutex<Option<(Instant, bool)>> = Mutex::new(None);
    static BUS: std::sync::OnceLock<Option<zbus::blocking::Connection>> =
        std::sync::OnceLock::new();

    pub fn session_locked() -> bool {
        let Ok(mut cached) = LOCK.lock() else {
            return false;
        };
        if let Some((at, locked)) = *cached
            && at.elapsed() < LOCK_CHECK
        {
            return locked;
        }
        let locked = BUS
            .get_or_init(|| zbus::blocking::Connection::session().ok())
            .as_ref()
            .is_some_and(screensaver_active);
        *cached = Some((Instant::now(), locked));
        locked
    }

    /// Idle-time counter (`next_input_stamp`): counter, when read, and whether the idle time was
    /// ever above zero (a session that always says 0 would otherwise look busy without a pause).
    static IDLE: Mutex<Option<(u32, Instant, bool)>> = Mutex::new(None);

    pub fn input_stamp() -> Option<u32> {
        let bus = BUS
            .get_or_init(|| zbus::blocking::Connection::session().ok())
            .as_ref()?;
        let idle = bus
            .call_method(
                Some("org.freedesktop.ScreenSaver"),
                "/ScreenSaver",
                Some("org.freedesktop.ScreenSaver"),
                "GetSessionIdleTime",
                &(),
            )
            .ok()?
            .body()
            .deserialize::<u32>()
            .ok()?;
        let mut last = IDLE.lock().ok()?;
        let elapsed = last.map_or(0, |(_, at, _)| {
            u32::try_from(at.elapsed().as_millis()).unwrap_or(u32::MAX)
        });
        let stamp = super::next_input_stamp(last.map(|(stamp, _, _)| stamp), elapsed, idle);
        let trusted = idle > 0 || last.is_some_and(|(_, _, trusted)| trusted);
        *last = Some((stamp, Instant::now(), trusted));
        trusted.then_some(stamp)
    }

    /// KDE, Xfce and most others offer `org.freedesktop.ScreenSaver`; GNOME its own name.
    fn screensaver_active(bus: &zbus::blocking::Connection) -> bool {
        [
            (
                "org.freedesktop.ScreenSaver",
                "/ScreenSaver",
                "org.freedesktop.ScreenSaver",
            ),
            (
                "org.gnome.ScreenSaver",
                "/org/gnome/ScreenSaver",
                "org.gnome.ScreenSaver",
            ),
        ]
        .iter()
        .find_map(|(service, path, interface)| {
            let reply = bus
                .call_method(Some(*service), *path, Some(*interface), "GetActive", &())
                .ok()?;
            reply.body().deserialize::<bool>().ok()
        })
        .unwrap_or(false)
    }
}

#[cfg(windows)]
mod win {
    use super::WinRect;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{
        DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GWL_EXSTYLE, GetClassNameW, GetWindowLongPtrW, GetWindowRect,
        GetWindowTextLengthW, IsIconic, IsWindowVisible, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TRANSPARENT,
    };

    /// Desktop, taskbars and similar shell windows: never something to stand on.
    const SHELL_CLASSES: &[&str] = &[
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
    ];
    /// Tool palettes, and click-through overlays (screen recorders, GPU and app overlays often
    /// lie over the whole screen invisibly): neither is something to stand on or covers anything.
    const SKIPPED_EX_STYLES: u32 = WS_EX_TOOLWINDOW.0 | WS_EX_TRANSPARENT.0 | WS_EX_NOACTIVATE.0;
    /// Smaller windows (tooltips, tiny popups) are skipped.
    const MIN_WIDTH: i32 = 120;
    const MIN_HEIGHT: i32 = 60;

    struct Scan {
        exclude: isize,
        windows: Vec<(String, WinRect)>,
    }

    fn class_name(hwnd: HWND) -> String {
        let mut buffer = [0u16; 64];
        // SAFETY: the buffer outlives the call and its length is passed with it.
        let len = unsafe { GetClassNameW(hwnd, &mut buffer) };
        String::from_utf16_lossy(&buffer[..len.max(0) as usize])
    }

    fn frame(hwnd: HWND) -> Option<WinRect> {
        let mut rect = RECT::default();
        // SAFETY: `rect` is a RECT and its size is passed; on failure the plain window rect is used.
        let dwm = unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                (&mut rect as *mut RECT).cast(),
                std::mem::size_of::<RECT>() as u32,
            )
        };
        // SAFETY: as above.
        if dwm.is_err() && unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
            return None;
        }
        Some(WinRect {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
        })
    }

    fn cloaked(hwnd: HWND) -> bool {
        let mut value = 0u32;
        // SAFETY: `value` is the u32 the attribute is documented to write.
        let ok = unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                (&mut value as *mut u32).cast(),
                std::mem::size_of::<u32>() as u32,
            )
        };
        ok.is_ok() && value != 0
    }

    unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
        // SAFETY: `lparam` is the `Scan` handed to `EnumWindows` below, alive for the whole call.
        let scan = unsafe { &mut *(lparam.0 as *mut Scan) };
        if hwnd.0 as isize == scan.exclude {
            return true.into();
        }
        // SAFETY: plain queries on a window handle from `EnumWindows`.
        let shown = unsafe { IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() };
        if !shown || cloaked(hwnd) {
            return true.into();
        }
        // SAFETY: as above.
        let ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
        // SAFETY: as above.
        let titled = unsafe { GetWindowTextLengthW(hwnd) } > 0;
        if ex_style & SKIPPED_EX_STYLES != 0
            || !titled
            || SHELL_CLASSES.contains(&class_name(hwnd).as_str())
        {
            return true.into();
        }
        if let Some(rect) = frame(hwnd)
            && rect.right - rect.left >= MIN_WIDTH
            && rect.bottom - rect.top >= MIN_HEIGHT
        {
            scan.windows.push((format!("{:x}", hwnd.0 as usize), rect));
        }
        true.into()
    }

    /// Average colour of a screen region, taken as an 8×8 thumbnail (the pixels are dropped).
    pub fn average_region(x: i32, y: i32, width: i32, height: i32) -> Option<[u8; 3]> {
        use windows::Win32::Graphics::Gdi::{
            BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleBitmap, CreateCompatibleDC,
            DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, HALFTONE, ReleaseDC, SRCCOPY,
            SelectObject, SetStretchBltMode, StretchBlt,
        };
        const N: i32 = 8;
        if width <= 0 || height <= 0 {
            return None;
        }
        // SAFETY: every GDI object created here is released below; the buffer holds N*N pixels.
        unsafe {
            let screen = GetDC(None);
            if screen.is_invalid() {
                return None;
            }
            let mem = CreateCompatibleDC(Some(screen));
            let bitmap = CreateCompatibleBitmap(screen, N, N);
            let old = SelectObject(mem, bitmap.into());
            let _ = SetStretchBltMode(mem, HALFTONE);
            let copied = StretchBlt(mem, 0, 0, N, N, Some(screen), x, y, width, height, SRCCOPY);
            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: N,
                    biHeight: -N,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut pixels = vec![0u8; (N * N * 4) as usize];
            let lines = GetDIBits(
                mem,
                bitmap,
                0,
                N as u32,
                Some(pixels.as_mut_ptr().cast()),
                &mut info,
                DIB_RGB_COLORS,
            );
            SelectObject(mem, old);
            let _ = DeleteObject(bitmap.into());
            let _ = DeleteDC(mem);
            ReleaseDC(None, screen);
            (copied.as_bool() && lines > 0).then(|| super::average_bgra(&pixels))
        }
    }

    /// File name of the program owning the foreground window (not the pet, not the shell).
    pub fn foreground_app(exclude: isize) -> Option<String> {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
            QueryFullProcessImageNameW,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowThreadProcessId,
        };
        use windows::core::PWSTR;
        // SAFETY: plain query without arguments.
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_invalid()
            || hwnd.0 as isize == exclude
            || SHELL_CLASSES.contains(&class_name(hwnd).as_str())
        {
            return None;
        }
        let mut pid = 0u32;
        // SAFETY: `pid` is a valid out pointer for the call.
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if pid == 0 || pid == std::process::id() {
            return None;
        }
        // SAFETY: the handle is closed below; the buffer length is passed in `len`.
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 520];
            let mut len = buf.len() as u32;
            let done = QueryFullProcessImageNameW(
                process,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            );
            let _ = CloseHandle(process);
            done.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit(['\\', '/']).next().map(str::to_string)
        }
    }

    pub fn is_own(handle: isize) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;
        let mut pid = 0u32;
        // SAFETY: a stale handle only leaves `pid` at 0; `pid` is a valid out pointer.
        unsafe { GetWindowThreadProcessId(HWND(handle as *mut _), Some(&mut pid)) };
        pid == std::process::id()
    }

    /// The foreground window covers its whole monitor (taskbar included); a maximised window
    /// leaves the taskbar free and does not count. The desktop itself never counts.
    pub fn foreground_is(hwnd: isize) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        // SAFETY: plain query without arguments.
        unsafe { GetForegroundWindow() }.0 as isize == hwnd
    }

    pub fn foreground_handle(exclude: isize) -> isize {
        use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        // SAFETY: plain query without arguments.
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_invalid()
            || hwnd.0 as isize == exclude
            || SHELL_CLASSES.contains(&class_name(hwnd).as_str())
        {
            return 0;
        }
        hwnd.0 as isize
    }

    pub fn foreground_fullscreen(exclude: isize) -> bool {
        use windows::Win32::Graphics::Gdi::{
            GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
        };
        use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        // SAFETY: plain query without arguments.
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.is_invalid()
            || hwnd.0 as isize == exclude
            || SHELL_CLASSES.contains(&class_name(hwnd).as_str())
        {
            return false;
        }
        let Some(rect) = frame(hwnd) else {
            return false;
        };
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        // SAFETY: `info` is a MONITORINFO with its size set, as the call requires.
        let found = unsafe {
            let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            GetMonitorInfoW(monitor, &mut info).as_bool()
        };
        let screen = info.rcMonitor;
        found
            && rect.left <= screen.left
            && rect.top <= screen.top
            && rect.right >= screen.right
            && rect.bottom >= screen.bottom
    }

    /// Moves a window the pet stands on a little sideways, without activating or resizing it.
    pub fn nudge(id: &str, dx: i32, exclude: isize) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::{
            IsZoomed, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos,
        };
        // Only a window the scan would offer as a platform (not the shell, no tool window …).
        if dx == 0 || !visible_windows(exclude).iter().any(|(seen, _)| seen == id) {
            return false;
        }
        let Ok(raw) = usize::from_str_radix(id, 16) else {
            return false;
        };
        let hwnd = HWND(raw as *mut core::ffi::c_void);
        // SAFETY: plain queries on a window handle; a window closed meanwhile only fails them.
        if unsafe { IsZoomed(hwnd).as_bool() } || covers_monitor(hwnd) {
            return false;
        }
        let mut rect = RECT::default();
        // SAFETY: `rect` is a valid RECT to write into.
        if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
            return false;
        }
        // SAFETY: moves the window only (no size, no z-order change, no activation).
        unsafe {
            SetWindowPos(
                hwnd,
                None,
                rect.left + dx,
                rect.top,
                0,
                0,
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOSIZE,
            )
        }
        .is_ok()
    }

    /// A window id from the scan that is neither maximised nor fullscreen.
    pub fn plain_window(id: &str) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::IsZoomed;
        let Ok(raw) = usize::from_str_radix(id, 16) else {
            return false;
        };
        let hwnd = HWND(raw as *mut core::ffi::c_void);
        // SAFETY: a plain query on a window handle; a window closed meanwhile only fails it.
        !unsafe { IsZoomed(hwnd).as_bool() } && !covers_monitor(hwnd)
    }

    /// The pet's window `own` goes right below the window `id` (one the scan offers).
    pub fn tuck(own: isize, id: &str) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::{
            SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos,
        };
        if !visible_windows(own).iter().any(|(seen, _)| seen == id) {
            return false;
        }
        let Ok(raw) = usize::from_str_radix(id, 16) else {
            return false;
        };
        // SAFETY: only the z-order of the pet's own live window changes; no move, no activation.
        unsafe {
            SetWindowPos(
                HWND(own as *mut core::ffi::c_void),
                Some(HWND(raw as *mut core::ffi::c_void)),
                0,
                0,
                0,
                0,
                SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
            )
        }
        .is_ok()
    }

    /// Whether a window covers its whole monitor (fullscreen).
    fn covers_monitor(hwnd: HWND) -> bool {
        use windows::Win32::Graphics::Gdi::{
            GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
        };
        let Some(rect) = frame(hwnd) else {
            return false;
        };
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        // SAFETY: `info` is a MONITORINFO with its size set, as the call requires.
        let found = unsafe {
            let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            GetMonitorInfoW(monitor, &mut info).as_bool()
        };
        let screen = info.rcMonitor;
        found
            && rect.left <= screen.left
            && rect.top <= screen.top
            && rect.right >= screen.right
            && rect.bottom >= screen.bottom
    }

    /// The input desktop cannot be opened while the session is locked (secure desktop).
    pub fn session_locked() -> bool {
        use windows::Win32::System::StationsAndDesktops::{
            CloseDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_SWITCHDESKTOP, OpenInputDesktop,
        };
        // SAFETY: the handle is closed right away; nothing else uses it.
        unsafe {
            match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_SWITCHDESKTOP) {
                Ok(desktop) => {
                    let _ = CloseDesktop(desktop);
                    false
                }
                Err(_) => true,
            }
        }
    }

    /// Visible, normal top-level windows, top to bottom.
    pub fn visible_windows(exclude: isize) -> Vec<(String, WinRect)> {
        let mut scan = Scan {
            exclude,
            windows: Vec::new(),
        };
        // SAFETY: `visit` only touches `scan` through the pointer, during this call.
        let _ = unsafe { EnumWindows(Some(visit), LPARAM(&mut scan as *mut Scan as isize)) };
        scan.windows
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> WinRect {
        WinRect {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn ignore_list_matches_names_without_case_and_remembers_the_last_program() {
        set_ignored_apps(&[" Game.EXE ".into(), "".into()]);
        assert!(!note_foreground(Some("editor.exe".into())));
        assert_eq!(last_app(), "editor.exe");
        assert!(note_foreground(Some("GAME.exe".into())));
        assert_eq!(last_app(), "game.exe");
        // Nothing in front (pet or shell): not ignored, the last program stays.
        assert!(!note_foreground(None));
        assert_eq!(last_app(), "game.exe");
        set_ignored_apps(&[]);
        assert!(!note_foreground(Some("game.exe".into())));
    }

    #[test]
    fn the_last_window_is_never_one_of_the_app() {
        note_window(7, 99, false);
        note_window(0, 99, false);
        note_window(50, 99, true);
        assert_eq!((last_window(), main_in_front()), (Some(7), false));
        note_window(99, 99, true);
        assert_eq!((last_window(), main_in_front()), (Some(7), true));
        note_window(8, 99, false);
        assert_eq!((last_window(), main_in_front()), (Some(8), false));
    }

    #[test]
    fn the_input_counter_goes_up_only_when_the_idle_time_fell_behind() {
        assert_eq!(next_input_stamp(None, 0, 5000), 0);
        // Idle the whole time (polled every 15 s): the idle time is longer than the time passed.
        assert_eq!(next_input_stamp(Some(3), 15_000, 20_000), 3);
        assert_eq!(next_input_stamp(Some(3), 15_000, 15_000), 3);
        // Typing all along: the idle time stays short, each poll counts.
        assert_eq!(next_input_stamp(Some(3), 15_000, 150), 4);
        assert_eq!(next_input_stamp(Some(u32::MAX), 2000, 50), 0);
    }

    #[test]
    fn the_shortcut_wish_outlasts_a_short_look_away() {
        let game = ScreenState {
            fullscreen: true,
            ..ScreenState::default()
        };
        let desk = ScreenState::default();
        let t0 = std::time::Instant::now();
        let at = |s: u64| t0 + std::time::Duration::from_secs(s);
        set_summon(false);
        assert!(!with_summon_at(game, at(0)).summoned);
        flip_summon();
        assert!(with_summon_at(game, at(1)).summoned);
        // The start menu or the desktop for a moment: the wish stays, back in the game it shows.
        assert!(with_summon_at(desk, at(30)).summoned);
        assert!(with_summon_at(game, at(40)).summoned);
        // Away from the game for good: forgotten, the next game starts without it.
        assert!(with_summon_at(desk, at(100)).summoned);
        assert!(!with_summon_at(desk, at(40 + SUMMON_GRACE.as_secs())).summoned);
        assert!(!with_summon_at(game, at(500)).summoned);
        flip_summon();
        flip_summon();
        assert!(!with_summon_at(game, at(501)).summoned);
    }

    #[test]
    fn the_game_behind_the_pet_still_counts() {
        let game = ScreenState {
            fullscreen: true,
            focus: 7,
            ..ScreenState::default()
        };
        note_steps_back(&game);
        assert!(steps_back_behind());
        // The pet itself (or the shell) in front: focus 0 keeps the game's verdict.
        note_steps_back(&ScreenState::default());
        assert!(steps_back_behind());
        // Another plain program in front: no longer.
        note_steps_back(&ScreenState {
            focus: 9,
            ..ScreenState::default()
        });
        assert!(!steps_back_behind());
    }

    #[test]
    fn averages_bgra_pixels_into_rgb() {
        // Two pixels: BGRA (0,0,200,255) and (100,0,100,255) -> R 150, G 0, B 50.
        assert_eq!(
            average_bgra(&[0, 0, 200, 255, 100, 0, 100, 255]),
            [150, 0, 50]
        );
        assert_eq!(average_bgra(&[]), [128, 128, 128]);
    }

    fn client(id: u32, x: i32, y: i32, width: u32, height: u32) -> XClient {
        XClient {
            id,
            x,
            y,
            width,
            height,
            frame: None,
            gtk_frame: None,
            normal: true,
            hidden: false,
            on_desktop: true,
            own_overlay: false,
            plain: true,
        }
    }

    #[test]
    fn an_x11_frame_adds_the_title_bar_and_a_gtk_shadow_is_taken_off() {
        let mut framed = client(1, 100, 130, 400, 300);
        framed.frame = Some([2, 2, 30, 2]);
        assert_eq!(framed.outline(), rect(98, 100, 502, 432));
        let mut csd = client(2, 100, 100, 400, 300);
        csd.gtk_frame = Some([20, 20, 15, 25]);
        assert_eq!(csd.outline(), rect(120, 115, 480, 375));
    }

    #[test]
    fn the_x11_stack_comes_top_down_without_panels_minimised_or_own_windows() {
        let mut panel = client(0x10, 0, 0, 1920, 40);
        panel.normal = false;
        let mut minimised = client(0x11, 0, 100, 800, 600);
        minimised.hidden = true;
        let mut elsewhere = client(0x12, 0, 100, 800, 600);
        elsewhere.on_desktop = false;
        let mut pet = client(0x13, 300, 300, 400, 400);
        pet.own_overlay = true;
        let tooltip = client(0x14, 10, 10, 100, 30);
        let bottom = client(0xa1, 0, 200, 800, 600);
        let top = client(0xb2, 400, 100, 800, 600);
        let stack = [bottom, panel, minimised, elsewhere, pet, tooltip, top];
        let windows = x11_windows(&stack);
        let ids: Vec<&str> = windows.iter().map(|(id, _)| id.as_str()).collect();
        assert_eq!(ids, ["b2", "a1"]);
        // The upper window cuts the lower one's edge where it lies across it.
        let edges = visible_edges(&windows);
        assert_eq!(edges.len(), 2);
        assert_eq!((edges[1].left, edges[1].right), (0, 400));
    }

    #[test]
    fn a_free_window_is_one_platform() {
        let edges = visible_edges(&[("a".into(), rect(100, 200, 900, 700))]);
        assert_eq!(
            edges,
            vec![Platform {
                id: "a".into(),
                left: 100,
                right: 900,
                y: 200
            }]
        );
    }

    #[test]
    fn a_higher_window_cuts_the_edge_below() {
        let edges = visible_edges(&[
            ("top".into(), rect(400, 100, 600, 500)),
            ("below".into(), rect(100, 200, 900, 700)),
        ]);
        let below: Vec<_> = edges.iter().filter(|p| p.id == "below").collect();
        assert_eq!(below.len(), 2);
        assert_eq!((below[0].left, below[0].right), (100, 400));
        assert_eq!((below[1].left, below[1].right), (600, 900));
    }

    #[test]
    fn a_window_that_only_touches_the_line_does_not_cover_it() {
        let edges = visible_edges(&[
            ("above".into(), rect(100, 0, 900, 200)),
            ("below".into(), rect(100, 200, 900, 700)),
        ]);
        assert!(
            edges
                .iter()
                .any(|p| p.id == "below" && p.left == 100 && p.right == 900)
        );
    }

    #[test]
    fn a_fully_covered_or_narrow_edge_is_left_out() {
        let edges = visible_edges(&[
            ("cover".into(), rect(0, 0, 1000, 1000)),
            ("hidden".into(), rect(100, 200, 900, 700)),
        ]);
        assert!(edges.iter().all(|p| p.id != "hidden"));
        let narrow = visible_edges(&[
            ("top".into(), rect(130, 100, 900, 500)),
            ("below".into(), rect(100, 200, 900, 700)),
        ]);
        assert!(narrow.iter().all(|p| p.id != "below"));
    }
}

#[cfg(all(test, windows))]
mod live {
    /// Prints what the scan sees on this machine (`cargo test scan_prints -- --ignored --nocapture`).
    #[test]
    #[ignore]
    fn scan_prints_the_desktop() {
        for window in super::win::visible_windows(0) {
            println!("{window:?}");
        }
        for platform in super::scan(0) {
            println!("{platform:?}");
        }
    }
}
