# Bewertung: Lohnt sich eine native Rust-Oberfläche für OtakuSoul?

Stand 18.12.2026, Branch `spike/native-chat`. Grundlage ist ein lauffähiger Prototyp der Chat-Seite
in GPUI (gpui-kit 1.0) mit eigenem VRM-Renderer (wgpu 31), verglichen mit der Tauri-App 0.8.1.
Beide Apps liefen mit derselben Profilkopie. Gemessen wurde unter Windows 11 auf einem Laptop mit
RTX 5090 und zwei Monitoren.

![Prototyp](docs/prototyp.jpg)

## Was der Prototyp kann

- **Chatverlauf aus der echten Datenbank**, direkt über `otakusoul_lib::modules::memory::MemoryDb`,
  ohne IPC. Neue Nachrichten werden in die Datenbank geschrieben.
- **Echtes Streaming** über `InferenceClient::stream_text` (Gemma 12B per llama-server). Die Liste
  folgt dem Ende, nach der Antwort wechselt der Avatar auf „Glücklich“.
- **Virtualisierte Nachrichtenliste** (`gpui::list`, unterschiedlich hohe Einträge), Eingabefeld aus
  gpui-component (Enter sendet), ziehbarer Trenner, Navigationsleiste, Kopf, Pillen, Lucide-Icons.
- **VRM-Avatar in reinem Rust:** eigener Lader für VRM 0 und VRM 1 (Knoten, Skins, Morph-Targets,
  Materialien, Humanoid, Ausdrücke) und wgpu-Renderer mit GPU-Skinning, vereinfachtem MToon, 4× MSAA
  und Alpha-Modi. Dazu Arme aus der T-Pose, Atmung, Kopfbewegung, Blinzeln, Gefühlsausdrücke mit
  Überblendung und Mundbewegung beim Streamen. Getestet mit Mikus VRM 0.
- **Native Overlays über dem 3D:** Gefühls-Pille, Charakterkarte und Knopfleiste liegen ohne
  Airspace-Problem über dem Avatar. Mit einer eingebetteten Webview ginge das nicht.

## Bewusst weggelassen

Markdown/Rollenspiel-Formatierung, Swipes, Anhänge, Gruppen-Chat, Stil- und Gäste-Panel,
Gedächtnis-Drawer, Bearbeiten/Löschen, Sprachausgabe/-eingabe, Telefonmodus, i18n (Texte fest auf
Deutsch), Gedächtnis/Lorebooks/Makros im Prompt (stark vereinfachter Systemprompt). Am Avatar fehlen
Federknochen (Haare, Rock), Outlines, Constraints, Animationsdateien (VRMA/FBX/VMD), Berührung,
Lipsync aus Audio, glTF/MMD/Live2D und Zubehör. Die polierte Optik des Prototyps steht also
**nicht** für den Aufwand der ganzen Seite.

## Messwerte

| | Tauri 0.8.1 | Nativ (Release) |
|---|---|---|
| Prozesse | 7 (1× App, 6× msedgewebview2) | 1 |
| Speicher, Chat **ohne** Avatar | 667 MB Working Set / 397 MB Private | **105 MB / 70 MB** |
| Speicher, Chat **mit** Avatar (dasselbe VRM) | 1.153 MB Working Set / 853 MB Private | **348–513 MB** / 840–890 MB |
| CPU im Leerlauf ohne Avatar | – | 0,9 % eines Kerns |
| CPU im Leerlauf mit Avatar | ca. 20 % eines Kerns (grob, alle WebView2-Prozesse) | 4 % (DX12) bis 15 % (Vulkan) eines Kerns, 30 fps |
| Start bis sichtbarer Inhalt | grob 15–25 s (nur beobachtet, nicht exakt gemessen) | **0,65 s** bis zum fertigen Chat (gemessen im Programm) |
| Avatar sichtbar | – | 1,5 s nach Start (VRM laden 0,8–1 s) |
| Ein Avatarbild rendern | – | ca. 2 ms auf der GPU, plus Rücklesen |
| Binärgröße | 94,7 MB | 45,6 MB (nur die genutzten Teile des Backends) |
| Neu bauen nach Änderung an `ui.rs` | Vite-HMR, unter 1 s | 30–35 s (Debug, mehrfach gemessen) |

Einordnung:

