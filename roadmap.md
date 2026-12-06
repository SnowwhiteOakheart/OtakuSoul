# 🗺️ OtakuSoul – Roadmap (offen)

> Stand: 06.12.2026 (nach 0.7.9, komplett überarbeitet nach einer Durchsicht von Code, Oberfläche und Screenshots).
> Diese Datei ist die **einzige** Liste offener Punkte; `roadmap_abgeschlossen.md` (nur lokal, nicht im Repository)
> enthält alles Erledigte. Die offenen Punkte der lokalen `Roadmap_DesktopPet.md` stehen jetzt unter C8.
> Offene Punkte sind Vorschläge, keine zugesagten Features. Erledigtes wird abgehakt und beim nächsten Aufräumen
> nach `roadmap_abgeschlossen.md` verschoben.

## Lage in einem Satz

Die App ist breiter als geprüft: Vieles ist gebaut und durch Unit- und E2E-Tests gedeckt, aber noch nie unter echten
Bedingungen gelaufen (A2 Rest, A3, C8 unter KDE, mehrere Pet-Funktionen), und die Nutzertests (T1) fehlen. Darum gilt bis
**0.8 („Absicherungs-Release“)**: zuerst A und V, keine neuen Funktionen außerhalb von C8.

## So ist priorisiert

Jeder Punkt hat drei Angaben:
- **Nutzen:** ★★★ viele Nutzer merken es sofort · ★★ spürbar für eine Gruppe · ★ Feinschliff oder Nische.
- **Aufwand:** S (Tage) · M (1–2 Wochen) · L (mehrere Wochen) · XL (eigenes Projekt).
- **Braucht:** was außer Code nötig ist (Hardware, Konto, Geld, andere Personen).

Reihenfolge innerhalb einer Stufe = vorgeschlagene Reihenfolge. Leitfrage: *Was macht die App für neue Nutzer
zugänglicher oder verlässlicher, und was stärkt den Kern (Pet, Gedächtnis, Proaktivität, Geschichten)?*

