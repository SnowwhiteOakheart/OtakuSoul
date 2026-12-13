# AI.md – Wegweiser für KI-Assistenten

OtakuSoul: Desktop-App für KI-Rollenspiel-Charaktere mit Gedächtnis, Geschichten (Stage, optional D&D 5e) und
Desktop-Pet (Tauri 2, Rust-Backend, React 19/TS/Vite/Tailwind 4/Zustand). Version 0.7.10.
Port des Python-Projekts *Soul of Waifu* (vollständig eigenständig und entkoppelt); **kein Python in der App**. Repo öffentlich: github.com/SnowwhiteOakheart/OtakuSoul.
Nutzer mit „Du“ ansprechen. Antworten, Commits und Doku auf Deutsch.
`CLAUDE.md` (Claude Code) und `AGENTS.md` (Codex, Cursor u. a.) verweisen hierher – verbindliche Kernregeln stehen in dieser Datei, ausführliche Subsystem-Details liegen modular in [`docs/ai/`](docs/ai/), damit Agenten nur das jeweils relevante Thema laden. Eine kompakte Schnellreferenz bietet [`ARCHITECTURE_INDEX.md`](ARCHITECTURE_INDEX.md).

## Regeln

- Tests nur bei Bedarf ausführen; der Assistent entscheidet anhand der Änderung über Umfang und Zeitpunkt.
  Erforderliche Checks vor dem Commit ausführen und den Commit an deren erfolgreichen Exit-Code koppeln.
  Die vollständige Suite (`npm run check` bzw. `npm run e2e`) nur bei sinnvoller Abdeckung breiter Änderungen
  oder konkretem Regressionsverdacht ausführen. UI-Verhalten gezielt per E2E prüfen und relevante Screenshots
  in `e2e/screenshots/` ansehen. Bereits bestandene Prüfungen nur bei relevanten Änderungen erneut starten.
- Thematische Commits direkt auf `main`, `feat(bereich): …` auf Deutsch, danach sofort `git push`. `.github/workflows/check.yml`
  prüft jeden Push unter Linux (`i18n:check`, `check:agent`; kein E2E) – nach dem Push auf ein rotes Ergebnis achten.
  Der Nutzer erlaubt Commit und Push für die beauftragte Projektarbeit dauerhaft; keine erneute Rückfrage nötig.
- Der Nutzer arbeitet parallel im Repo: fremde uncommittete Änderungen nie mitcommitten.
- `roadmap.md` (offene Punkte, einzige Liste) im selben Commit abhaken, Erledigtes nach `roadmap_abgeschlossen.md`
  verschieben (nur lokal, in `.gitignore`, nie committen); `README.md`/`README.de.md` und betroffene Doku in `AI.md` /
  `docs/ai/` / `ARCHITECTURE_INDEX.md` bei neuen oder entfernten Modulen/Features anpassen.
- **„Gebaut“ ist nicht „erledigt“:** Was nur durch Unit-Tests, Typprüfung oder WSL geprüft ist, beim Abhaken mit
  „nicht unter echten Bedingungen geprüft“ vermerken und einen offenen Prüfpunkt in `roadmap.md` lassen.
- Pfade nur über `paths::base_dirs()` (Re-Export aus `crates/otakusoul-paths`; ProjectDirs bzw. `$OTAKUSOUL_HOME/config|data`); OS-Code mit `#[cfg]`.
- Gemeinsame Crates ohne Tauri (`crates/`): `otakusoul-paths`, `otakusoul-stream` (SSE/`<think>`), `otakusoul-macros`,
  `otakusoul-prompt` (Golden-Prompts `tests/fixtures/rich-*.txt`, nie zur Anpassung neu erzeugen), `otakusoul-lore`,
  `otakusoul-rules5e` (5e-Regeln, auch für OtakuSoul-Android über UniFFI – Vertrag nicht brechen); die `modules/`-Dateien
  bleiben Adapter. `check:agent`/`check:rust`/`types:gen` decken sie ab.