- Für die Messung mit Avatar habe ich in der Profilkopie Mikus lokales VRM als Standard gesetzt;
  beide Apps zeigten dasselbe Modell. Beim Private-Speicher liegen sie dann gleichauf, beim Working
  Set braucht die native Version weniger als die Hälfte.
- Der Prototyp startet kein `AppState` (llama-Verwaltung, Hub-Abgleich, Sprachmodelle, Tray). Ein
  Teil des Abstands würde mit voller Funktion schrumpfen; das Gros (sechs WebView2-Prozesse) nicht.
- Mit Avatar ist der Private-Wert des Prototyps hoch (über 800 MB, stabil, kein Leck). Ursache sind
  zwei GPU-Kontexte in einem Prozess (GPUI zeichnet mit D3D11, der Avatar mit wgpu) plus
  Treiberkopien der bis zu 31 Texturen. Gegenmittel: Mipmaps und komprimierte Texturen (BC7),
  kleinere Texturen für die Chat-Spalte, und vor allem den Avatar direkt in GPUIs Renderer zeichnen
  statt über eine zweite GPU-API. Das bietet GPUI aber heute nicht an (siehe Nachteile).
- Die Startzeit der Tauri-App habe ich nur mit Pausen beobachtet (Inhalt nach 15–25 s, darin
  Hub-Abgleich). Das ist kein exakter Wert; deutlich langsamer als der Prototyp ist sie aber.
- Nicht getestet: echte IME-Eingabe (Japanisch habe ich nur eingefügt), Scrollen in einem langen
  Chat (der Testchat hatte 22 Nachrichten), Linux und macOS.

## Vorteile

1. **Speicher und Start:** etwa ein Sechstel des Working Sets ohne Avatar, mit Avatar weniger als
   die Hälfte, ein Prozess statt sieben, Start in unter einer Sekunde. Am deutlichsten wäre das beim Desktop-Pet und beim Overlay, die
   lange im Hintergrund laufen.
2. **Das Backend ist direkt nutzbar.** `MemoryDb`, Charaktere und `stream_text` ließen sich ohne
   Anpassung als Bibliothek aufrufen. Weg fallen IPC, JSON-Serialisierung, ts-rs und die doppelten
   Typen.
3. **Overlays über 3D sind trivial.** Was im Hybrid ein Airspace-Problem wäre, ist hier
   gewöhnliches Layout.
4. **Eine Sprache, ein Typsystem.** Fehler wie fehlende Felder sind Compilerfehler statt
   Laufzeitfehler im Store.
5. **GPUI bringt mehr mit als gedacht:** AccessKit-Barrierefreiheit (gpui-kit), virtuelle Listen,
   Markdown, einen Test-Treiber für UI-Tests (`driver`-Feature) und sogar ein Hot-Reload-Feature
   (subsecond). Das habe ich nicht ausprobiert.

## Nachteile und Risiken (selbst erlebt)

1. **Ökosystem noch wackelig.** Offizielles GPUI 0.3, gpui-pre und gpui-fast bauen **nicht** mit
   Rust 1.99, sie brauchen 1.100 (`str::trim_prefix`, `mem::DropGuard`). Der Spike hat deshalb eine
   eigene `rust-toolchain.toml`. Die App müsste ihre Mindestversion anheben.
2. **gpui-fast (der Fork, den auch rscode nutzt) zeichnete hier nach dem ersten Bild nie wieder.**
   Die Render-Funktion lief genau einmal; die Ursache habe ich nicht gefunden (der Vsync-Takt liegt
   nahe, Hybrid-GPU und zwei Monitore sind nur eine Vermutung). Mit dem offiziellen
   GPUI (gpui-pre) lief es sofort. Solche Plattformfehler müsstest Du im Zweifel selbst im Fork
   suchen.
3. **Keine Fremd-GPU-Fläche in GPUI.** 3D kommt nur über den Umweg Offscreen-Rendern → CPU-Rücklesen
   → Bild pro Frame in GPUIs Atlas. Das funktioniert (2 ms pro Bild), kostet aber RAM, CPU und
   einen zweiten GPU-Kontext. Für das Pet mit Transparenz und mehreren Figuren wird das teurer.
4. **Unklare Asynchronität:** Solange gpui-fast nicht neu zeichnete, sah es auch so aus, als würde
   der flume-Waker aus dem Render-Thread den Executor nicht wecken. Mit gpui-pre habe ich das nicht
   erneut geprüft; der Prototyp holt die Bilder vorsorglich per Timer ab.
