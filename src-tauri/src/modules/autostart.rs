//! Start with Windows, only when the user switched it on. The system's own entry
//! (`HKCU\…\Run`) is the single source of truth: it can also be switched off in the Task Manager,
//! and a copy in the settings would travel to other devices. The installer removes the value named
//! after the product when uninstalling, so the name must stay `OtakuSoul`.

use std::path::{Path, PathBuf};

/// Argument of the entry: the main window stays in the tray.
pub const HIDDEN_ARG: &str = "--hidden";

#[cfg(windows)]
const ENTRY: &str = "OtakuSoul";
#[cfg(windows)]
const APPROVED_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

/// Only an installed Windows app: a development build or a test profile would otherwise put
/// itself into the user's real login.
fn available() -> bool {
    cfg!(windows) && !cfg!(debug_assertions) && super::paths::isolated_home().is_none()
}

#[cfg(windows)]
fn entry(name: &str, program: &Path) -> Result<auto_launch::AutoLaunch, String> {
    auto_launch::AutoLaunchBuilder::new()
        .set_app_name(name)
        .set_app_path(&program.display().to_string())
        .set_args(&[HIDDEN_ARG])
        // Never for all users: the uninstaller only cleans up the current one.
        .set_windows_enable_mode(auto_launch::WindowsEnableMode::CurrentUser)
        .build()
        .map_err(|e| e.to_string())
}

/// Removes the Task Manager's note about the entry, which `disable` leaves behind.
#[cfg(windows)]
fn forget_approval(name: &str) {
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RegDeleteKeyValueW};
    use windows::core::HSTRING;
    // SAFETY: both strings outlive the call; a missing value is fine.
    unsafe {
        let _ = RegDeleteKeyValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from(APPROVED_KEY),
            &HSTRING::from(name),
        );
    }
}

#[cfg(windows)]
fn own_entry() -> Result<auto_launch::AutoLaunch, String> {
    let program = std::env::current_exe().map_err(|e| e.to_string())?;
    entry(ENTRY, &program)
}

/// Whether the app starts at login; `None` where this is not offered.
pub fn state() -> Option<bool> {
    if !available() {
        return None;
    }
    #[cfg(windows)]
    return match own_entry().and_then(|e| e.is_enabled().map_err(|e| e.to_string())) {
        Ok(on) => Some(on),
        Err(e) => {
            tracing::warn!("Autostart nicht lesbar: {e}");
            Some(false)
        }
    };
    #[cfg(not(windows))]
    None
}

pub fn set(on: bool) -> Result<(), String> {
    if !available() {
        return Ok(());
    }
    #[cfg(windows)]
    {
        let entry = own_entry()?;
        if on {
            entry.enable().map_err(|e| e.to_string())?;
        } else {
            entry.disable().map_err(|e| e.to_string())?;
            forget_approval(ENTRY);
        }
    }
    #[cfg(not(windows))]
    let _ = on;
    Ok(())
}

fn show_marker() -> PathBuf {
    super::paths::base_dirs().0.join("show-next-start")
}

/// Restarting (update) passes the arguments on, so an app started at login would come back
/// hidden right after the user asked for the update. The next start shows the window.
pub fn show_next_start(on: bool) -> std::io::Result<()> {
    let marker = show_marker();
    if on {
        std::fs::write(marker, "")
    } else {
        std::fs::remove_file(marker)
    }
}

/// Whether this start leaves the main window in the tray.
pub fn starts_hidden() -> bool {
    hidden(std::env::args(), &show_marker())
}

fn hidden(args: impl IntoIterator<Item = String>, marker: &Path) -> bool {
    let show = std::fs::remove_file(marker).is_ok();
    !show && has_hidden_arg(args)
}

pub fn has_hidden_arg(args: impl IntoIterator<Item = String>) -> bool {
    args.into_iter().skip(1).any(|arg| arg == HIDDEN_ARG)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_string()).collect()
    }

    #[test]
    fn hidden_only_with_the_argument_and_without_a_marker() {
        let marker =
            std::env::temp_dir().join(format!("otakusoul-show-next-{}", std::process::id()));
        let _ = std::fs::remove_file(&marker);
        assert!(!hidden(args(&["app"]), &marker));
        assert!(hidden(args(&["app", HIDDEN_ARG]), &marker));
        // The marker counts once.
        std::fs::write(&marker, "").unwrap();
        assert!(!hidden(args(&["app", HIDDEN_ARG]), &marker));
        assert!(hidden(args(&["app", HIDDEN_ARG]), &marker));
    }

    /// Round trip through the real registry under a name of its own.
    #[cfg(windows)]
    #[test]
    fn entry_is_written_quoted_and_removed() {
        use windows::Win32::System::Registry::{
            HKEY_CURRENT_USER, RRF_RT_ANY, RRF_RT_REG_SZ, RegGetValueW,
        };
        use windows::core::HSTRING;
        let name = format!("OtakuSoul-Test-{}", std::process::id());
        let read = || {
            let mut buffer = [0u16; 512];
            let mut size = std::mem::size_of_val(&buffer) as u32;
            // SAFETY: the buffer and its size in bytes belong together and outlive the call.
            let status = unsafe {
                RegGetValueW(
                    HKEY_CURRENT_USER,
                    &HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Run"),
                    &HSTRING::from(name.as_str()),
                    RRF_RT_REG_SZ,
                    None,
                    Some(buffer.as_mut_ptr().cast()),
                    Some(&mut size),
                )
            };
            status
                .is_ok()
                .then(|| String::from_utf16_lossy(&buffer[..(size as usize / 2).saturating_sub(1)]))
        };
        let program = Path::new(r"C:\Program Files\Otaku Soul\otakusoul.exe");
        let entry = entry(&name, program).unwrap();
        assert!(!entry.is_enabled().unwrap());
        entry.enable().unwrap();
        let (written, on) = (read(), entry.is_enabled());
        entry.disable().unwrap();
        forget_approval(&name);
        // SAFETY: only asks whether the value exists.
        let approval = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                &HSTRING::from(APPROVED_KEY),
                &HSTRING::from(name.as_str()),
                RRF_RT_ANY,
                None,
                None,
                None,
            )
        };
        assert!(approval.is_err(), "Task-Manager-Eintrag bleibt zurück");
        assert_eq!(
            written.as_deref(),
            Some(r#""C:\Program Files\Otaku Soul\otakusoul.exe" --hidden"#)
        );
        assert!(on.unwrap());
        assert_eq!(read(), None);
    }
}