- Modelle grundsätzlich von der Quelle laden (SHA-256). Ausnahme: Avatare/Puppen dürfen zu 1–2 je Art mitgeliefert
  werden, wenn Lizenz (Weitergabe erlaubt) und Größe es zulassen – mit `lizenzen.txt` im Asset-Ordner und Hinweis in
  den READMEs (Beispiele: `assets/vrm/`, `assets/inochi2d/Aka.inx`); alle weiteren gehören als Registry-Eintrag ins
  Daten-Repo (`otakusoul-data`). Gewichte von LLM-, TTS- und Bildmodellen nie mitliefern. Nicht-kommerzielle Stimmmodelle (TTS) gesperrt, bis freigeschaltet;
  Chat-Modelle (LLM) nur ohne Login an der Quelle, eingeschränkte oder fehlende Lizenzen nur gekennzeichnet (`license_kind`,
  automatische Empfehlung nur frei lizenziert); Bildmodelle und LoRAs nur gekennzeichnet (Bilder bleiben privat in der App,
  Entscheidung des Nutzers).
  Stimmklonen nur mit Einwilligung. Die Live2D Cubism Core ist proprietär und wird nicht mitgeliefert: Laden nach Zustimmung (`live2d_core.rs`, SHA-256 + CSP-Hash, siehe `docs/ai/avatars-and-inochi2d.md`).

## Befehle

| Zweck | Befehl |
|---|---|
| Entwickeln | `npm run tauri dev` (Linux: `npm run tauri:linux`) |
| **Alle Checks** | `npm run check` (`npm run check:agent [-- --fast\|--web\|--rust\|--json\|--keep-going]`) |
| **Schneller Pre-Check** | `npm run check:fast` |
| Doku-Links prüfen | `npm run docs:check` |
| Übersetzungen prüfen | `npm run i18n:check [-- datei.json]` |
| Feste Oberflächentexte ohne `t()` | `npm run ui:literals` (Ausnahmen in `tools/ui_literals_check.mjs`) |
| TS-Typen aus Rust (ts-rs → `src/types/generated/`, mit einchecken) | `npm run types:gen` (Drift-Check: `npm run types:check`) |
| E2E-Rauchtest (baut nach `target/e2e`, tauri-driver + Mock-LLM) | `npm run e2e` (`e2e:run` ohne Build, `npm run e2e:filter -- <muster>` gezielt) |
| Linux-Tests & `cargo audit` (Windows-Host via WSL2, siehe [app-ui-i18n.md](docs/ai/app-ui-i18n.md)) | `wsl -e bash -lc 'cd ~/Development/OtakuSoul && git pull --ff-only && xvfb-run -a npm run e2e:filter -- <muster>'` |
| Langchat-Messung (1000 Nachrichten) | `npm run e2e:perf` |
| README-Screenshots (nach `e2e:build`, nicht Teil von `e2e`) | `xvfb-run -a node e2e/readme-screenshots.mjs de\|en` → `docs/assets/screenshots/<lang>/` |
| Story-Musik ohne App | `python tools/story_music.py plan\|generate\|ship SZENE.json …` (siehe `docs/stage_music.md`) |
| GPU-Tests mit echten Modellen (lädt GBs, nur auf Wunsch; GPU muss frei sein) | `cargo test --test gpu_e2e -- --ignored --nocapture` in `src-tauri/` (`llm` = Chat-Modelle aus `assets/models` mit empfohlenem Kontext) |

## Karte

Backend `src-tauri/src/`: `lib.rs` (Plugins, Command-Registrierung), `state.rs` (`AppState`), `commands/<bereich>.rs`
(IPC: `app`, `avatar`, `characters`, `chat`, `companion`, `desktop_pet`, `ecosystem`, `hub`, `llm`, `lorebook`, `memory`,
`music`, `stage`, `studio`, `voice`), Logik in `modules/`:

