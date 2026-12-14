//! Godot extension without any classes. Godot 4.8 makes its process only system DPI aware
//! (`DisplayServerWindows`), so on a second monitor with another scaling every coordinate is off.
//! Extensions load before the display server starts, and the first one to set the awareness wins.

use std::ffi::c_void;

/// `GDExtensionInitialization` of Godot's `gdextension_interface.h`.
#[repr(C)]
pub struct Initialization {
    minimum_level: i32,
    userdata: *mut c_void,
    initialize: extern "C" fn(*mut c_void, i32),
    deinitialize: extern "C" fn(*mut c_void, i32),
}

extern "C" fn nothing(_userdata: *mut c_void, _level: i32) {}

/// # Safety
/// Called by Godot with a valid `init`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn otakusoul_figure_init(
    _get_proc_address: *const c_void,
    _library: *mut c_void,
    init: *mut Initialization,
) -> u8 {
    #[cfg(windows)]
    {
        use windows::Win32::UI::HiDpi::{
            DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext,
        };
        // SAFETY: plain call; it only fails when the awareness is already set.
        if let Err(error) =
            unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) }
        {
            eprintln!("DPI awareness: {error}");
        }
    }
    // SAFETY: Godot hands over a valid, writable struct (see above).
    unsafe {
        (*init).minimum_level = 0;
        (*init).userdata = std::ptr::null_mut();
        (*init).initialize = nothing;
        (*init).deinitialize = nothing;
    }
    1
}
