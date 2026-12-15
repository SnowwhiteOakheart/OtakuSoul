//! Leftover local servers of an earlier app session.
//!
//! When the app is killed or crashes, its `llama-server` may keep running: it holds the port (the
//! next start fails with "address in use") and VRAM. Before a start the app looks for such a
//! server and ends it, but only when everything points to an orphan of its own:
//! - the program is the server binary the app is about to start (or one from its runtimes folder),
//! - its command line uses the very port the app wants,
//! - the process that started it is gone (or its id now belongs to a newer process).
//!
//! A server of another program, or of a second app instance that still runs, is never touched.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tracing::{info, warn};

/// What the decision needs to know about a process.
#[derive(Debug, Clone)]
pub struct ProcessFacts {
    pub pid: u32,
    pub exe: Option<PathBuf>,
    pub cmd: Vec<String>,
    /// The parent still runs and started before this process (an id is reused after an exit).
    pub parent_alive: bool,
}

/// The value after `--port` (or `--port=N`), if any.
fn port_of(cmd: &[String]) -> Option<u16> {
    let mut args = cmd.iter();
    while let Some(arg) = args.next() {
        if arg == "--port" {
            return args.next().and_then(|v| v.parse().ok());
        }
        if let Some(value) = arg.strip_prefix("--port=") {
            return value.parse().ok();
        }
    }
    None
}

fn same_path(a: &Path, b: &Path) -> bool {
    let canonical = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let (a, b) = (canonical(a), canonical(b));
    if cfg!(windows) {
        a.to_string_lossy()
            .eq_ignore_ascii_case(&b.to_string_lossy())
    } else {
        a == b
    }
}

fn is_inside(path: &Path, dir: &Path) -> bool {
    let canonical = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let (path, dir) = (canonical(path), canonical(dir));
    if cfg!(windows) {
        let (p, d) = (
            path.to_string_lossy().to_lowercase(),
            dir.to_string_lossy().to_lowercase(),
        );
        p.strip_prefix(d.trim_end_matches('\\'))
            .is_some_and(|rest| rest.starts_with('\\'))
    } else {
        path.starts_with(&dir)
    }
}

/// Whether `process` is an orphaned server of this app on `port`.
pub fn is_orphaned_server(
    process: &ProcessFacts,
    port: u16,
    binary: &Path,
    runtimes_dir: Option<&Path>,
) -> bool {
    let Some(exe) = process.exe.as_deref() else {
        return false;
    };
    let ours = same_path(exe, binary) || runtimes_dir.is_some_and(|dir| is_inside(exe, dir));
    ours && port_of(&process.cmd) == Some(port) && !process.parent_alive
}

fn processes() -> Vec<ProcessFacts> {
    let Ok(system) = sysinfo::System::new_all() else {
        return Vec::new();
    };
    system
        .processes()
        .values()
        .map(|p| {
            let parent_alive = p
                .parent()
                .and_then(|parent| system.process(parent))
                .is_some_and(|parent| parent.start_time() <= p.start_time());
            ProcessFacts {
                pid: p.pid().as_u32(),
                exe: p.exe().map(Path::to_path_buf),
                cmd: p
                    .cmd()
                    .iter()
                    .map(|a: &OsString| a.to_string_lossy().into_owned())
                    .collect(),
                parent_alive,
            }
        })
        .collect()
}

/// Ends orphaned servers of this app on `port`; returns their process ids. Waits a moment for
/// the port to be free again.
pub async fn reap(port: u16, binary: &Path, runtimes_dir: Option<PathBuf>) -> Vec<u32> {
    let binary = binary.to_path_buf();
    let killed = tokio::task::spawn_blocking(move || {
        let orphans: Vec<u32> = processes()
            .into_iter()
            .filter(|p| is_orphaned_server(p, port, &binary, runtimes_dir.as_deref()))
            .map(|p| p.pid)
            .collect();
        if orphans.is_empty() {
            return orphans;
        }
        let Ok(system) = sysinfo::System::new_all() else {
            return Vec::new();
        };
        orphans
            .into_iter()
            .filter(|pid| {
                let ended = system
                    .process(sysinfo::Pid::from_u32(*pid))
                    .is_some_and(sysinfo::Process::kill);
                if ended {
                    info!("Verwaisten llama-server beendet (PID {pid}, Port {port})");
                } else {
                    warn!(
                        "Verwaister llama-server (PID {pid}, Port {port}) ließ sich nicht beenden"
                    );
                }
                ended
            })
            .collect()
    })
    .await
    .unwrap_or_default();
    if !killed.is_empty() {
        for _ in 0..30 {
            if tokio::net::TcpListener::bind(("127.0.0.1", port))
                .await
                .is_ok()
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }
    killed
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts(exe: &str, cmd: &[&str], parent_alive: bool) -> ProcessFacts {
        ProcessFacts {
            pid: 7,
            exe: Some(PathBuf::from(exe)),
            cmd: cmd.iter().map(|s| s.to_string()).collect(),
            parent_alive,
        }
    }

    #[test]
    fn reads_the_port_in_both_spellings() {
        let cmd = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(port_of(&cmd(&["-m", "x", "--port", "48596"])), Some(48596));
        assert_eq!(port_of(&cmd(&["--port=8080"])), Some(8080));
        assert_eq!(port_of(&cmd(&["--port"])), None);
        assert_eq!(port_of(&cmd(&["-m", "x"])), None);
    }

    #[test]
    fn only_an_orphan_of_this_app_on_the_same_port_counts() {
        let dir = std::env::temp_dir()
            .join("otakusoul-stale-test")
            .join("runtimes");
        let bin = dir.join("llama.cpp").join("llama-server.exe");
        let bin_str = bin.to_string_lossy().into_owned();
        let args = ["llama-server", "--port", "48596"];
        // Orphan of this app.
        assert!(is_orphaned_server(
            &facts(&bin_str, &args, false),
            48596,
            &bin,
            Some(&dir)
        ));
        // Another runtime from the app's folder counts too.
        let other = dir.join("llama.cpp").join("b2").join("llama-server.exe");
        assert!(is_orphaned_server(
            &facts(&other.to_string_lossy(), &args, false),
            48596,
            &bin,
            Some(&dir)
        ));
        // Its starter still runs (a second app instance): keep it.
        assert!(!is_orphaned_server(
            &facts(&bin_str, &args, true),
            48596,
            &bin,
            Some(&dir)
        ));
        // Another port.
        assert!(!is_orphaned_server(
            &facts(&bin_str, &args, false),
            8080,
            &bin,
            Some(&dir)
        ));
        // Somebody else's llama-server elsewhere.
        assert!(!is_orphaned_server(
            &facts("/opt/other/llama-server", &args, false),
            48596,
            &bin,
            Some(&dir)
        ));
        // Unknown program path: never.
        let mut unknown = facts(&bin_str, &args, false);
        unknown.exe = None;
        assert!(!is_orphaned_server(&unknown, 48596, &bin, Some(&dir)));
    }
}
