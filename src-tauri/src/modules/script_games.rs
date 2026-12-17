//! Own mini-games as JavaScript (Roadmap B17, step 2): one `.js` file per game in
//! `<Daten>/games/`. The backend only lists the files; the game runs in the frontend's QuickJS
//! sandbox (`src/games/script/`), never here. Files starting with `_` or `.` are skipped, so the
//! template `_template.js` (the shipped Three in a Row) does not show up twice.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use ts_rs::TS;

const TEMPLATE: &str = include_str!("../../../presets/games/tic-tac-toe.js");
const TEMPLATE_FILE: &str = "_template.js";
/// A game file larger than this is skipped (the sandbox takes 100 000 characters).
const MAX_BYTES: u64 = 400 * 1024;
/// At most this many games are read.
const MAX_FILES: usize = 200;

/// One game file as the frontend loads it.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct ScriptGameFile {
    /// File name in the games folder (no path).
    pub file: String,
    pub code: String,
    /// `folder` (the user's own) or `hub` (installed from the hub).
    pub source: String,
}

pub fn games_dir() -> PathBuf {
    crate::modules::paths::base_dirs().1.join("games")
}

/// Games installed from the hub (managed by the app, not by the user).
pub fn hub_games_dir() -> PathBuf {
    games_dir().join("hub")
}

/// The user's games and the installed hub games.
pub fn list_all() -> Vec<ScriptGameFile> {
    let mut files = list_in(&games_dir(), "folder");
    files.extend(list_in(&hub_games_dir(), "hub"));
    files
}

fn listed(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    !name.starts_with(['_', '.'])
        && path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("js"))
}

/// The game files in `dir`, sorted by name; unreadable or too large files are left out.
pub fn list_in(dir: &Path, source: &str) -> Vec<ScriptGameFile> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<ScriptGameFile> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| listed(path))
        .filter(|path| {
            fs::metadata(path).is_ok_and(|meta| meta.is_file() && meta.len() <= MAX_BYTES)
        })
        .filter_map(|path| {
            let code = fs::read_to_string(&path).ok()?;
            let file = path.file_name()?.to_str()?.to_string();
            Some(ScriptGameFile {
                file,
                code,
                source: source.to_string(),
            })
        })
        .collect();
    files.sort_by(|a, b| a.file.cmp(&b.file));
    files.truncate(MAX_FILES);
    files
}

/// Creates the folder with the template for the user to open.
pub fn prepare_dir() -> Result<PathBuf, String> {
    let dir = games_dir();
    fs::create_dir_all(&dir).map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    let _ = fs::write(dir.join(TEMPLATE_FILE), TEMPLATE);
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_only_plain_game_files() {
        let dir = std::env::temp_dir().join(format!("otakusoul-games-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("sub.js")).unwrap();
        fs::write(dir.join("b.js"), "var game = {};").unwrap();
        fs::write(dir.join("A.JS"), "var game = {};").unwrap();
        fs::write(dir.join("_template.js"), TEMPLATE).unwrap();
        fs::write(dir.join(".hidden.js"), "x").unwrap();
        fs::write(dir.join("notes.txt"), "x").unwrap();
        fs::write(dir.join("big.js"), "x".repeat(MAX_BYTES as usize + 1)).unwrap();
        let names: Vec<_> = list_in(&dir, "folder")
            .into_iter()
            .map(|f| f.file)
            .collect();
        assert_eq!(names, ["A.JS", "b.js"]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_missing_folder_is_no_error() {
        assert!(list_in(Path::new("/does/not/exist/otakusoul"), "folder").is_empty());
    }

    #[test]
    fn the_template_defines_a_game() {
        assert!(TEMPLATE.contains("var game = {"));
        assert!(TEMPLATE.contains("id: 'tic-tac-toe'"));
    }
}
