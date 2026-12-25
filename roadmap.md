# 🗺️ OtakuSoul – Roadmap (offen)

> Stand: 19.12.2026 (Pet-Vergleich mit der Konkurrenz als Abschnitt P ergänzt; 0.8.0 vorbereitet; zuletzt komplett überarbeitet am 06.12.2026).
> Diese Datei ist die **einzige** Liste offener Punkte; `roadmap_abgeschlossen.md` (nur lokal, nicht im Repository)
> enthält alles Erledigte. Die offenen Punkte der lokalen `Roadmap_DesktopPet.md` stehen jetzt unter C8.
> Offene Punkte sind Vorschläge, keine zugesagten Features. Erledigtes wird abgehakt und beim nächsten Aufräumen
> nach `roadmap_abgeschlossen.md` verschoben.

## Lage in einem Satz

**0.8.0 ist vorbereitet** (15.12.2026, Schwerpunkt Desktop-Pet). Die Figur bleibt bei three.js; Formate sind VRM
(Schwerpunkt), GLB/glTF, MMD und Live2D. Bei pixiv gemeldet (A1, Antwort steht aus), offen: Nutzertests (T1). Weiterhin nicht unter
echten Bedingungen geprüft: Sync zwischen Geräten (A3, bewusst offen), C8 unter KDE und mehrere neue Pet-Funktionen.

## So ist priorisiert

Jeder Punkt hat drei Angaben:
- **Nutzen:** ★★★ viele Nutzer merken es sofort · ★★ spürbar für eine Gruppe · ★ Feinschliff oder Nische.
- **Aufwand:** S (Tage) · M (1–2 Wochen) · L (mehrere Wochen) · XL (eigenes Projekt).
- **Braucht:** was außer Code nötig ist (Hardware, Konto, Geld, andere Personen).

Reihenfolge innerhalb einer Stufe = vorgeschlagene Reihenfolge. Leitfrage: *Was macht die App für neue Nutzer
zugänglicher oder verlässlicher, und was stärkt den Kern (Pet, Gedächtnis, Proaktivität, Geschichten)?*

| # | Punkt | Nutzen | Aufwand | Braucht |
|---|---|---|---|---|
| **A** | **Absichern – nach dem 0.8-Release** | | | |
| A1 | VRoid Hub: App bei pixiv melden | ★★★ | S | veröffentlichtes 0.8.0 |
| A3 | Sync zwischen Geräten unter echten Bedingungen prüfen | ★★ | S | zwei Geräte, Nextcloud o. Ä. |
| **V** | **Verfeinern – Einsteigersicht und Verlässlichkeit** | | | |
| V6 | Große Dateien außerhalb des Pets zerlegen | ★ | M | – |
| **T** | **Wartet auf Tester – erst nach deren Rückmeldung** | | | |
| T1 | Nutzertests mit 2–3 Einsteigern (nach 0.8) | ★★★ | S | Testpersonen |
| T3 | Hauptnavigation bündeln (11 → ~7 Bereiche) | ★★ | M | Befunde aus T1 |
| **B** | **Als Nächstes – baut auf Vorhandenem auf** | | | |
| B4 | Teilen: erster echter Durchlauf über ein Issue | ★★ | S | dein GitHub-Konto, Repo-Einstellung |
| B7 | Benachrichtigungsklick unter macOS (Windows und Linux erledigt) | ★ | M | Mac |
| B8 | Charakter-VRMs: Modelle für die übrigen Hub-Figuren | ★★ | S | – |
| B17 | Minispiele: im echten Einsatz prüfen (gebaut, auch Hub-Spiele und Verstecken) | ★★ | S | Windows-Desktop, Muttersprachler |
| **P** | **Desktop-Pet – Lücken gegenüber der Konkurrenz** | | | |
| P3 | Profile und kurze Einrichtung statt rund 30 Schaltern | ★★★ | S–M | – |
| P4 | Tanzmenü, Wechsel der Tänze, mehr freie Tänze | ★★★ | M | frei lizenzierte Bewegungen |
| P5 | Wecker mit Uhrzeit, eigenem Text und mehreren Timern | ★★ | S | – |
| P6 | Weckwort und Sprechkürzel am Pet | ★★ | M | – |
| P7 | Freischaltungen über die Bindung | ★★ | M | P4 |
| P8 | Live2D- und Bildfiguren als Pet | ★★ | L | Entscheidung, ob „nur 3D“ bleibt |
| P9 | Speicherbedarf mit Pet senken | ★★ | M | Messung am Release-Build |
| P10 | Vertrieb über Steam oder Microsoft Store prüfen | ★★★ | M | Konto, Gebühren, Lizenzprüfung |
| **C** | **Später – größere Vorhaben** | | | |
| C8 | Desktop-Pet perfektionieren (Fenster-Interaktion bleibt Kern) | ★★★ | L | Zeit, Windows/KDE-Prüfplatz |
| C1 | Zugriff von unterwegs (Relay), danach Handy-App | ★★★ | XL | Relay-Dienst, Sicherheitskonzept |
| C7 | Mitguck-Modus: Rest (Webcam und Blick im Anruf unter Linux prüfen) | ★★ | L | Vision-Modell, Datenschutzkonzept |
| **D** | **Plattformen & Technik – nur mit Hardware oder bei Gelegenheit** | | | |
| D1 | Desktop-Pet unter macOS | ★★ | M | Mac |
| D2 | Apple Metal: richtiger GPU-Speicher | ★★ | S | Mac |
| D3 | Desktop-Pet unter Linux – Folgestufe | ★ | M | X11-, GNOME-, KDE-Systeme |
| **E** | **Geparkt – wartet auf andere oder nur bei Bedarf** | | | |
| E1 | `tauri-specta` (wartet auf stabile 2.0) | – | L | – |
| E2 | TADA 3B Deutsch (wartet auf CrispASR) | – | S | – |
| E3 | HIP/ROCm, SYCL | – | M | AMD-/Intel-GPU, Nachfrage |
| E5 | Lokale Embeddings fürs Gedächtnis | – | M | Messung, dass FTS5 nicht reicht |
| E6 | VRoid-Anmeldung über `otakusoul://`-Link | – | S | Berichte über belegten Port |
| E9 | Linux-Abhängigkeiten ohne Wartung: wartet auf zbus-6-Plugins, keyring bzw. Tauri 3 | ★★ | M | stabile Upstream-Versionen |
| E11 | Mehrere Pets gleichzeitig (früher C6; Nutzen nach dem Pet-Vergleich angehoben) | ★★ | L | C8 fertig |
| E12 | Signierte Installer (früher A5) – kein Zertifikat, solange die App unbekannt ist | ★★★ | S–M | Zertifikat bzw. Apple-Konto (Kosten) |
| E13 | Native Rust-Oberfläche – Pet mit eigenem Fenster machbar, Komplettumstieg weiter geparkt | ★★ | XL | Entscheidung, ob weniger CPU ein zweites Pet wert ist |
| **F** | **Eingefroren – bleibt, wird aber nicht ausgebaut** (siehe unten) | | | |
| **X** | **Verworfen bzw. entfernt** (siehe unten) | | | |