| Bereich | Module |
|---|---|
| Chat-Pipeline | `inference.rs` (Streaming; SSE/`<think>` im Crate `otakusoul-stream`), `providers.rs` (OpenAI-Format/llama-server, Anthropic, OpenRouter …), `prompt_builder.rs` (Adapter für `otakusoul-prompt`), `context_window.rs`, `chat_summary.rs`, `group_chat.rs`, `structured_output.rs` (JSON-Schema für Steueraufrufe), `attachments.rs`, `translate.rs`, `chat_tools.rs`, `reply_ideas.rs` |
| Lokale Server | `runtimes.rs` (Download/Prüfung llama.cpp, PrismML, sd.cpp, CrispASR, ACE-Step; vorheriger Build für Rollback), `llama_manager.rs` (llama-server), `local_image.rs` (sd-server + VRAM-Planer, LoRAs in `image_loras.rs`), `tts_local/` (crispasr --server: Katalog, Downloads, Klonen), `model_files.rs` (HF-Downloads), `segmented_download.rs`, `gguf.rs`, `hardware.rs` (GPU-Probe), `onnx_runtime.rs` (gemeinsame ONNX-Umgebung für Kokoro und VAD) |
| Daten | `memory/` (SQLite `otakusoul.db`: Gedächtnis, Chats, Abruf/FTS5, Zweige, Atlas, Vorhaben, `pet_bond`; Migrationen in `schema.rs`, aktuell v12), `memory_pipeline/` (Router/Archivar/Tagebuch/Aufräumen), `journal.rs`, `settings.rs` (`settings.json`), `paths.rs`, `secrets.rs` (Schlüsselbund), `characters/` (V2-Karten PNG/JSON, Personas, Assistent), `lorebook.rs` (Adapter für `otakusoul-lore`), `profile_backup.rs`, `device_sync.rs` (Ordner/WebDAV) |
| Dateianhänge | `attachments.rs`; PDF-Extraktion über die dokumentierte Kompatibilitätskopie `vendor/pdf-extract` mit lopdf 0.47 ohne Font-Einbettung/ttf-parser. Bei passendem Upstream-Release wieder auf die Registry wechseln. |
| Stage | `stage/` (Spielleiter `director.rs`, `engine.rs`, `turn/`, Szenen, NPCs, Welt, Kampf/Erkundung als Adapter zum Crate `otakusoul-rules5e`, als `stage::rules5e` re-exportiert, SRD-Daten in `presets/srd5/`), `stage_music.rs`, `story_music.rs`, `replay_export.rs` (HTML/EPUB), `webtoon.rs` |
| Avatare | `avatar_library.rs`, `avatar_models.rs`, `avatar_motions.rs`, `motion_packs.rs`, `avatar_hub.rs`, `vroid_hub.rs` (OAuth/PKCE, verschlüsselte Modelle), `inochi2d.rs`, `live2d.rs`, `emotions.rs` |
| Stimme, Musik, Bild | `voice/` (Edge-TTS, TTS/STT, Filter), `kokoro.rs`, `vad.rs` (Silero), `music_gen.rs`/`songs.rs` (ACE-Step), `image_studio.rs`, `studio_files.rs`, `image_generator.rs` |
| Begleiter & Desktop | `companion.rs` (Hormone treiben das Pet), `companion_tools.rs` + `mcp_client.rs` (Websuche, MCP; kein Code-Ausführen), `desktop_windows.rs` (Fenster-Scan, Vollbild/Sperre), `kwin_bridge.rs` (KDE Wayland), `desktop_audio.rs`, `pet_remark.rs`, `pet_weather.rs` |
| Hub & Verbindungen | `hub/` (Registries, Chub, Pins), `hub_installed.rs`, `models_hub.rs`, `model_catalog.rs`, `contribution.rs` (Beitrag per Issue), `nsfw.rs`, `ui_locales.rs`, `content_lang.rs`, `updater.rs`, `web_server.rs` + `mobile.rs` (Handy-Web-Client) + `overlay.rs` (OBS), `logger.rs` |