| # | Punkt | Nutzen | Aufwand | Braucht |
|---|---|---|---|---|
| **A** | **Absichern – Ausgeliefertes unter echten Bedingungen prüfen (0.8)** | | | |
| A1 | VRoid Hub mit echtem Konto testen, dann bei pixiv melden | ★★★ | S | Release-Build, VRoid-Konto |
| A2 | Musik: Rest des Prüfstands (Klang, Überblenden, frische Installation) | ★★ | S | GPU, Zeit zum Anhören |
| A3 | Sync zwischen Geräten und Sprechblasen im Alltag prüfen | ★★ | S | zwei Geräte, Nextcloud o. Ä. |
| A5 | Signierte Installer (Windows, macOS) | ★★★ | S–M | Zertifikat bzw. Apple-Konto (Kosten) |
| A7 | Feedback-Knopf: vorbefülltes GitHub-Issue mit Version, System, GPU, Protokollauszug | ★★ | S | – |
| A8 | Kleiner Prüf-Workflow bei jedem Push (`check:fast` + Vitest, Linux) | ★★ | S | Entscheidung „doch CI“ |
| A9 | Live2D: Lizenzbedingungen der mitgelieferten Cubism Core prüfen | ★★ | S | Lesen der Live2D-Lizenz |
| **V** | **Verfeinern – Einsteigersicht und Verlässlichkeit** | | | |
| V1 | Stage: Rückfall-Vorschläge passend zum Genre statt Dungeon-Text | ★★ | S | – |
| V2 | Stage: Werte, Rasten und Taktik-Reiter nur in Geschichten, die sie brauchen; Kopfleiste entschlacken | ★★ | S–M | – |
| V3 | Chat: Avatar-Art-Umschalter (3D/Live2D/Inochi2D/Bild) aus der Kopfzeile nehmen | ★★ | S | – |
| V4 | Einstellungen: KI-Reiter zuerst, „Lokale Chat-KI“ und „Chat-Modelle herunterladen“ zusammenlegen | ★★ | S | – |
| V5 | Strukturierte Ausgabe: Rest (Routing, Faktenprüfung, Messung) | ★★ | S–M | GPU für die Messung |
| V6 | Große Dateien außerhalb des Pets zerlegen | ★ | M | – |
| **T** | **Wartet auf Tester – erst nach deren Rückmeldung** | | | |
| T1 | Nutzertests mit 2–3 Einsteigern | ★★★ | S | Testpersonen |
| T2 | Stage: separates Spielleiter-Modell – erst nach V5-Messung entscheiden | – | M–L | Messung, Nutzerfeedback |
| T3 | Hauptnavigation bündeln (11 → ~7 Bereiche) | ★★ | M | Befunde aus T1 |
| **B** | **Als Nächstes – baut auf Vorhandenem auf** | | | |
| B4 | Teilen: erster echter Durchlauf über ein Issue | ★★ | S | dein GitHub-Konto, Repo-Einstellung |
| B7 | Benachrichtigungsklick unter macOS (Windows und Linux erledigt) | ★ | M | Mac |
| C11 | Kontext-Einblick: Token-Aufteilung des Prompts (vorgezogen, hilft bei T1-Aufgabe 6) | ★★ | S–M | – |
| **C** | **Später – größere Vorhaben** | | | |
| C8 | Desktop-Pet perfektionieren (Fenster-Interaktion bleibt Kern) | ★★★ | L | Zeit, Windows/KDE-Prüfplatz |
| C9 | Übergreifende Suche (Chats, Tagebuch, Erinnerungen, Chronik) | ★★ | M | – |
| C1 | Zugriff von unterwegs (Relay), danach Handy-App | ★★★ | XL | Relay-Dienst, Sicherheitskonzept |
| C7 | Mitguck-Modus (Bildschirm/Webcam, Bereichswahl) | ★★ | L | Vision-Modell, Datenschutzkonzept |
| C10 | Privates Komplettpaket teilen (Figur + Avatar + Stimme + Lorebook) | ★★ | M | B4 |
| **D** | **Plattformen & Technik – nur mit Hardware oder bei Gelegenheit** | | | |
| D1 | Desktop-Pet unter macOS | ★★ | M | Mac |
| D2 | Apple Metal: richtiger GPU-Speicher | ★★ | S | Mac |
| D3 | Desktop-Pet unter Linux – Folgestufe | ★ | M | X11-, GNOME-, KDE-Systeme |
| **E** | **Geparkt – wartet auf andere oder nur bei Bedarf** | | | |
| E1 | `tauri-specta` (wartet auf stabile 2.0) | – | L | – |
| E2 | TADA 3B Deutsch (wartet auf CrispASR) | – | S | – |
| E3 | HIP/ROCm, SYCL | – | M | AMD-/Intel-GPU, Nachfrage |
| E4 | Fehlende Inochi2D-Funktionen | – | M | Modell, das sie nutzt |
| E5 | Lokale Embeddings fürs Gedächtnis | – | M | Messung, dass FTS5 nicht reicht |
| E6 | VRoid-Anmeldung über `otakusoul://`-Link | – | S | Berichte über belegten Port |
| E9 | Linux-Abhängigkeiten ohne Wartung: wartet auf zbus-6-Plugins, keyring bzw. Tauri 3 | ★★ | M | stabile Upstream-Versionen |
| E11 | Mehrere Pets gleichzeitig (früher C6, herabgestuft) | ★ | L | C8 fertig |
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
   alte, als dass sie dazukommt.

---

## A. Absichern – Ausgeliefertes unter echten Bedingungen prüfen (0.8)

> Diese Funktionen sind seit 0.7.2–0.7.9 enthalten, aber noch nicht unter echten Bedingungen geprüft. Ein Fehler hier
> trifft sofort Nutzer, deshalb zuerst. Mit A, V1–V4 und T1 ist 0.8 fertig. (A4 ist jetzt T1, A6 war „Kleine Altlasten“ und ist erledigt.)