## Leitlinien für neue Oberflächen und neue Funktionen

1. **Klartext vor Fachbegriff.** Die Oberfläche sagt, *was* etwas bewirkt („Wie kreativ antwortet die Figur?“), der
   Fachbegriff steht höchstens klein daneben („Temperatur“). Ein Glossar erklärt den Rest.
2. **Einfach zuerst, Experte auf Wunsch.** Jede Seite zeigt zuerst das, was die meisten brauchen; technische Optionen
   liegen hinter „Erweitert“ bzw. im Expertenmodus – nichts geht verloren.
3. **Immer ein nächster Schritt.** Kein leerer Bildschirm ohne Handlungsangebot; jede Fehlermeldung nennt eine Lösung
   (mit Knopf, wenn möglich).
4. **Sinnvolle Vorgaben.** Was der Nutzer nicht einstellt, funktioniert trotzdem gut (Hardware-Erkennung, empfohlene
   Modelle, Vorlagen).
5. **Eine Sprache.** Oberfläche, mitgelieferte Inhalte und Antworten folgen der gewählten App-Sprache (de/en/ru/ja
   mitgeliefert, weitere als JSON-Datei in `<Daten>/locales/ui/` ohne neuen Build).
6. **Prüfbar.** Jeder Schritt endet mit einem E2E-Durchlauf aus Einsteigersicht und Screenshots in
   `e2e/screenshots/`, die vor dem Abhaken angesehen werden.
7. **„Gebaut“ ist nicht „erledigt“.** Was nur durch Unit-Tests, Typprüfung oder WSL geprüft ist, bekommt beim Abhaken den
   Vermerk *„nicht unter echten Bedingungen geprüft“* und einen offenen Prüfpunkt hier – erst der echte Durchlauf
   (echte Sitzung, echtes Konto, echte GPU) schließt ihn.
8. **Neues nur mit Bezug zum Kern.** Neue Funktionen müssen Pet, Gedächtnis, Proaktivität oder Geschichten stärken;
   weitere Exportformate, Stimm-Engines oder Anbindungen nur auf Nachfrage. Eine weitere Engine ersetzt besser eine
   alte, als dass sie dazukommt (Ausnahme seit 19.12.2026: audio.cpp für Higgs Audio).

---

## A. Absichern – nach dem 0.8-Release

> Für 0.8 entschieden am 15.12.2026: VRoid Hub ist mit echtem Konto geprüft, A2 (Rückkehr des Chat-Modells nach der
> Musik) per GPU-Test bestätigt, die Sprechblasen passen, G4/G5 sind erledigt. Sync bleibt bewusst ungeprüft.

