//! Search through the saved stories: what was said in a scene and its chronicle (the consequence
//! ledger). Only scenes in the user's folder count; bundled presets hold no progress.

use super::*;
use crate::modules::memory::{SearchHit, matches_terms, search_snippet, search_terms};
use serde::Deserialize;
use std::path::Path;

/// Just the parts of a saved scene the search reads (the full state is far larger).
#[derive(Deserialize)]
struct SearchView {
    definition: DefinitionView,
    #[serde(default)]
    chat_log: Vec<TurnView>,
    #[serde(default)]
    consequence_ledger: Vec<LedgerView>,
}

#[derive(Deserialize)]
struct DefinitionView {
    #[serde(default)]
    id: String,
    #[serde(default)]
    title: String,
}

#[derive(Deserialize)]
struct TurnView {
    #[serde(default)]
    id: String,
    #[serde(default)]
    content: String,
}

#[derive(Deserialize)]
struct LedgerView {
    #[serde(default)]
    id: String,
    #[serde(default)]
    text: String,
}

/// Turns and chronicle entries of saved scenes that hold every word of `query`, newest scene
/// first and within a scene the latest turn first, at most `limit` in all.
pub fn search_scene_logs(query: &str, limit: usize) -> Vec<SearchHit> {
    let paths = resolve_app_paths();
    search_scene_logs_in(Path::new(&paths.scenes_dir), query, limit)
}

pub(crate) fn search_scene_logs_in(dir: &Path, query: &str, limit: usize) -> Vec<SearchHit> {
    let terms = search_terms(query);
    if terms.is_empty() || limit == 0 {
        return Vec::new();
    }
    // Scene files sit in the folder or one folder deeper (user folders).
    let mut files: Vec<(std::path::PathBuf, u64)> = Vec::new();
    let mut collect = |dir: &Path| {
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.extension().is_some_and(|ext| ext == "json") {
                let saved = entry
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_secs());
                files.push((path, saved));
            }
        }
    };
    collect(dir);
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.path().is_dir() {
            collect(&entry.path());
        }
    }
    files.sort_by_key(|(_, saved)| std::cmp::Reverse(*saved));

    let mut hits = Vec::new();
    for (path, saved) in files {
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        // Cheap check first: most files hold none of the words.
        if !matches_terms(&text, &terms[..1]) {
            continue;
        }
        let Ok(scene) = serde_json::from_str::<SearchView>(&text) else {
            continue;
        };
        if scene.definition.id.is_empty() {
            continue;
        }
        let hit = |id: &str, body: &str| SearchHit {
            kind: "stage".into(),
            id: id.to_string(),
            owner_id: scene.definition.id.clone(),
            chat_id: String::new(),
            title: scene.definition.title.clone(),
            snippet: search_snippet(body, &terms),
            created_at: saved,
        };
        let turns = scene
            .chat_log
            .iter()
            .rev()
            .filter(|turn| matches_terms(&turn.content, &terms))
            .map(|turn| hit(&turn.id, &turn.content));
        let chronicle = scene
            .consequence_ledger
            .iter()
            .rev()
            .filter(|entry| matches_terms(&entry.text, &terms))
            .map(|entry| hit(&entry.id, &entry.text));
        for found in turns.chain(chronicle) {
            hits.push(found);
            if hits.len() == limit {
                return hits;
            }
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_scene(dir: &Path, name: &str, id: &str, turns: &[&str], chronicle: &[&str]) {
        let scene = serde_json::json!({
            "definition": { "id": id, "title": format!("Titel {id}") },
            "chat_log": turns.iter().enumerate()
                .map(|(i, t)| serde_json::json!({ "id": format!("t{i}"), "content": t }))
                .collect::<Vec<_>>(),
            "consequence_ledger": chronicle.iter().enumerate()
                .map(|(i, t)| serde_json::json!({ "id": format!("c{i}"), "text": t }))
                .collect::<Vec<_>>(),
        });
        fs::write(dir.join(name), scene.to_string()).unwrap();
    }

    /// Removes the folder when the test ends.
    struct Dir(std::path::PathBuf);
    impl Dir {
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn finds_turns_and_chronicle_in_user_folders() {
        let root =
            std::env::temp_dir().join(format!("otakusoul-scene-search-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let dir = Dir(root);
        let sub = dir.path().join("Abenteuer");
        fs::create_dir_all(&sub).unwrap();
        write_scene(
            dir.path(),
            "a.json",
            "a",
            &["Der Drache schläft.", "Nichts"],
            &[],
        );
        write_scene(
            &sub,
            "b.json",
            "b",
            &["Ruhe"],
            &["Die Gruppe hat den DRACHEN geweckt."],
        );

        let hits = search_scene_logs_in(dir.path(), "drache", 10);
        let mut found: Vec<(String, String)> = hits
            .iter()
            .map(|h| (h.owner_id.clone(), h.id.clone()))
            .collect();
        found.sort();
        assert_eq!(
            found,
            vec![("a".into(), "t0".into()), ("b".into(), "c0".into())]
        );
        assert!(hits.iter().all(|h| h.kind == "stage"));
        assert!(search_scene_logs_in(dir.path(), "drache ruhe", 10).is_empty());
        assert_eq!(search_scene_logs_in(dir.path(), "drache", 1).len(), 1);
    }
}