Frontend `src/`: `services/api.ts` (Barrel über Domänenmodule `services/api/*.ts`, ein Wrapper je Command), `store/slices/*.ts` (Zustand, Zugriff per
`useStoreFields('a','b')`; `chatSlice.ts` komponiert `store/slices/chat/*.ts`), `store/helpers.ts` (`resolvePromptWithLore`, `llmTarget`), `components/<bereich>/`,
`presets/locales/ui/*.json` (Oberflächentexte, siehe [app-ui-i18n.md](docs/ai/app-ui-i18n.md)), `types/index.ts` (+ `generated/`, Abgleich in `types/wireCheck.ts`), `utils/errors.ts`.
Navigation: `components/navigation.ts` (11 Reiter in den Gruppen Spielen, Bibliothek, System), `components/nav/` (`NavRail`, `TopNav`).
Expertenmodus `AppSettings.expert_mode` (`expertMode`): blendet Server-Tuning, Sampler-Regler, „Als Vorlage speichern“,
Prompt-Reiter, Voice-ID/RegEx/RVC, GPU-Anzeige und Protokoll in der Kopfzeile, im Chat Lokal/Cloud-Umschalter, Werkzeuge,
Prompt-Protokoll und Token-Zahlen der Kontextanzeige ein; neue Fachoptionen dort einordnen (E2E: `launch({ expert_mode: true })`).
Figuren-Vorschau `characters/CharacterPreviewModal.tsx` (`isStarterCharacter` = Pfad unter `presets/characters`).
Startseite `components/HomeView.tsx` (Reiter `home`, `AppSettings.start_tab` = `home`/`chat`, E2E-Harness setzt `chat`).
Chat-UI: `ChatView.tsx` → `MessageList.tsx` (virtualisiert, `ChatMessageItem`) + `ChatComposer.tsx` + `ChatSidebar.tsx`.
Avatar im Chat: `avatar/AvatarCanvas.tsx` (Menü „Avatar-Darstellung“: Bild, 3D, Live2D oder Inochi2D; das Bild ist ein lebendiges Porträt `MorphingPortrait`).
Desktop-Pet: `companion/DesktopPet.tsx`, `petBehavior.ts`, `petPhysics.ts`, Teilmodule in `companion/pet/`, Hängen/Klettern in `avatar/petHang.ts`.
Stage: `stage/StageView.tsx` (Klang-Menü über `ui/VolumePopover`), 5e-Panels, Spielbrett, `StoryGallery.tsx`; ruhige
Geschichten (`stage/storyKind.ts`: Alltag, Komödie, Romanze ohne 5e) ohne Werte, Rasten und Taktik-Reiter, Rückfallvorschläge
nach Genre in `modules/stage/turn/fallback.rs`; Studios: `studio/` (Song- und Bild-Studio).
Ansichtsvorlieben pro Gerät über `hooks/usePersistentFlag.ts` (Kompakt = `data-density="compact"`, CSS in `App.css` über
`.chat-row`/`.chat-bubble`; HUD-Zustandswerte einklappbar). Zwei Oberflächenstile („Glas & Glow“, „Pop“) mit Farb-Themes;
heller Modus kehrt Slate um und dunkelt Statusfarben 100–300 ab (900/950 werden helle Flächen) – neue Farbtöne dort ergänzen.
Einstellungen: `components/settings/sections/*`, Reiterfolge in `SettingsView.tsx`: „Lokale Chat-KI“ zuerst und als
Standard (Server inkl. Laufzeiten/`mmproj`, darunter die Modell-Downloads `ModelHubSettings` als `#settings-model-hub`;
der Abschnitt `hub` ist nur noch ein Sprungziel), Provider, Sampler, Prompt, Bilder = `ImageSettings` mit lokalen
Bildmodellen/LoRAs, Stimme = `VoiceSettings` bettet `CharacterVoiceModal` mit `embedded` ein, zuletzt
Erscheinungsbild (`GeneralSettings`), dazu die Bereiche „Daten“ (Sicherung, Geräte-Sync) und
„Verbindungen“ (Web-Client/OBS); deren Bausteine liegen unter `components/integrations/tabs/`, einen Reiter
„Integrationen“ gibt es nicht mehr. Der frühere Bildgenerator ist der Reiter „Schnellbild & Verlauf“ im Bild-Studio
(`studio/ExternalImagePanel.tsx`); Standard-Avatare und -Bewegungen stehen am Ende des Avatar-Tabs (`avatars/AvatarDefaults.tsx`).

Begriffe der Oberfläche (de): Knöpfe, Titel und Navigation sagen „Charakter“ (Fließtext darf „Figur“), „Geschichte“ ist,
was man in Stage spielt, „Szene“ die technische Einheit (Akt, Datei, „Szenen verwalten“); en „character/story/scene“,
ru „персонаж/история/сцена“. Fachbegriffe nur im Expertenmodus oder mit Erklärung (Glossar).

## Themen-Module (`docs/ai/`)

Lies bei Aufgaben in einem Subsystem **nur** die zugehörige Moduldatei (siehe auch den detaillierten Navigator in [`ARCHITECTURE_INDEX.md`](ARCHITECTURE_INDEX.md)):