- [ ] **A1 · VRoid Hub bei pixiv melden** – **Antrag am 15.12.2026 verschickt** (mit 0.8.1, Prüfung zur
  „Certified App“, <https://developer.vroid.com/en/api/recognize.html>); Eingang am 16.12.2026 bestätigt (interne Prüfung, laut pixiv „einige Monate“), die Prüfung
  kann länger dauern. Offen: Antwort abwarten, ggf. Rückfragen beantworten. Bis zur Freigabe liefert VRoid Hub nur
  eigene und zum Download freigegebene Modelle, mit Ratenlimit je App. Rahmen und Pflichten: siehe
  [Referenz: VRoid Hub](#referenz-vroid-hub).
- [ ] **A3 · Sync zwischen Geräten prüfen** (bewusst nicht vor 0.8, kein zweites Gerät): zwei Geräte gegen Nextcloud und
  einen geteilten Ordner, Hinweis beim Start, Wiederherstellen mit Sicherheitskopie – dabei prüfen, ob vor dem
  Wiederherstellen eine kurze Vorschau fehlt (was ersetzt wird: Chats, Nachrichten, Erinnerungen seit dem Stand).
  Protokoll-Test gegen eigene Nextcloud: `cargo test --lib real_webdav_server -- --ignored` (siehe
  `docs/ai/memory-sqlite.md`).

- [ ] **A5 · Higgs Audio v3 unter echten Bedingungen prüfen** (19.12.2026): geprüft sind Rust-Tests, der GPU-Test
  `higgs_voice` (CUDA und Vulkan) und `higgs_and_qwen_take_turns` (Engine-Wechsel, Klonstimme), die Lizenzfrage (`voice-higgs.mjs`) und „Vorlesen“ einer Begrüßung in der gebauten App.
  Offen: Download und Laufzeit über die Oberfläche, Sprachanruf und längerer Chat neben einem lokalen Chat-Modell,
  AMD, Linux (dort nur kompiliert, Rust-Tests grün) und macOS.
- [ ] **A6 · CrispASR gegen audio.cpp** (Wunsch vom 19.12.2026: beides anbieten oder das Bessere automatisch wählen).
  Erste Messung, RTX 5090, Qwen3-TTS 1.7B Q8, 12–16 Sätze: audio.cpp rechnet etwas schneller (Klon 0,17 statt 0,21 s,
  Stil 0,14 statt 0,20 s je Sekunde Ton) bei ähnlichem VRAM. Bei den eingebauten Stimmen kamen aber zweimal Lacher dazu
  und die Längen schwankten (2,2–6,9 s statt 2,5–3,2 s). Noch zu klein und mit verschiedenen Standardwerten gemessen.
  Offen: gleiche Sampling-Werte, mehr Sätze, VoxCPM2 und OmniVoice. Ein Wechsel lädt das Modell neu (2–3 GB).

## V. Verfeinern – Einsteigersicht und Verlässlichkeit

> Gefunden bei der Durchsicht am 06.12.2026. V1–V4 sind erledigt (06.12.2026, siehe `roadmap_abgeschlossen.md`),
> die README-Screenshots zeigen seit 07.12.2026 den neuen Stand.

- [ ] **V6 · Große Dateien außerhalb des Pets zerlegen.** C8 zerlegt nur die Pet-Dateien. Ebenso groß und häufig geändert:
  `characters/CharacterEditorModal.tsx` (~50 KB), `stage/StageView.tsx` (~48 KB), `avatar/VrmViewer.tsx` (~47 KB),
  `voice/CharacterVoiceModal.tsx` (~42 KB), `stage/SceneLobbyModal.tsx` (~40 KB); im Backend `local_image.rs`,
  `runtimes.rs`, `models_hub.rs`, `llama_manager.rs` (je ~50 KB). Nur bei Gelegenheit: jeweils dann, wenn ohnehin an der
  Datei gearbeitet wird, und nur entlang klarer Nähte (Reiter, Abschnitte, Download vs. Prozess).
  Stand 11.12.2026: `CharacterVoiceModal.tsx` (42 → ~34 KB) – Reiter Spracherkennung (`voice/SttTab.tsx`) und RVC
  (`voice/RvcTab.tsx`) ausgelagert, gemeinsame Feldklassen in `voice/voiceForm.ts`; der Reiter Sprachausgabe bleibt.
  Stand 22.12.2026: `CharacterEditorModal.tsx` (48 → 34 KB: Porträts, Begrüßungen, Lorebooks, Modell-Links),
  `SceneLobbyModal.tsx` (40 → 34 KB: Dialoge), `models_hub.rs` (50 → 28 KB: `download.rs`, `loras.rs`). Offen:
  `StageView.tsx`, `VrmViewer.tsx`, `local_image.rs`, `runtimes.rs`, `llama_manager.rs`.

## T. Wartet auf Tester – erst nach deren Rückmeldung

> Diese Punkte brauchen andere Menschen. Sie ruhen, bis die Tester Rückmeldung gegeben haben; Befunde dann als neue
> Punkte in A/V eintragen. Ohne signierte Installer (E12) gehört die Warnung beim ersten Start zur Aufgabe 1:
> vorher kurz erklären, sonst misst T1 nur die Warnung.

- [ ] **T1 · Nutzertests mit 2–3 Einsteigern** (nach dem 0.8-Release) anhand einer Aufgabenliste; Befunde hier als neue Punkte eintragen.
  Ohne Hilfe vorlesen, beobachten, wo gezögert wird, Zeit pro Aufgabe notieren:
  1. „Richte die App so ein, dass eine Figur dir antworten kann.“
  2. „Unterhalte dich mit einer Figur, die dir gefällt, und lass eine Antwort neu schreiben.“
  3. „Starte eine kurze Geschichte und spiele drei Züge – einmal mit einem Vorschlag.“
  4. „Erstelle eine eigene Geschichte mit einem Gefährten deiner Wahl.“
  5. „Lass die Figur ihre Antworten vorlesen.“
  6. „Finde heraus, was ‚Kontext‘ bedeutet.“
  7. „Hol dir eine neue Figur aus dem Hub.“
  8. „Lass Musik für deine Geschichte erzeugen.“
  9. „Hol dir die Figur als Desktop-Begleiter auf den Bildschirm.“ (neu – das Alleinstellungsmerkmal)
- [ ] **T3 · Hauptnavigation bündeln:** Heute 11 Einträge in drei Gruppen (Spielen: Start, Chat, Geschichten, Begleiter;
  Bibliothek: Charaktere, Avatare, Lorebooks, Hub, Musik, Bilder; System: Einstellungen). Vorschlag: Spielen (Start, Chat,
  Geschichten), Bibliothek (Figuren, Avatare, Lorebooks als Unterreiter, Hub), Studio (Bilder, Musik), Pet, Einstellungen.
  Erst T1 zeigen lassen, ob Einsteiger an der Navigation hängen bleiben – Unterreiter kosten einen Klick mehr und
  verstecken Funktionen, darum nicht auf Verdacht.

## B. Als Nächstes – baut auf Vorhandenem auf

- [ ] **B4 · Eigene Figuren, Geschichten und Lorebooks teilen – Rest:** Der Weg „Paket + vorbefülltes Issue“ steht
  (Prüfung, ZIP im Repo-Layout, Lizenzwahl, Altersmarke, Issue-Vorlagen in beiden Daten-Repos). Der Workflow
  `einreichung.yml` prüft in beiden Daten-Repos jedes Issue „Beitrag: …“ automatisch (`tools/check_submission.py`) und
  kommentiert das Ergebnis; das Label `aufnehmen` legt Branch und Pull Request an. Lorebooks beisteuern ist seit 15.11.2026
  da. Offen: der erste echte Durchlauf mit einem Issue (dabei sehen, ob GitHub Anhänge ohne Anmeldung ausliefert und ob die
  Vorlage per `template=` greift), die Einstellung „Allow GitHub Actions to create and approve pull requests“ (sonst nur
  Ein-Klick-Link). *Risiko:* Inhaltsprüfung und Moderation bleiben beim Betreiber.
- [ ] **B7 · Klick auf die Benachrichtigung öffnet den Chat – macOS:** Windows (`notify_chat`, Toast) und Linux/BSD
  (Plugin-Benachrichtigung mit `charId`/`chatId`, Klick über `on_action`/D-Bus) erledigt. Unter Linux noch einmal in einer
  echten Sitzung (GNOME, KDE, dunst) klicken. macOS: das Plugin meldet Klicks dort ebenfalls über `on_action` – mit einem
  Mac ausprobieren, sonst `UNUserNotificationCenter`-Delegate.
- [ ] **B8 · Charakter-VRMs – Rest:** Das Nachziehen für ältere Kopien der Starter-Karten und der Ladeknopf im Chat
  (`MissingVrmHint`) stehen seit 14.12.2026. Offen ist die VRM-Produktion für die übrigen Hub-Figuren
  (Liste und Batch-Workflow in `otakusoul-data/ROADMAP.md`).
- [ ] **B17 · Minispiele – Prüfung unter echten Bedingungen** (gebaut bis 17.12.2026, Einzelheiten in
  `roadmap_abgeschlossen.md`). Gebaut, aber nicht unter echten Bedingungen geprüft:
  - **Verstecken am Pet** unter Windows auf dem echten Desktop: Steht die Figur wirklich hinter dem Fenster
    (`pet_hide_behind`, Z-Reihenfolge), lugt das richtige Stück hervor, findet ein Klick sie, und ist sie danach wieder
    über allen Fenstern? Ohne passendes Fenster und unter Linux/macOS versteckt sie sich am Bildschirmrand.
  - **Wortspiele** in allen vier Sprachen spielen: Ländernamen aus `Intl` (Schreibweisen, Kurznamen), Japanisch nur in
    Kana mit ん-Regel, die Fragen von „Wer bin ich?“ auf Russisch und Japanisch von Muttersprachlern ansehen lassen.
  - **Eigene Spiele und Hub-Spiele** (Käsekästchen, Streichhölzer) in der fertigen App laden, spielen, beisteuern.
  - KI-Kommentare mit echtem Modell, Spielgefühl der Stärken, Gruppenspiele mit mehreren Figuren im echten Chat.
  - Grenzen der Skript-Schnittstelle (bewusst): nur zwei Spieler, keine verdeckte Information, keine Gruppen; Züge in
    zwei Schritten nur über Auswahlzüge (`buttons`).

## P. Desktop-Pet – Lücken gegenüber der Konkurrenz

> Vergleich vom 19.12.2026 mit acht anderen Desktop-Begleitern. Unser Stand ist im Code geprüft, die anderen nur über
> Store-Texte, READMEs und Rezensionen (nicht selbst ausprobiert). Vorn liegen wir bei Physik, Fenstern, Griffen, Eigenleben und Gedächtnis; es fehlt an
> dem, was andere sofort zeigen. Reihenfolge = Vorschlag. Verwandt: C7, C8, D1, E11, E12, E13.

- [ ] **Beim nächsten Release prüfen (P2):** Update aus dem Tray gestartet (`--hidden`), danach muss das Fenster erscheinen. Vorher
  nicht prüfbar, es braucht eine neuere veröffentlichte Version.
- [ ] **P3 · Profile und kurze Einrichtung.** Gebaut am 19.12.2026: „Ruhig“, „Lebendig“, „Gesprächig“ beim ersten Öffnen über den
  Knopf und dauerhaft im Pet-Tab, mit Angabe von KI-Anfragen und was an einen Cloud-Anbieter geht; Einzelschalter darunter
  eingeklappt (`services/petProfiles.ts`). *Nicht unter echten Bedingungen geprüft*: Offen ist, ob sich die Profile im Alltag
  richtig anfühlen, vor allem wie oft „Gesprächig“ spricht. Aufgabe 9 aus T1 prüft es mit.
- [ ] **P4 · Tanzen.** Gebaut am 20.12.2026: Menüpunkt „Tanzen“ mit Auswahl, Zufall und Aufhören, auch ohne Musik; während der
  Musik wechseln die Tänze (`utils/dances.ts`). *Nicht unter echten Bedingungen geprüft.* Im Hub liegt
  seitdem das Paket „Dance Moves“ mit acht Tänzen aus der CMU-Bewegungsdatenbank (`cmu_to_vrma.py` im Daten-Repo; frei nutzbar,
  nur kein Weiterverkauf der Daten). Pet und Gast tanzen denselben Tanz im Takt (`usePetDance.ts`).
  Quellen für Bewegungen (Recherche 19.12.2026: Lizenzen gelesen, nichts ausprobiert):
  - [x] **Weg 1 · Quaternius ausbauen (CC0):** erledigt 22.12.2026. Die kostenlosen Fassungen enthalten je 42 Clips, überwiegend
    Kampf, Farm und Schwimmen. Brauchbar waren drei: Daumen hoch, Kopfschütteln, verschränkte Arme (Hub-Paket „Quaternius
    Gestures“, an Shiori geprüft). Schere/Stein/Papier, Weinen und Jubeln fehlen dort.
  - [ ] **Weg 2 · Tänze selbst erzeugen mit [NVIDIA Kimodo](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2)** (Text zu Bewegung, bis
    10 s): viele erzeugen, die besten von Hand auswählen und nur die VRMA-Dateien über den Hub ausliefern. Nur die
    SOMA-Modelle (NVIDIA Open Model License: kommerziell erlaubt, keine Ansprüche an den Ergebnissen), nicht SMPL-X. Lokal über
    [`kimodo.cpp`](https://github.com/localai-org/kimodo.cpp) (CPU/Vulkan), rund 1,1 GB plus 4,4–8,1 GB Textencoder (eigene
    Llama-3-Bedingungen, vorher prüfen). Fehlt: Umrechnung vom SOMA-Skelett auf VRM, saubere Schleifen, Nacharbeit bei rutschenden
    Füßen. Erster Schritt: ein paar Tänze als Probe. Musik versteht das Modell nicht.
  - [ ] **Weg 3 · Später in der App:** Nutzer beschreiben eigene Bewegungen (Kimodo als optionaler Download), erst wenn Weg 2
    überzeugt. Getrennt davon [MotionBricks](https://huggingface.co/nvidia/MotionBricks) beobachten (Übergänge zwischen Posen in
    Echtzeit, ONNX-Modelle, NVIDIA Open Model Agreement); ob es mit unserer ONNX-Laufzeit ohne NVIDIA-Karte flüssig läuft,
    ist offen.
  - *Nicht nutzen:* HY-Motion 1.0 (Lizenz schließt die EU aus), Bandai-Namco-Datensatz (nur nicht kommerziell),
    VRoid-Bewegungspaket (keine Weitergabe als Datei). Shapeweld (30 VRMA, 6 Tänze) nur nach Rückfrage zu Weitergabe und Herkunft.
- [ ] **P5 · Wecker.** Gebaut (`petAlarms.ts`, `PetAlarmCard.tsx`): freie Dauer, Uhrzeit, täglich, eigener Text, mehrere
  gleichzeitig, Benachrichtigung bei geschlossenem Pet. Getrennt von den Vorhaben der Figur (`memory/intentions.rs`):
  Wecker klingeln, Vorhaben weiß die Figur. Offen: im Alltag ausprobieren; ob das Pet auch bei Vorhaben mit Uhrzeit läuten soll.
- [ ] **P6 · Weckwort und Sprechkürzel am Pet.** Das Gespräch startet nur über das Menü. Weckwort aus dem Sprachanruf
  (`utils/wakeWord.ts`) in `petConversation.ts` nutzen und ein zweites globales Kürzel zum Sprechen. Weckwort nur auf
  Wunsch, mit lokaler Spracherkennung und sichtbarer Mikrofonanzeige.
  **Gebaut** (`services/petWake.ts`, `PetKey::Talk`, Strg+Alt+Umschalt+M). Offen: Alltagstest mit echtem Mikrofon
  (erkennt Whisper den Namen zuverlässig, stört die Last beim Mithören?).
- [ ] **P7 · Freischaltungen über die Bindung.** Die Stufen (`petBond.ts`) ändern nur das Verhalten. Sichtbares dazu: Posen,
  Tänze, Zubehör, Szenen mit Dir, jeweils mit kleiner Ankündigung. Nichts geht verloren, kein Zeitdruck, keine
  Lootboxen und keine Bezahlfiguren.
  **Gebaut** (`petUnlocks.ts`): Verbeugung, Blüte im Haar, Tee zu zweit, großes Herz, eigener Tanz, je Stufe eins, mit
  Ankündigung, Menü „Nur für Dich“ und offener Übersicht. Offen: Alltagstest (kommen die Ankündigungen im richtigen Moment?).
- [ ] **P8 · Live2D- und Bildfiguren als Pet.** Heute bewusst nur VRM, glTF und MMD (`isPet3dModel`). Andere
  Programme können auch 2D. Zuerst entscheiden, ob das so bleibt (Live2D-Lizenz siehe F); sonst einfacher Umfang:
  Stehen, Ziehen, Blick, Blase, Lippensync, ohne Hängen und Sitzen.
  **Gebaut:** je Figur wählbar (3D bleibt Standard), im Pet-Tab und Menü; auch Gehen, Wippen, Stimmung, Klick-Durchlass.
  Offen: Alltagstest; Live2D-Lizenz („Expandable Application“, siehe F) vor einem Release klären.
  Bedingungen am 22.12.2026 gelesen, Einzelheiten nur lokal (`roadmap_abgeschlossen.md`, „Recherche“).
- [ ] **P9 · Speicherbedarf senken.** Am Release-Build gemessen (22.12.2026, Shiori Amane, privater Speicher der ganzen App,
  `e2e/pet-memory.mjs`; vorher ein Lauf, nachher zwei): 2D-Chat mit Pet 863 → 709–729 MB, 3D-Chat mit Pet 1721 → 1514–1525 MB,
  im Tray mit Pet 842 → 683–730 MB (2D) und 1401 → 945–953 MB (3D); ohne Pet weiter gut 400 MB. Wege: Texturen am Pet
  höchstens 1024 px, die 3D-Figur des Chats wird nach 30 s im Tray abgebaut, verworfene Modelle geben ihre Bilder sofort frei.
  Offen: MMD-Texturen am Pet, Messung unter Linux (Tests dort grün, Ersparnis ungeprüft), große Pet-Größen ansehen,
  Alltagstest (auch Gespräch mit dem Pet, während OtakuSoul länger im Tray liegt). Godot ist verworfen, der native Weg steht in E13.
- [ ] **P10 · Vertrieb über Steam oder Microsoft Store prüfen.** Dort wird nach Desktop-Pets gesucht. Klären: Gebühren, Regeln
  für KI-Inhalte und 18+, Lizenzen der mitgelieferten und nachgeladenen Teile, Updater im Store-Build. Ein Store-Build
  könnte auch die Warnung beim ersten Start mildern (E12).
  Regeln am 22.12.2026 gelesen, Einzelheiten nur lokal (`roadmap_abgeschlossen.md`, „Recherche“). **Entscheidung offen.**

Bewusst nicht: ungefragtes Dauer-Mitschauen (siehe C7), Lootboxen, Bezahlfiguren.

## C. Später – größere Vorhaben

> Alleinstellungsmerkmal: Das Desktop-Pet zusammen mit Gedächtnis und proaktiven Nachrichten –
> „Deine Figur lebt auf deinem PC.“ Punkte, die das stärken, haben bei gleicher Bewertung Vorrang.

- [ ] **C8 · Desktop-Pet perfektionieren** (dein Schwerpunkt): Die Interaktion mit Fenstern (Sitzen, Klettern, Springen
  auf Fensterkanten, Fenster anschubsen) ist Kern und bleibt; ebenso die Zusatzfunktionen.
  - **Zerlegen** abgeschlossen (dritter Schritt 08.12.2026: `usePetPointer`, `usePetFootDrag`, `usePetMenuContext`;
    `PetBehavior.tick` und `HangRig.apply` in benannte Teilschritte aufgeteilt): `DesktopPet.tsx` ~46 KB,
    `petBehavior.ts` ~48 KB, `avatar/petHang.ts` ~39 KB, keine überlange Methode mehr.
  - **Stand 06.12.2026:** Bewegung, Sitzen, Springen, Klettern poliert. KDE Wayland hat Ignorierliste, Fenster
    anschubsen und Leerlauf (Begrüßung/Pausenerinnerung) – gebaut und in WSL getestet, **in einer echten
    Plasma-Sitzung noch ungeprüft**. Umgebungsfarben bleiben Windows-only.
  08.12.2026: Spielmodus (Kürzel holt das Pet über Vollbild-Spiele, ruhig) und Spiel-Bemerkungen (Gruß, Pause nach 2 h,
  „wie lief’s?“) – auf dem Windows-Desktop geprüft.
  09.12.2026 von Hand unter Windows bestätigt: Spielmodus (auch nach Startmenü/Alt-Tab), Streicheln und Füttern im
  Sitzen, Blick nach oben, Blick auf den Bildschirm mit Freigabe je Sitzung, Ignorierliste, Ereignis-Sprüche,
  Sitzen an der Fensterecke (Details in `roadmap_abgeschlossen.md`).
  10.12.2026 von Hand unter Windows bestätigt: Desktop-Beleuchtung, Spähen am Rand, Tanz-Randbegrenzung,
  Timer/Pomodoro, Kleidung & Zubehör; neu Gespräch mit dem Pet (kurze gesprochene Antworten, per Mikrofon, schnell).
  - **Offen aus `Roadmap_DesktopPet.md`:** (Gast-Pet aus dem Gruppenchat und Gast-Gespräch als Chat erledigt 13.12.2026.) Das
    eigene Schnellgespräch mit dem Gast steht (11.12.2026, mit der Stimme der Gast-Figur, nicht gespeichert). Zubehör
    als Hub-Kategorie steht (10.12.2026, Halo, Katzenohren, Hexenhut, Brille), seit 11.12. auch im Chat-Avatar und an
    glTF/MMD-Figuren (Auswahl im Avatar-Manager); Feinsitz je Figur steht (18.12.2026: Höhe, vor/zurück, Größe je Teil und Modell im Avatar-Manager, wirkt in Chat,
    Vorschau und Pet); weitere Teile stehen (18.12.2026: Hasenohren, Krone, Hörner, Haarschleife, Blumenkranz,
    nur an einer VRM-Figur angesehen); offen: Feinsitz von Hand an einer MMD-Figur mit hohem Haar ausprobieren. (Wake-Word im Sprachanruf erledigt 07.12.2026.)
  - macOS und weitere Linux-Sitzungen über D1/D3.
- [ ] **C1 · Zugriff von unterwegs:** Web-Client außerhalb des WLANs über eine verschlüsselte Relay-Verbindung ohne
  Portfreigabe, mit Push-Benachrichtigungen; danach eine eigene Handy-App über Tauri 2 (Android/iOS) prüfen. *Nutzen:*
  größte Lücke gegenüber Character.AI, Kindroid und Replika; *aber:* braucht einen Relay-Dienst und ein Sicherheitskonzept.
- [ ] **C7 · Mitguck-Modus:** Optionaler Live-Blick bei Sprachanrufen oder fürs Pet: ein verkleinerter Schnappschuss
  des aktiven Fensters, eines gewählten Bereichs (Bereichswahl, Aufnahme über `xcap`/WGC) oder der Webcam für
  Vision-Modelle. Nur mit deutlicher Anzeige und Freigabe je Sitzung.
  Stand 09.12.2026: Das Pet sieht auf Wunsch den ganzen Bildschirm (Bild nur im Speicher, an sehende Modelle, mit
  lokalem Modell Freigabe je Sitzung oder per Option). Stand 13.12.2026: zuletzt benutztes Fenster, markierter Bereich
  und Anzeige während des Blicks stehen (Windows, Linux/X11). Stand 18.12.2026: Webcam gebaut („Schau mich an“
  im Pet-Ring: ein Foto auf Klick, Kamera sofort aus, Anzeige am Pet, das Foto selbst in der Freigabe, immer mit
  Rückfrage, nie gespeichert; E2E mit künstlicher Kamera) – am 18.12.2026 vom Nutzer unter Windows mit echter
  Kamera bestätigt; *unter Linux nicht geprüft* (WebKitGTK). Blick im Sprachanruf gebaut (18.12.2026:
  ein Fenster oder ein Webcam-Foto je Klick, nach Freigabe einmal mit dem nächsten Satz, nie gespeichert; E2E mit
  künstlichem Mikrofon, künstlicher Kamera und echtem Testfenster) – am 18.12.2026 vom Nutzer unter Windows mit
  echter Kamera bestätigt; *unter Linux nicht geprüft*. Offen: laufender Blick ohne Klick (bewusst nicht gebaut), Wayland/macOS.

## D. Plattformen & Technik – nur mit Hardware oder bei Gelegenheit

> Desktop-Pet unter Windows: eigenes Fenster mit Click-Through, Ziehen, Werfen, Kontextmenü; Figur, Stimmung, Gesten,
> Lippensync und satzweise Chat-Antworten aus dem Hauptfenster; Leerlauf-Verhalten, Sitzen auf dem Boden und auf
> Fensterkanten, Streicheln nach Körperzone; Schwerkraft, mehrere Monitore; Pause bei Vollbild und Sperre; Tray-Eintrag,
> Tastenkürzel, Schalter „Beim Start öffnen“. Details: `docs/ai/companion-pet-overlay.md`.

- [ ] **D1 · Desktop-Pet unter macOS:** Fenster-Scanner über `CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly |
  kCGWindowListExcludeDesktopElements)` (`kCGWindowBounds`, Ebene 0, eigene PID ausnehmen), Berechtigung
  „Bildschirmaufnahme“ für Fenstertitel prüfen und erklären; Maustastenstatus (`NSEvent.pressedMouseButtons`) für
  sofortiges Drag-Ende und Werfen; Vollbild/Sperre (`CGSessionCopyCurrentDictionary`).
- [ ] **D2 · Apple Metal:** `recommendedMaxWorkingSetSize` statt des gesamten Arbeitsspeichers als GPU-Speicher
  (falsche Modellempfehlungen auf Macs).
- [ ] **D3 · Desktop-Pet unter Linux – Folgestufe:** Grundstufe und KDE Wayland erledigt (30.10.2026). Fensterkanten
  und Anschubsen in X11-Sitzungen über `_NET_CLIENT_LIST_STACKING` bzw. `_NET_MOVERESIZE_WINDOW` gebaut (18.12.2026,
  Unit-Tests, Linux-Clippy) – *nicht in einer echten X11-Sitzung geprüft* (WSL hat keinen Fenstermanager; prüfen, dass
  das Pet-Fenster selbst nicht als Kante auftaucht). Verstecken bleibt unter X11 am Bildschirmrand. Offen: GNOME-Wayland (bleibt ohne Click-Through und Kanten);
  Musik/Takt über den PipeWire-Monitor; Stehen auf Fenstern und Werfen von Hand unter KDE prüfen.

## E. Geparkt – wartet auf andere oder nur bei Bedarf

- [ ] **E1 · `tauri-specta`:** Erzeugte Command-Wrapper, sobald es eine stabile 2.0 gibt (Stand 20.10.2026:
  2.0.0-rc.25, verlangt exakte specta-Pins; betrifft über 370 Befehle). Bis dahin prüft `commandCheck.test.ts`.
- [ ] **E2 · TADA 3B Deutsch:** Vorgabestimme in CrispASR v0.8.43 nur noch 8 % verständlich (v0.8.41: 92 %); der deutsche
  Klon spricht mit vorgesprochenem KI-Hinweis nur den Hinweis. Neuere CrispASR-Version abwarten; alternativ den Hinweis
  als eigenen Clip vorweg erzeugen (Entscheidung des Nutzers). Englisch ist unbetroffen.
- [ ] **E3 · Weitere Laufzeit-Backends** (HIP/ROCm, SYCL) neben CUDA, Vulkan, Metal und CPU – nur bei Nachfrage.
- [ ] **E5 · Lokale Embeddings fürs Gedächtnis** – nur falls FTS5 messbar nicht reicht: kleines GGUF-Embedding-Modell
  über llama-server (`--embedding`), Vektoren als BLOB in SQLite, Brute-Force-Kosinus, Fusion mit BM25 per RRF.
- [ ] **E6 · VRoid-Anmeldung über `otakusoul://vroidhub/callback`** (`tauri-plugin-deep-link`), falls der feste Port
  47823 bei Nutzern oft belegt ist.
- [ ] **E9 · Nicht mehr gepflegte Linux-Abhängigkeiten** (geparkt 15.11.2026): `proc-macro-error` und glib 0.18
  (RUSTSEC-2024-0429) kommen aus den GTK-3-Bindings von Tauri 2, `zbus_names`/`zvariant`/`zvariant_derive` aus zbus 5 über die
  Tauri-Plugins notification/opener/single-instance, keyring/secret-service und unsere eigene Abhängigkeit. Für keinen Elternteil
  gibt es eine stabile Version mit zbus 6 bzw. neuer GTK-Linie. Wiederaufnehmen, sobald eine davon stabil ist; dann zusammen
  mit dem Umbau auf zbus 6, das keine blockierende API mehr hat (Sperrbildschirm in `desktop_windows.rs`, KWin-Brücke
  `kwin_bridge.rs`). Details und Prüfliste: `docs/ungepflegte-abhaengigkeiten-2026-11-07.md`.
- [ ] **E11 · Mehrere Pets** (früher C6, herabgestuft 06.12.2026): Bei Gruppenchats mehrere Figuren gleichzeitig, die sich
  anschauen und nacheinander sprechen (eigene Fenster, gemeinsame Physik). Das dekorative Gast-Pet gibt es schon. Speicher
  je Pet-Webview ~57 MB JS-Heap mit VRM-Figur; erst wenn C8 abgeschlossen ist.
  19.12.2026: Nutzen auf ★★ angehoben. Mehrere andere Programme zeigen schon mehrere Figuren zugleich, eines wirbt
  genau mit deren Gruppenchat auf dem Desktop. Vorher P9 (Speicher) klären.

- [ ] **E12 · Signierte Installer** (früher A5; zurückgestellt 06.12.2026, Entscheidung des Nutzers: kein Zertifikat,
  solange die App noch unbekannt ist): Windows-Code-Signierung (gegen die SmartScreen-Warnung) und macOS-Notarisierung
  (statt Rechtsklick → Öffnen bzw. `xattr`) im Release-Workflow. *Kosten:* Zertifikat bzw. Apple Developer Account
  (~99 $/Jahr). Wiederaufnehmen, wenn die Nutzerzahl wächst; bis dahin erklären README und Installationsanleitung die
  Warnung.

- [ ] **E13 · Native Rust-Oberfläche statt Tauri/React** (geparkt 18.12.2026, Entscheidung des Nutzers: beobachten und erst
  weitermachen, wenn VRM in Rust weit genug ist). Der Prototyp der Chat-Seite (GPUI, eigener VRM-Renderer) und die Messwerte
  liegen auf dem Branch `spike/native-chat` (`spikes/native-chat/BEWERTUNG.md`).
  - *Beobachten, VRM:* [`vrm-runtime`](https://github.com/nanowater/vrm-runtime-rs) (ohne Engine, nur VRM 1.0, seit der
    Veröffentlichung im August ohne Commit), [`gpui-vrm`/WeebUI](https://github.com/Rukafuu/weebui) (direkt für GPUI, VRM 0/1, sehr
    jung), `pocket-vrm` in [PocketJS](https://github.com/pocket-nexus/pocketjs) (VRM 0.x),
    [`bevy_vrm1`](https://github.com/not-elm/bevy_vrm1) (am aktivsten, nur VRM 1.0, an Bevy gebunden) und
    [`bevy_vrm`](https://github.com/unavi-xyz/bevy_vrm) (VRM 0/1, noch ohne Ausdrücke).
  - *Beobachten, übrige Formate:* Live2D mit [Ayagami](https://github.com/AyagamiDev/ayagami) und
    [Mocari](https://github.com/Eatgrapes/Mocari), MMD mit `mmd-anim` (Animation und Physik, kein Renderer).
  - *Neu bewertet am 25.12.2026 mit der Rust-Figur aus Nudgeling* (eigenes Projekt, MIT; eigenes Fenster mit winit, wgpu und
    egui, ohne GPUI, Bevy oder Godot). Release-Builds unter Windows, privater Speicher, CPU in Prozent eines Kerns:

    | | RAM | CPU | NVIDIA-Speicher |
    |---|---|---|---|
    | Nudgeling-Figur, Shiori | 410–455 MB | 5–7 % | 0 MB |
    | Nudgeling-Figur, Shiori, sparsame Grafik | 375–385 MB | ca. 4 % | 0 MB |
    | Nudgeling-Figur, Miku | 420 MB | – | 0 MB |
    | GPUI-Prototyp, Chat mit Miku | 833–843 MB | 21–31 % | 529 MB |
    | OtakuSoul, 2D-Chat ohne Pet | 452 MB | 10 % | – |
    | OtakuSoul, 2D-Chat mit Pet (Shiori) | 700 MB | 62 % | – |

    - *RAM:* kein Gewinn. Das Webview-Pet kostet rund 250 MB zusätzlich, die native Figur rund 410 MB (davon 216 MB schon mit
      einer Platzhalterfigur, rund 50 MB für Texturen, die nach dem Hochladen im RAM bleiben).
    - *CPU:* deutlich weniger, aber nur die Reihenfolge ist belastbar: Der Rechner war nebenbei beschäftigt, die OtakuSoul-Werte
      sind Einzelmessungen (Messungen vom 14./15.12.: 14–32 Prozentpunkte für das Pet).
    - *Grenzen:* Der Prototyp enthält auch die Chat-Oberfläche und zeichnet auf der NVIDIA-Karte; in einem von drei Läufen
      belegte er ungeklärt 3,1 GB. Linux ist nicht gemessen.
  - *Kriterien, Stand 25.12.2026:*
    1. VRM 0.x und 1.0 mit MToon samt Outlines, Federknochen mit Kollision, Ausdrücken, Blickrichtung und VRMA:
       **weitgehend erfüllt**, durch eigenen Code statt einer fremden Bibliothek. Zehn Modelle im Standbild und Miku live
       angesehen; Federknochen, Mimik und VRMA nur im Code gesehen. Es fehlen die Blickvorgaben der VRM-Datei, Material- und
       Texturänderungen durch Ausdrücke, Ausdrucks-Vorrang (Overrides), Shading-Shift-Textur und UV-Animationen.
    2. Läuft ohne Bevy: **erfüllt**.
    3. GPUI zeichnet unter Windows stabil und nimmt eine fremde GPU-Textur ohne Umweg über den Arbeitsspeicher an: **offen**, aber
       nur noch für die Figur im Chatfenster nötig, nicht für ein Pet mit eigenem Fenster.
  - *Natives Pet neben Tauri:* machbar; lohnt sich nur für weniger CPU-Last. Dagegen steht ein zweites Pet in der Pflege
    (`components/companion/` hat rund 16.700 Zeilen); MMD, Live2D, FBX und VMD kann die Nudgeling-Figur nicht. RAM spart es
    voraussichtlich erst, wenn im Tray der ganze Webview endet; dafür müsste die Pet- und Chat-Logik nach Rust (nicht gemessen).
  - *Komplettumstieg:* weiter nicht. Billiger wird nur der VRM-Teil; Oberfläche, übrige Formate, OBS-Overlay, E2E-Tests und die
    Figur im Chatfenster bleiben. Erster Schritt wäre in jedem Fall das Pet, nicht die Chat-Seite.

## F. Eingefroren – bleibt, wird aber nicht ausgebaut

> Funktionen, die funktionieren und bleiben, aber bis auf Fehlerbehebungen keine Arbeit mehr bekommen (Leitlinie 8).
> Wird eine davon kaputt oder teuer in der Pflege, steht sie zur Streichung an.

- **Export:** HTML/EPUB-Replay (`replay_export.rs`) und Webtoon (`webtoon.rs`) – zwei Exportwege genügen.
- **LLM-Benchmark** (`llm_benchmark.rs`, Expertenmodus).
- **Lokale Stimmen:** Edge-TTS, Kokoro, die CrispASR-Modelle, OmniVoice, VoxCPM2 und Higgs Audio decken alles ab. Statt weiterer
  Engines je Sprache eine empfohlene Stimme festlegen und in der Ersteinrichtung vorschlagen.
- **Live2D** bleibt als Avatar-Art (Entscheidung 06.12.2026). Die Cubism Core wird seit 08.12.2026 nicht mehr
  mitgeliefert, sondern nach Zustimmung geladen (A9); offen bleibt nur, ob Live2D die App als „Expandable Application“
  einstuft (Anfrage bei Live2D, deine Entscheidung).

## X. Verworfen bzw. entfernt

- **Separates Spielleiter-Modell** (früher T2) – verworfen 08.12.2026: Die V5-Messung zeigt, dass auch RP-Fine-Tunes
  als Erzählmodell Routing und Faktenprüfung zuverlässig beantworten (Gemma 4 12B, Rocinante 12B, Cydonia 24B; Werte
  in `roadmap_abgeschlossen.md`). Ein zweites Modell kostete mehr VRAM, als es brächte.
- **Sprechende Porträts (THA3 + anime-seg)** – entfernt 06.12.2026: lief nicht so gut wie gedacht. Das lebendige
  Porträt (Atmen, Wippen beim Sprechen) bleibt. Alte Modelle und Mundformen unter `<Daten>` werden nicht mehr genutzt.
- **Discord (Rich Presence und Bot)** – entfernt 06.12.2026: Rich Presence wurde nie mit einer Aktivität gefüttert
  und lief nur unter Unix; der Gateway-Bot war eine Nische ohne Pflege. Ein gespeichertes Bot-Token bleibt im
  Schlüsselbund (`discord_bot_token`) und `discord_bot_config.json` unter `<Daten>` liegen.
- **Libra-TTS** (früher E10) – verworfen 06.12.2026: keine weitere Stimm-Engine (Leitlinie 8).
- **Hörbuch-Export** (früher E7) – verworfen 02.11.2026.
- Früher schon entfernt (B12, 06.12.2026): `execute_code`/`file_organizer` des Companions, Bio-Monitor, Gedanken und
  globale Ziele.

---

## Referenz: VRoid Hub

> Doku: <https://developer.vroid.com/en/api/quick-start.html>. App angelegt am 31.10.2026
> (<https://hub.vroid.com/oauth/applications>). Client-ID (öffentlich): `f-gDzdEkE8LVgYq9Qv7j_Z2d-6-_gekmc-pzU_eYaYI`.
> Secret als GitHub-Actions-Secret `VROID_CLIENT_SECRET`. Umsetzung: `modules/vroid_hub.rs`, `avatars/VroidHubPanel.tsx`,
> `docs/ai/avatars-and-inochi2d.md`.

**App-Einstellungen bei VRoid Hub** (bei Abweichungen hier nachziehen): Scope nur `default`; Plattformen
Windows/macOS/Linux; App-Altersfreigabe R-18 (wegen der optionalen 18+-Inhalte); VRM 0.0 und 1.0; Modell-Nutzung:
Änderung Nein, Weitergabe Nein, Avatar Ja, sexuelle Darstellung Nein, Gewalt Nein, Namensnennung Ja; für
Einzelpersonen, nicht kommerziell; nur Modelle „für alle Altersstufen“. Diese Angaben filtern serverseitig, welche
Modelle die API liefert. Für die App gilt dauerhaft: **VRoid-Modelle nie in sexuellen Inhalten und nie in Kampfszenen.**

**Pflichten aus den Entwicklerbedingungen** (<https://policies.pixiv.net/en.html#vroidhubdeveloper>, gelesen 01.11.2026):
- Nur der angemeldete Nutzer, dem VRoid Hub das Modell freigibt, darf es benutzen (Art. 4 Abs. 2 Nr. 1).
- Die App muss den hinterlegten App-Einstellungen entsprechen und die API nur für den angegebenen Zweck nutzen
  (Art. 4 Abs. 2 Nr. 2, Abs. 3). Ändert sich etwas, zuerst die Einstellungen bei VRoid anpassen.
- Modelldaten nicht außerhalb der App nutzen, keine Funktion zum Teilen mit Dritten; Bilder und Texte von VRoid Hub
  (Icons, Nutzernamen) nur in der App (Art. 6 Nr. 8, 9).
- Keine Nutzung für obszöne Inhalte (Art. 6 Nr. 10); Werk und Ansehen der Urheber wahren (Art. 4 Abs. 2 Nr. 3).
- Nichts bauen, was VRoid Hub nachbildet (Art. 6 Nr. 2): VRoid-Modelle nicht in den eigenen Hub oder die
  Avatar-Registry aufnehmen (betrifft auch B4).
- Fertige App bei pixiv melden (Art. 7, siehe A1); immer die aktuelle API-Version nutzen (Art. 9).