- [ ] **A1 · VRoid Hub mit echtem Konto testen, dann bei pixiv melden.** Nur mit Secret möglich
  (`VROID_CLIENT_SECRET=… npm run tauri:linux` oder Release-Build): Anmeldung, Liste, Hinzufügen, Laden im Chat und im
  Desktop-Pet, Token-Erneuerung, Abmelden. Danach bei pixiv melden (Prüfung zur „Certified App“,
  <https://developer.vroid.com/en/api/recognize.html>); bis dahin liefert VRoid Hub nur eigene und zum Download
  freigegebene Modelle, mit Ratenlimit je App. Rahmen und Pflichten: siehe [Referenz: VRoid Hub](#referenz-vroid-hub).
- [ ] **A2 · Musik – Rest des Prüfstands.** Erzeugung, Laden, Abbrechen und Ausliefern sind geprüft (03.11.2026:
  33 Titel als MP3 in `otakusoul-data/music/<set>/`, `tracks` in den acht Szenen, `tools/story_music.py` für weitere
  Geschichten; Details in `roadmap_abgeschlossen.md`). **Noch offen:** Klang anhören (Standard-Titel zum Vergleich:
  `<Daten>/music/standard_backup/frozen_bells_standard`; Elfengesang bei `mystery`), Überblenden in der Stage, Rückkehr
  des Chat-Modells bei Plan `Sequential` (nur mit weniger freiem VRAM), Nachladen der Titel in einer frischen Installation
  (Hub-Download, SHA-256) einmal sehen.
- [ ] **A3 · Sync zwischen Geräten und Sprechblasen im Alltag prüfen.** Sync: zwei Geräte gegen Nextcloud und einen
  geteilten Ordner, Hinweis beim Start, Wiederherstellen mit Sicherheitskopie – dabei prüfen, ob vor dem Wiederherstellen
  eine kurze Vorschau fehlt (was ersetzt wird: Chats, Nachrichten, Erinnerungen seit dem Stand; die Sicherheitskopie gibt
  es schon). Protokoll-Test gegen eigene Nextcloud: `cargo test --lib real_webdav_server -- --ignored` (siehe
  `docs/ai/memory-sqlite.md`). Sprechblasen: passt die Satzaufteilung nach Textlänge zur echten Stimme, auch bei
  Erzählerstimme für Aktionen?
- [ ] **A5 · Signierte Installer:** Windows-Code-Signierung (gegen die SmartScreen-Warnung) und macOS-Notarisierung (statt
  Rechtsklick → Öffnen bzw. `xattr`) im Release-Workflow. *Nutzen:* Die Warnungen sind die größte Hürde beim ersten Start –
  und verfälschen sonst auch T1. *Kosten:* Zertifikat bzw. Apple Developer Account (~99 $/Jahr) – Entscheidung des Nutzers.
- [ ] **A7 · Feedback-Knopf** (neu 06.12.2026): Im Hilfe- bzw. Über-Dialog „Problem melden / Feedback geben“ öffnet ein
  vorbefülltes GitHub-Issue (Version, Betriebssystem, GPU, gewählter Anbieter, optional die letzten Protokollzeilen – vorher
  angezeigt, Pfade und Schlüssel geschwärzt). Baut auf dem vorbefüllten Issue aus B4 auf. *Nutzen:* Befunde kommen ohne
  organisierte Testtermine; entlastet T1.
- [ ] **A8 · Kleiner Prüf-Workflow** (neu 06.12.2026): Bisher gibt es nur `release.yml`, `release-notes.yml` und
  `acestep.yml`; über 900 Commits gingen ohne automatische Prüfung direkt auf `main`. Ein Workflow bei jedem Push (Linux,
  `npm run check:fast` + Vitest, optional `cargo test` mit Cache) kostet bei einem öffentlichen Repo nichts. *Entscheidung
  des Nutzers:* `AI.md` sagt bisher „Kein GitHub-CI“ – bleibt es dabei, Punkt streichen.
- [ ] **A9 · Live2D-Lizenz prüfen** (neu 06.12.2026, Live2D bleibt – Entscheidung 06.12.2026): Die Cubism Core liegt als
  `public/live2d/live2dcubismcore.min.js` im öffentlichen Repo und in jedem Installer. Ihr Dateikopf verweist auf die
  *Live2D Proprietary Software License Agreement*. Nachlesen, welche Bedingungen für Weitergabe in einer kostenlosen
  Open-Source-App gelten (Hinweis- oder Anzeigepflichten, Umsatzgrenzen), und `LICENSE`/README/Über-Dialog entsprechend
  ergänzen. Falls die Weitergabe nicht erlaubt ist: Cubism Core beim ersten Live2D-Import von der Quelle laden (SHA-256).

## V. Verfeinern – Einsteigersicht und Verlässlichkeit

> Gefunden bei der Durchsicht am 06.12.2026. Alles klein und ohne Hardware machbar; V1–V4 gehören in 0.8.

- [ ] **V1 · Stage-Rückfallvorschläge passend zum Genre.** Liefert das Modell keine Vorschläge, setzt
  `stage/turn/mod.rs` (um Zeile 174) immer „Vorsichtig weiter vorrücken“, „Umgebung absichern und untersuchen
  [Wahrnehmung]“ und „Mit den Gefährten die nächste Aktion abstimmen“. Das steht so im README-Screenshot
  `docs/assets/screenshots/de/story-play.png` – mitten in der Alltagskomödie „Lesung unter Kirschblüten“. Rückfall je
  Genre/Stimmung der Szene (Alltag, Romanze, Abenteuer, Rätsel, Horror …) oder neutral formulieren („Weiter zuhören“,
  „Jemanden ansprechen“, „Sich umsehen“), Fertigkeits-Abzeichen nur im 5e-Modus. Screenshots danach neu erzeugen.
- [ ] **V2 · Werte, Rasten und Taktik nur, wo sie gebraucht werden.** Im selben Screenshot zeigt die Alltagskomödie
  Lebens- und Energiebalken der Gruppe (50/50, 40/40), „Kurze Rast“/„Lange Rast“ (`stage/PartyHeader.tsx`), die Reiter
  „Taktik & Würfel“ und „Kampagne & Inventar“ (`StageView.tsx`) sowie acht Knöpfe in der Kopfleiste. Das ist Teil der
  Basis-Stage, nicht nur des 5e-Modus (`rules.ruleset === '5e'` schaltet nur das Spielbrett). Vorschlag: ein
  Szenen-Merkmal (z. B. aus Genre oder `rules`: „ohne Kampf“), das Werte, Rasten und Taktik-Reiter ausblendet;
  Atmosphäre/Musik/Vorlesen/Lautstärke in ein Menü „Klang“ bündeln. Leitlinie 2.
- [ ] **V3 · Avatar-Art-Umschalter im Chat.** Über dem Avatar stehen „3D | Live2D | Inochi2D | Bild“ – Fachbegriffe als
  erste Bedienleiste im Chat. Vorschlag: ein Knopf „Darstellung“ mit Menü (Bild, 3D-Figur, 2D-Figur), Formatnamen nur im
  Menü bzw. im Avatar-Manager. Leitlinien 1 und 2.
- [ ] **V4 · Reihenfolge der Einstellungen.** Der erste Reiter ist „Erscheinungsbild & Theme“, die KI kommt danach;
  „Lokale Chat-KI“ und „Chat-Modelle herunterladen“ sind getrennte Reiter für dieselbe Aufgabe. Vorschlag: KI-Auswahl
  (lokal/Cloud) zuerst, Modell-Downloads als Abschnitt in „Lokale Chat-KI“, Theme nach hinten. Befehlspalette, Hilfe und
  E2E mitziehen. Die Seitenleiste hat Tooltips mit Tastenkürzel; ob Einsteiger trotzdem dauerhafte Beschriftungen
  brauchen, zeigt T1 (dann mit T3).
- [ ] **V5 · Strukturierte Ausgabe – Rest von B9.** Umgesetzt für Gedächtnis-Router, Aufräumen und Stage-Planer
  (`structured_output.rs`). Offen: Stage-Routing und Faktenprüfung ebenfalls auf JSON-Schema umstellen; Vorher/Nachher
  mit `gpu_e2e` messen (Reparatur-/Fehlerquote, Ersatzwahl beim Routing, Latenz je Modell). Das Ergebnis entscheidet T2.
- [ ] **V6 · Große Dateien außerhalb des Pets zerlegen.** C8 zerlegt nur die Pet-Dateien. Ebenso groß und häufig geändert:
  `characters/CharacterEditorModal.tsx` (~50 KB), `stage/StageView.tsx` (~48 KB), `avatar/VrmViewer.tsx` (~47 KB),
  `voice/CharacterVoiceModal.tsx` (~42 KB), `stage/SceneLobbyModal.tsx` (~40 KB); im Backend `local_image.rs`,
  `runtimes.rs`, `models_hub.rs`, `llama_manager.rs` (je ~50 KB). Nur bei Gelegenheit: jeweils dann, wenn ohnehin an der
  Datei gearbeitet wird, und nur entlang klarer Nähte (Reiter, Abschnitte, Download vs. Prozess).

## T. Wartet auf Tester – erst nach deren Rückmeldung

> Diese Punkte brauchen andere Menschen. Sie ruhen, bis die Tester Rückmeldung gegeben haben; Befunde dann als neue
> Punkte in A/V eintragen. Vor T1 sollten A5 (keine Warnung beim Start) und V1–V4 erledigt sein, sonst testen die
> Einsteiger bekannte Stolpersteine.

- [ ] **T1 · Nutzertests mit 2–3 Einsteigern** anhand einer Aufgabenliste; Befunde hier als neue Punkte eintragen.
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
- [ ] **T2 · Separates Spielleiter-Modell** – zurückgestellt (15.11.2026), Plan in
  `roadmap_spielleiter_als_seperates_modell.md` (lokal). Steuernde Stage-Aufrufe (Planer, Routing, Kampfwahl, Archiv,
  Faktenprüfung) an ein eigenes Instruct-Modell statt ans Erzählmodell. Lohnt vor allem bei RP-Fine-Tunes als
  Erzählmodell oder für „lokal erzählen, Cloud plant“. **Erst die Messung aus V5**; bleibt die Fehlerquote mit Schema
  niedrig, Punkt streichen. Sonst nur Phase A (zweiter Endpoint über `StageLlm`); ein zweiter lokaler llama-server
  kostet auf 8–12-GB-Karten mehr, als er bringt.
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
- [ ] **C11 · Kontext-Einblick** (vorgezogen): Im Prompt-Protokoll und – vereinfacht – an der Kontextanzeige im Chat ein
  Balken, wie sich der Kontext aufteilt (System-Prompt, Lorebook, Gedächtnis-Kern, Abruf, Zusammenfassung, Verlauf). Die
  Einfachansicht erklärt dabei in einem Satz, was „Kontext“ ist (T1-Aufgabe 6).

## C. Später – größere Vorhaben

> Alleinstellungsmerkmal: Das Desktop-Pet zusammen mit Gedächtnis und proaktiven Nachrichten –
> „Deine Figur lebt auf deinem PC.“ Punkte, die das stärken, haben bei gleicher Bewertung Vorrang.

- [ ] **C8 · Desktop-Pet perfektionieren** (dein Schwerpunkt): Die Interaktion mit Fenstern (Sitzen, Klettern, Springen
  auf Fensterkanten, Fenster anschubsen) ist Kern und bleibt; ebenso die Zusatzfunktionen.
  - **Zerlegen** (begonnen mit `companion/pet/`): `DesktopPet.tsx` (~62 KB), `petBehavior.ts` (~56 KB),
    `avatar/petHang.ts` (~42 KB) entlang Interaktion, Fensterphysik, Menü und Render-Hülle, damit Feinschliff kein
    Regressionsrisiko wird.
  - **Stand 06.12.2026:** Bewegung, Sitzen, Springen, Klettern poliert. KDE Wayland hat Ignorierliste, Fenster
    anschubsen und Leerlauf (Begrüßung/Pausenerinnerung) – gebaut und in WSL getestet, **in einer echten
    Plasma-Sitzung noch ungeprüft**. Umgebungsfarben bleiben Windows-only.
  - **Echter Durchlauf fehlt** (aus `Roadmap_DesktopPet.md`, bisher nur Unit-Tests/Typen/Clippy): Streicheln per
    Wackeln, Ignorierliste, Ereignis-Sprüche, Füttern, Desktop-Beleuchtung, Spähen am Rand, Tanz-Randbegrenzung,
    Timer/Pomodoro, Kleidung & Zubehör ein-/ausblenden. Einmal von Hand unter Windows durchspielen.
  - **Offen aus `Roadmap_DesktopPet.md`:** Zubehör als Hub-Kategorie mit eigenen Dateien (Halo, Hut …; Registry im
    Daten-Repo); Gast-Pet mit eigenem Chat bzw. automatisch aus dem Gruppenchat. Bildschirmausschnitt mit Bereichswahl
    („Schau mal hier“) gehört zu C7.
  - macOS und weitere Linux-Sitzungen über D1/D3.
- [ ] **C9 · Übergreifende Suche:** Eine Suche über Chats, Tagebücher, Erinnerungen und Stage-Chroniken in der
  Befehlspalette (Strg+K), Treffer springen an die Stelle. FTS5 gibt es bisher nur für episodische Erinnerungen
  (`soul_episodic_memory_fts`); Chatnachrichten brauchen einen eigenen Index (Migration, Trigramm wie dort). Stärkt das
  Gedächtnis als Kern, darum vor C1.
- [ ] **C1 · Zugriff von unterwegs:** Web-Client außerhalb des WLANs über eine verschlüsselte Relay-Verbindung ohne
  Portfreigabe, mit Push-Benachrichtigungen; danach eine eigene Handy-App über Tauri 2 (Android/iOS) prüfen. *Nutzen:*
  größte Lücke gegenüber Character.AI, Kindroid und Replika; *aber:* braucht einen Relay-Dienst und ein Sicherheitskonzept.
- [ ] **C7 · Mitguck-Modus:** Optionaler Live-Blick bei Sprachanrufen oder fürs Pet: ein verkleinerter Schnappschuss
  des aktiven Fensters, eines gewählten Bereichs (Bereichswahl, Aufnahme über `xcap`/WGC) oder der Webcam für
  Vision-Modelle. Nur mit deutlicher Anzeige und Freigabe je Sitzung.
- [ ] **C10 · Privates Komplettpaket:** Eine Datei mit Karte, Avatar (soweit die Lizenz es erlaubt, `vroid:` nie),
  Stimmbeschreibung und Lorebook zum Weitergeben unter Freunden – baut auf dem Paketformat von B4 auf, ohne Issue.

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
- [ ] **D3 · Desktop-Pet unter Linux – Folgestufe:** Grundstufe und KDE Wayland erledigt (30.10.2026). Offen:
  Fensterkanten in X11-Sitzungen über `_NET_CLIENT_LIST_STACKING`; GNOME-Wayland (bleibt ohne Click-Through und Kanten);
  Musik/Takt über den PipeWire-Monitor; Stehen auf Fenstern und Werfen von Hand unter KDE prüfen.

## E. Geparkt – wartet auf andere oder nur bei Bedarf

- [ ] **E1 · `tauri-specta`:** Erzeugte Command-Wrapper, sobald es eine stabile 2.0 gibt (Stand 20.10.2026:
  2.0.0-rc.25, verlangt exakte specta-Pins; betrifft über 370 Befehle). Bis dahin prüft `commandCheck.test.ts`.
- [ ] **E2 · TADA 3B Deutsch:** Vorgabestimme in CrispASR v0.8.43 nur noch 8 % verständlich (v0.8.41: 92 %); der deutsche
  Klon spricht mit vorgesprochenem KI-Hinweis nur den Hinweis. Neuere CrispASR-Version abwarten; alternativ den Hinweis
  als eigenen Clip vorweg erzeugen (Entscheidung des Nutzers). Englisch ist unbetroffen.
- [ ] **E3 · Weitere Laufzeit-Backends** (HIP/ROCm, SYCL) neben CUDA, Vulkan, Metal und CPU – nur bei Nachfrage.
- [ ] **E4 · Fehlende Inochi2D-Funktionen:** Emission/Bump-Licht, BC7-Texturen, `translate_children`, verschachtelte
  Mesh-Gruppen – erst mit einem Modell, das sie nutzt (Aka, Midori und Nagatoro brauchen sie nicht).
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

## F. Eingefroren – bleibt, wird aber nicht ausgebaut

> Funktionen, die funktionieren und bleiben, aber bis auf Fehlerbehebungen keine Arbeit mehr bekommen (Leitlinie 8).
> Wird eine davon kaputt oder teuer in der Pflege, steht sie zur Streichung an.

- **Export:** HTML/EPUB-Replay (`replay_export.rs`) und Webtoon (`webtoon.rs`) – zwei Exportwege genügen.
- **LLM-Benchmark** (`llm_benchmark.rs`, Expertenmodus).
- **Lokale Stimmen:** Edge-TTS, Kokoro, die CrispASR-Modelle, OmniVoice und VoxCPM2 decken alles ab. Statt weiterer
  Engines je Sprache eine empfohlene Stimme festlegen und in der Ersteinrichtung vorschlagen.
- **Live2D** bleibt als Avatar-Art (Entscheidung 06.12.2026), Lizenzprüfung in A9; neue Darstellungsfunktionen gehen
  zuerst an 3D und Inochi2D.

## X. Verworfen bzw. entfernt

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