5. **Iterationsgeschwindigkeit:** 37 s Rebuild nach jeder UI-Änderung statt sofortigem HMR, und
   ein Release-Build mit Backend dauert Minuten.
6. **Avatar-Funktionsumfang ist das eigentliche Großprojekt.** Der Prototyp-Avatar umfasst 1.100
   Zeilen und kann einen Bruchteil von dem, was `src/components/avatar/` (rund 9.000 Zeilen, dazu
   three-vrm, three-mmd, pixi-live2d) heute leistet: Federknochen, VRMA/FBX/VMD-Animationen mit
   Retargeting, Ragdoll, Sitzen, Essen, Zubehör, glTF, MMD, Live2D, Berührung, Lipsync. Für Live2D
   gibt es mit Ayagami und Mocari junge Rust-Runtimes (nicht getestet, Nachtrag unten).
7. **Kein Web mehr für das OBS-Overlay.** Das Overlay (`/overlay`) bräuchte weiterhin eine
   Web-Variante. Es gäbe also dauerhaft zwei Darstellungen des Avatars.
8. **Tests:** Die WebDriver-E2E-Suite (tauri-driver), Screenshots und die README-Demo funktionieren
   nicht mehr und müssten auf den GPUI-Test-Treiber umziehen.

## Aufwand, hochgerechnet

- Der Spike ersetzt optisch etwa **2.700 Zeilen** React (`ChatView`, `MessageList`, `ChatComposer`,
  `ModernChatBar`, `AvatarResizeHandle`, `AvatarCanvas`) mit **rund 600 Zeilen** GPUI, allerdings
  ohne die Hälfte der Funktionen. Bei vollem Funktionsumfang rechne ich mit etwa 1:1 Zeilen
  TSX → Rust.
- Zeitaufwand für den Spike: rund zwei Stunden mit Agent. Etwa die Hälfte davon floss in
  Toolchain-, Fork- und Executor-Probleme, die beim zweiten Mal wegfallen.
- **Oberfläche ohne 3D** (rund 95.000 Zeilen TS/TSX ohne Tests, davon rund 11.000 in
  `components/avatar/` und `components/avatars/`, bleiben etwa 84.000): mit der rscode-Methode
  (React als Vorlage, Ansicht für Ansicht, Screenshot-Vergleich) grob **2–4 Monate** konzentrierte
  Arbeit. Das deckt sich mit der ersten Schätzung.
- **3D/Live2D nativ auf heutigem Stand:** eher **3–6 Monate** zusätzlich; Live2D
  hinge an jungen Bibliotheken. Das ist der teuerste und riskanteste Teil.

## Empfehlung

**Jetzt keine Vollportierung.** Der Prototyp zeigt, dass es technisch geht, und der Speicher- und
Startgewinn ist real und groß, auch mit Avatar beim Working Set. Beim Private-Speicher bringt der
Avatar beide Varianten aber auf dasselbe Niveau (zweiter GPU-Kontext), und der Aufwand explodiert
beim Funktionsumfang von 3D, Live2D und MMD.

Sinnvolle nächste Schritte, falls Du weitermachen willst:

1. **Kein Weitermachen an der Chat-Seite**, sondern den teuersten Punkt prüfen: ein natives
   Desktop-Pet (transparentes Fenster, Klick-Durchlass, Federknochen). Dort ist der Gewinn am
   größten (läuft dauerhaft), und dort zeigt sich, ob der 3D-Umweg trägt.
2. Beobachten, ob GPUI eine echte Fremd-GPU-Fläche bekommt (`surface`-Element gibt es bisher nur
   auf macOS) und wann gpui-fast unter Windows mit mehreren Monitoren stabil läuft.
3. Die Backend-Entkopplung lohnt sich unabhängig davon: Die Chat-Logik, die heute im Frontend steckt
   (`resolvePromptWithLore`, Teile von `chatSlice`), ins Rust-Backend zu ziehen, macht jede spätere
   native Oberfläche (und die Android-App) billiger.

## Nachtrag 18.12.2026: VRM-Bibliotheken in Rust

Entscheidung: beobachten statt weiterbauen (Roadmap E13 auf `main`, dort stehen Kandidaten und Kriterien). Die erste
Fassung behauptete, für Live2D gebe es in Rust keinen Ersatz; das war falsch. Ayagami und Mocari laden `.moc3` und
rendern mit wgpu. Keiner der Kandidaten wurde hier ausprobiert, die Angaben stammen aus den Projektseiten.
