# Spike: Chat-Seite nativ (GPUI + wgpu)

Prototyp, um zu bewerten, ob sich ein Umstieg von Tauri/React auf eine native Rust-Oberfläche lohnt.
Nachgebaut ist nur die Chat-Seite, inklusive VRM-Avatar ohne Webview. Die Bewertung steht in
[`BEWERTUNG.md`](BEWERTUNG.md).

## Starten

Der Spike schreibt in die Datenbank. Darum startet er nur mit `OTAKUSOUL_HOME`, das auf eine
**Kopie** des Datenordners zeigt (`.home/` ist gitignored):

```powershell
$env:OTAKUSOUL_HOME = "$PWD\.home"
cargo run --release -- "Hatsune Miku"
```

`.home` anlegen: `config/` komplett, aus `data/` nur `characters`, `avatars`, `personas`,
`avatar_names.json`, dazu `otakusoul.db` per SQLite-Backup. Antworten kommen vom llama-server auf
dem Port aus `settings.json`; läuft keiner, erscheint ein Hinweis statt einer Antwort.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/data.rs` | Chat, Figur und Avatar direkt über `otakusoul_lib` (kein IPC) |
| `src/llm.rs` | Streaming über `InferenceClient::stream_text` auf einem Tokio-Runtime |
| `src/ui.rs` | Die Seite in GPUI: Navigation, Avatar-Spalte mit Overlays, Trenner, Liste, Eingabe |
| `src/avatar/` | VRM-Lader (VRM 0 und 1), wgpu-Renderer mit vereinfachtem MToon, Pose und Ausdrücke |

Eigener Workspace und `rust-toolchain.toml` (Rust 1.100.1): GPUI braucht neuere Standardfunktionen
als die 1.99 der App, und so landet nichts davon im `Cargo.lock` oder in `npm run check` der App.
