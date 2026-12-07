//! Named save points of a story: `<data>/stage-checkpoints/<scene>/<id>.json`.
//!
//! Kept apart from the scene file (which every turn rewrites) and from the in-memory undo
//! snapshots (gone after a restart). Restoring brings back the whole scene state; what party
//! members already learned through Soul Memory stays, so the restored log counts as synced.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::SceneState;

/// At most this many save points per scene: the oldest go first.
pub const MAX_CHECKPOINTS: usize = 30;

/// A save point as the list shows it (without the saved state).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageCheckpointInfo {
    pub id: String,
    pub name: String,
    /// Milliseconds since 1970.
    #[ts(type = "number")]
    pub created_at: i64,
    /// Lines in the story log at that point.
    #[ts(type = "number")]
    pub turns: usize,
    pub location: String,
}

#[derive(Serialize, Deserialize)]
struct CheckpointFile {
    #[serde(flatten)]
    info: StageCheckpointInfo,
    state: SceneState,
}

fn safe(part: &str) -> String {
    part.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn root() -> PathBuf {
    PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir).join("stage-checkpoints")
}

fn folder_in(root: &Path, scene_id: &str) -> PathBuf {
    root.join(safe(scene_id))
}

fn read(path: &Path) -> Option<CheckpointFile> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

fn list_in(root: &Path, scene_id: &str) -> Vec<StageCheckpointInfo> {
    let Ok(entries) = fs::read_dir(folder_in(root, scene_id)) else {
        return Vec::new();
    };
    let mut list: Vec<StageCheckpointInfo> = entries
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| read(&e.path()).map(|f| f.info))
        .collect();
    // Newest first.
    list.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(b.id.cmp(&a.id)));
    list
}

fn create_in(root: &Path, state: &SceneState, name: &str) -> Result<StageCheckpointInfo, String> {
    let dir = folder_in(root, &state.definition.id);
    fs::create_dir_all(&dir).map_err(|e| crate::err!("backend.stage.checkpointSave", error = e))?;
    let created_at = chrono::Utc::now().timestamp_millis();
    let mut id = created_at.to_string();
    let mut n = 1;
    while dir.join(format!("{id}.json")).exists() {
        n += 1;
        id = format!("{created_at}-{n}");
    }
    let name = name.trim();
    let info = StageCheckpointInfo {
        id: id.clone(),
        name: if name.is_empty() {
            state.world.location.clone()
        } else {
            name.chars().take(80).collect()
        },
        created_at,
        turns: state.chat_log.len(),
        location: state.world.location.clone(),
    };
    let text = serde_json::to_string(&CheckpointFile {
        info: info.clone(),
        state: state.clone(),
    })
    .map_err(|e| crate::err!("backend.stage.checkpointSave", error = e))?;
    fs::write(dir.join(format!("{id}.json")), text)
        .map_err(|e| crate::err!("backend.stage.checkpointSave", error = e))?;
    for old in list_in(root, &state.definition.id)
        .into_iter()
        .skip(MAX_CHECKPOINTS)
    {
        let _ = fs::remove_file(dir.join(format!("{}.json", safe(&old.id))));
    }
    Ok(info)
}

fn load_in(root: &Path, scene_id: &str, id: &str) -> Result<SceneState, String> {
    let file = read(&folder_in(root, scene_id).join(format!("{}.json", safe(id))))
        .ok_or_else(|| crate::err!("backend.stage.checkpointMissing"))?;
    let mut state = file.state;
    // Soul Memory keeps what the party learned since: count the restored log as synced so
    // the same lines are not remembered a second time.
    let len = state.chat_log.len();
    for name in state.definition.party.clone() {
        state.memory_sync.insert(name, len);
    }
    Ok(state)
}

fn delete_in(root: &Path, scene_id: &str, id: &str) -> Result<(), String> {
    let path = folder_in(root, scene_id).join(format!("{}.json", safe(id)));
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(crate::err!("backend.stage.checkpointSave", error = e)),
    }
}

/// Save points of a scene, newest first.
pub fn list_checkpoints(scene_id: &str) -> Vec<StageCheckpointInfo> {
    list_in(&root(), scene_id)
}

/// Keeps `state` as a save point named `name` (the place when empty).
pub fn create_checkpoint(state: &SceneState, name: &str) -> Result<StageCheckpointInfo, String> {
    create_in(&root(), state, name)
}

/// The scene state of a save point, ready to become the current one.
pub fn load_checkpoint(scene_id: &str, id: &str) -> Result<SceneState, String> {
    load_in(&root(), scene_id, id)
}

pub fn delete_checkpoint(scene_id: &str, id: &str) -> Result<(), String> {
    delete_in(&root(), scene_id, id)
}

/// Removes all save points of a scene (when the scene itself is deleted).
pub fn delete_scene_checkpoints(scene_id: &str) {
    let _ = fs::remove_dir_all(folder_in(&root(), scene_id));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::stage::{SceneTurnMessage, StageEngine};

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "otakusoul-checkpoints-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn line(text: &str) -> SceneTurnMessage {
        serde_json::from_value(serde_json::json!({
            "id": text, "sender_id": "gm", "sender_name": "GM", "sender_role": "gm",
            "content": text, "timestamp": 0
        }))
        .expect("turn message")
    }

    #[test]
    fn restore_brings_back_the_log_and_counts_it_as_remembered() {
        let root = temp_root("restore");
        let mut state = StageEngine::new().get_state();
        state.definition.party = vec!["Ayu".into()];
        state.chat_log = vec![line("one"), line("two")];
        state.memory_sync.insert("Ayu".into(), 0);
        let info = create_in(&root, &state, "  Vor dem Tor ").unwrap();
        assert_eq!(info.name, "Vor dem Tor");
        assert_eq!(info.turns, 2);

        let restored = load_in(&root, &state.definition.id, &info.id).unwrap();
        assert_eq!(restored.chat_log.len(), 2);
        assert_eq!(restored.memory_sync.get("Ayu"), Some(&2));

        assert_eq!(list_in(&root, &state.definition.id), vec![info.clone()]);
        delete_in(&root, &state.definition.id, &info.id).unwrap();
        assert!(list_in(&root, &state.definition.id).is_empty());
        assert!(load_in(&root, &state.definition.id, &info.id).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn keeps_at_most_the_newest_checkpoints() {
        let root = temp_root("limit");
        let state = StageEngine::new().get_state();
        for i in 0..MAX_CHECKPOINTS + 2 {
            create_in(&root, &state, &format!("cp {i}")).unwrap();
        }
        let list = list_in(&root, &state.definition.id);
        assert_eq!(list.len(), MAX_CHECKPOINTS);
        assert_eq!(list[0].name, format!("cp {}", MAX_CHECKPOINTS + 1));
        // An id from outside cannot leave the folder.
        assert!(load_in(&root, &state.definition.id, "../../etc").is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