| Modul | Inhalt |
|---|---|
| [`docs/ai/app-ui-i18n.md`](docs/ai/app-ui-i18n.md) | Store-Fehler, WCAG-Kontrast/Barrierefreiheit, Hilfe, 3-Ebenen-i18n, Spieltexte, App-Lifecycle, IPC, E2E-Harness |
| [`docs/ai/chat-pipeline.md`](docs/ai/chat-pipeline.md) | Senden/Streaming, Gruppen-Chats, JSONL, Lorebooks, OpenRouter-OAuth, Regex/Quick-Replies/ST-Presets, Makros, Kontextfenster, Abbrüche, Proaktivität/Träume |
| [`docs/ai/hardware-models-audio.md`](docs/ai/hardware-models-audio.md) | GPU/VRAM, KV-Cache, llama.cpp/sd.cpp/ACE-Step, LoRAs, Vision/`mmproj`, Onboarding, ONNX/Kokoro, lokale TTS, Edge-TTS, Stimmklonen, Barge-In, Silero VAD |
| [`docs/ai/stage-and-5e.md`](docs/ai/stage-and-5e.md) | Stage-Rollenspiel, Musik, GM-Director, NPCs, Story-Galerie/Wizard, D&D-5e-Crate (`otakusoul-rules5e`), Spielbrett, Magie, Erkundung, HTML/EPUB-Replay, Webtoon |
| [`docs/ai/avatars-and-inochi2d.md`](docs/ai/avatars-and-inochi2d.md) | 3D-Avatare (VRM, glTF, MMD), Eigenanimationen, Avatar-Manager, VRoid Hub, 2D-Porträts (`MorphingPortrait`), Inochi2D-WebGL2-Laufzeit, Live2D, Avatar-Berührung |
| [`docs/ai/memory-sqlite.md`](docs/ai/memory-sqlite.md) | Kognitives Gedächtnis, SQLite-Transaktionen & Migrationen (v4–v12), FTS5-Recall, Supersede, Vorhaben, Aufräumen, Atlas, Tagebuch, Zweige, Sync, tolerantes Router-JSON, strukturierte Ausgabe |
| [`docs/ai/hub-nsfw-import.md`](docs/ai/hub-nsfw-import.md) | Hub-Synchronisation (`pin_latest_commits`), 18+/NSFW-Filter, `[emotion: NAME]` & Cues, Hub-Updates, Sammlungen, Charakter-Importe, Beitrag zum Hub (B4) |
| [`docs/ai/companion-pet-overlay.md`](docs/ai/companion-pet-overlay.md) | Companion-Tools & HITL-Freigabe, Befehlspalette, Desktop-Pet (Physik, Sitz-/Gehposen, Fenster-Scan, XWayland/KWin), OBS-Streaming-Overlay |

## Stand

Stand 11.12.2026, Version 0.7.10. Erledigtes steht in `roadmap_abgeschlossen.md` (nur lokal, nicht im Repository), alles
Offene in `roadmap.md` (einzige Liste; die frühere `Roadmap_DesktopPet.md` ist dort unter C8 aufgegangen).
**Aktueller Schwerpunkt:** 0.8 als Absicherungs-Release – Ausgeliefertes unter echten Bedingungen prüfen (Roadmap A),
Einsteiger-Stolpersteine beseitigen (V1–V4), danach Nutzertests (T1); daneben Feinschliff am Desktop-Pet (C8).
Zuletzt entfernt (06.12.2026): sprechende Porträts (THA3/anime-seg) und Discord (Rich Presence und Bot); Live2D bleibt.

Mitgelieferte Figuren: `presets/characters/` (Shiori Amane, Sota Minase, Lirwen, Faelion) und `presets/crypt-of-shadows/`;
weitere Figuren/Pakete (NGNL, Sakura Succubus 3 mit Ayu und Cosmos, Re:Zero mit Emilia, Einzelkarten) liegen in
`SnowwhiteOakheart/otakusoul-data` (Hub-Registries in `modules/hub/`), 18+-Inhalte in `otakusoul-data-nsfw`. Karten
pflegen Übersetzungen in `otakusoul_i18n` und verwenden `custom_*`-Schlüssel (`sow_*` wird nur noch gelesen).
Daten: `<Daten>` = `~/.local/share/otakusoul` (Linux) bzw. das ProjectDirs-Datenverzeichnis mit `runtimes/`,
`image-models/`, `tts-models/`, `voices/`, `attachments/`, `music/`, `otakusoul.db`; Entwickler-Modelle in
`assets/models/` (gitignored).
