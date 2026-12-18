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
| Speicher, Chat **mit** Avatar | nicht messbar (siehe unten) | 348–513 MB / 840–890 MB |
| CPU im Leerlauf ohne Avatar | – | 0,9 % eines Kerns |
| CPU im Leerlauf mit Avatar (30 fps) | – | 4 % (DX12) bis 15 % (Vulkan) eines Kerns |
| Start bis sichtbarer Inhalt | ca. 20 s (Kaltstart, Startseite) | **0,65 s** bis zum fertigen Chat |
| Avatar sichtbar | – | 1,5 s nach Start (VRM laden 0,8–1 s) |
| Ein Avatarbild rendern | – | ca. 2 ms auf der GPU, plus Rücklesen |
| Binärgröße | 94,7 MB | 45,6 MB (komplettes Backend inklusive) |
| Inkrementeller Build nach UI-Änderung | Vite-HMR, unter 1 s | 37 s (Debug) |

Einordnung:

- Die Tauri-App ließ sich im isolierten Profil nicht mit Avatar messen, weil Mikus Modell von VRoid
  Hub stammt und dort keine Anmeldung bestand. Der Vergleich *ohne* Avatar ist fair; den Mehrbedarf
  von three.js habe ich nicht gemessen.
- Mit Avatar ist der Private-Wert des Prototyps hoch (über 800 MB, stabil, kein Leck). Ursache sind
  zwei GPU-Kontexte in einem Prozess (GPUI zeichnet mit D3D11, der Avatar mit wgpu) plus
  Treiberkopien der bis zu 31 Texturen. Gegenmittel: Mipmaps und komprimierte Texturen (BC7),
  kleinere Texturen für die Chat-Spalte, und vor allem den Avatar direkt in GPUIs Renderer zeichnen
  statt über eine zweite GPU-API. Das bietet GPUI aber heute nicht an (siehe Nachteile).
- Die 20 Sekunden bei Tauri sind ein Kaltstart mit Hub-Abgleich im frischen Profil. Ein warmer
  Start ist schneller, bleibt aber im Sekundenbereich (WebView2 + React + Store).

## Vorteile

1. **Speicher und Start:** etwa ein Sechstel des Speichers ohne Avatar, ein Prozess statt sieben,
   Start in unter einer Sekunde. Am deutlichsten wäre das beim Desktop-Pet und beim Overlay, die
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
   Der Vsync-Takt blieb aus, vermutlich am Hybrid-Laptop mit zwei Monitoren. Mit dem offiziellen
   GPUI (gpui-pre) lief es sofort. Solche Plattformfehler müsstest Du im Zweifel selbst im Fork
   suchen.
3. **Keine Fremd-GPU-Fläche in GPUI.** 3D kommt nur über den Umweg Offscreen-Rendern → CPU-Rücklesen
   → Bild pro Frame in GPUIs Atlas. Das funktioniert (2 ms pro Bild), kostet aber RAM, CPU und
   einen zweiten GPU-Kontext. Für das Pet mit Transparenz und mehreren Figuren wird das teurer.
4. **Asynchronität hat Tücken:** Der flume-Waker aus dem Render-Thread weckte den GPUI-Executor
   nicht zuverlässig, und ein `spawn_in(window)` beim Erzeugen der Ansicht verlor sein Fenster. Beides
   ist gelöst (Takt per Timer, `spawn` an der Ansicht), aber es ist Wissen, das man erst sammeln muss.
5. **Iterationsgeschwindigkeit:** 37 s Rebuild nach jeder UI-Änderung statt sofortigem HMR, und
   ein Release-Build mit Backend dauert Minuten.
6. **Avatar-Funktionsumfang ist das eigentliche Großprojekt.** Der Prototyp-Avatar umfasst 1.100
   Zeilen und kann einen Bruchteil von dem, was `src/components/avatar/` (rund 9.000 Zeilen, dazu
   three-vrm, three-mmd, pixi-live2d) heute leistet: Federknochen, VRMA/FBX/VMD-Animationen mit
   Retargeting, Ragdoll, Sitzen, Essen, Zubehör, glTF, MMD, Live2D, Berührung, Lipsync. Für Live2D
   gibt es in Rust keinen brauchbaren Ersatz.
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
- **Oberfläche ohne 3D** (rund 84.000 Zeilen TS/TSX ohne `avatar/`): mit der rscode-Methode
  (React als Vorlage, Ansicht für Ansicht, Screenshot-Vergleich) grob **2–4 Monate** konzentrierte
  Arbeit. Das deckt sich mit der ersten Schätzung.
- **3D/Live2D nativ auf heutigem Stand:** eher **3–6 Monate** zusätzlich, und Live2D bliebe
  ungelöst. Das ist der teuerste und riskanteste Teil.

## Empfehlung

**Jetzt keine Vollportierung.** Der Prototyp zeigt, dass es technisch geht, und der Speicher- und
Startgewinn ist real und groß. Der Gewinn sitzt aber vor allem in Ansichten *ohne* Avatar. Sobald
der Avatar dazukommt, schrumpft der Vorteil beim RAM wegen des zweiten GPU-Kontexts deutlich, und
der Aufwand explodiert beim Funktionsumfang von 3D, Live2D und MMD.

Sinnvolle nächste Schritte, falls Du weitermachen willst:

1. **Kein Weitermachen an der Chat-Seite**, sondern den teuersten Punkt prüfen: ein natives
   Desktop-Pet (transparentes Fenster, Klick-Durchlass, Federknochen). Dort ist der Gewinn am
   größten (läuft dauerhaft), und dort zeigt sich, ob der 3D-Umweg trägt.
2. Beobachten, ob GPUI eine echte Fremd-GPU-Fläche bekommt (`surface`-Element gibt es bisher nur
   auf macOS) und wann gpui-fast unter Windows mit mehreren Monitoren stabil läuft.
3. Die Backend-Entkopplung lohnt sich unabhängig davon: Die Chat-Logik, die heute im Frontend steckt
   (`resolvePromptWithLore`, Teile von `chatSlice`), ins Rust-Backend zu ziehen, macht jede spätere
   native Oberfläche (und die Android-App) billiger.
