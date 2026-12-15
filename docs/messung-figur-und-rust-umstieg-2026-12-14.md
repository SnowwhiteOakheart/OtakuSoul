# Messung der Figur und Aufwand eines reinen Rust-Umstiegs (14.12.2026)

## 1. Desktop-Pet: Webview gegen Godot

Gemessen mit `node e2e/pet-measure.mjs` (nur noch auf dem Branch `archiv/godot-figur`) auf einem unsichtbaren Windows-Desktop (zwei Monitore, RTX 5090 Laptop und
Intel-Grafik). Shiori steht mit 30 Bildern/s, das Pet-Fenster misst 300 × 440, der Chat zeigt ein 2D-Bild. Werte sind
Summen aller Prozesse der App.

**Stand nach der Verkleinerung des Godot-Fensters:** drei Runden abwechselnd, je drei Messungen zu acht Sekunden, Median
(in Klammern kleinster und größter CPU-Wert). Rohwerte:
[`messungen/pet-2026-12-14-kleines-fenster.json`](messungen/pet-2026-12-14-kleines-fenster.json).

| Zustand | CPU (ein Kern) | RAM (privat) | GPU 3D | Grafikspeicher NVIDIA | Geteilter Grafikspeicher |
|---|---|---|---|---|---|
| ohne Pet | 17 % (12–23) | 405 MB | 3 % | 0 MB | 118 MB |
| Webview | 49 % (17–56) | 837 MB | 8 % | 0 MB | 330 MB |
| **Godot** | **32 % (29–35)** | **964 MB** | **13 %** | **229 MB** | **192 MB** |

**Vorher** lag das Godot-Fenster über allen Monitoren: 1.159–1.186 MB RAM und 431 MB Grafikspeicher
([Rohwerte](messungen/pet-2026-12-14.json)). Die Zeilen „60“ in dieser ersten Datei sind Wiederholungen mit ebenfalls
30 Bildern/s, denn eine ruhig stehende Figur wird unabhängig von der Einstellung gedrosselt.

- **Speicher:** Godot kostet noch rund 130 MB RAM mehr (vorher 230–330 MB). Das Fenster passt jetzt um die eine Figur;
  mit Gast-Pet liegt es weiter über allen Monitoren und kostet entsprechend mehr.
- **CPU:** Godot läuft gleichmäßig. Der Webview schwankt zwischen den Runden stark (19, 51 und 55 % im Median), deshalb
  ist der Vorteil nicht sicher belegt.
- **Grafikkarte:** Der Webview zeichnet auf der Intel-GPU, Godot auf der NVIDIA. Die 229 MB fehlen dort dem Sprachmodell.
- **Gewinn:** Er liegt vor allem in der Darstellung (kein abgeschnittener Rahmen), nicht im Speicher.

**Grenzen:** Entwicklungs-Build der App, Godot als Editor-Programm statt Export, nur eine Figur und nur Stehen. Die
GPU-Werte der beiden Karten sind nicht direkt vergleichbar.

**Intel-GPU (Einzelversuch außerhalb der App, nur Godot):** Mit OpenGL lässt sich die Grafikkarte nicht wählen. Mit
Direct3D 12 (`--rendering-method mobile --rendering-driver d3d12 --gpu-index 1`) zeichnet Godot auf der Intel-GPU und belegt
auf der NVIDIA 0 MB, braucht aber rund 530–580 statt 420 MB RAM. Aussehen und durchsichtiges Fenster sind damit nicht
geprüft. Es bleibt deshalb vorerst bei OpenGL.

### Gegenprobe: Webview mit großer Zeichenfläche (15.12.2026)

Frage: Lässt sich der einzige sichtbare Gewinn von Godot, die nicht abgeschnittene Figur, auch mit dem Webview erreichen?
Messaufbau: Das Pet-Fenster ist dreimal so breit und doppelt so hoch wie sonst (900 × 880 statt 300 × 440, wie die
Godot-Fläche), die Figur steht gleich groß in der Mitte. Das ist nur ein Messaufbau auf dem Branch `archiv/godot-figur`.
Hänge- und Schwingposen, Physik und Klick-Durchlass sind darin nicht angepasst. Drei Runden abwechselnd, Median, Rohwerte:
[`messungen/pet-2026-12-15-grosses-fenster.json`](messungen/pet-2026-12-15-grosses-fenster.json).

| Zustand | CPU (ein Kern) | RAM (privat) | GPU 3D | Grafikspeicher NVIDIA |
|---|---|---|---|---|
| ohne Pet | 7 % (6–8) | 387 MB | 3 % | 0 MB |
| Webview | 21 % (9–28) | 974 MB (855–981) | 10 % | 0 MB |
| Webview, große Fläche | 17 % (5–22) | 872 MB | 14 % | 0 MB |
| Godot | 26 % (23–31) | 974 MB | 10 % | 229 MB |

- **CPU:** Der Vorteil von Godot vom Vortag (32 gegen 49 %) ließ sich nicht wiederholen. Die Unterschiede liegen im
  Rauschen des Rechners; keine Darstellung ist sicher sparsamer.
- **Große Fläche:** Sie kostet im Webview etwas mehr GPU-Last (14 statt 10 %) und keinen Grafikspeicher auf der NVIDIA.
  Beim RAM ist kein Unterschied belegt: Die Werte streuen um rund ±60 MB (Webview klein 855–981 MB, groß 860–906 MB).
- **Godot:** Es bleibt bei mindestens so viel RAM und zusätzlich 229 MB Grafikspeicher auf der NVIDIA.

### Entscheidung (15.12.2026)

Godot bringt dem Pet keinen messbaren Vorteil, kostet aber Grafikspeicher, einen zweiten Prozess, eine zweite
Darstellung zum Pflegen und einen großen Installer. Die Figur bleibt deshalb bei three.js. Die Godot-Umsetzung (G1–G2,
Cartoon-Look, kleines Godot-Fenster, Messaufbau) liegt vollständig auf dem Branch `archiv/godot-figur`. Ein größeres
Webview-Fenster gegen das Abschneiden wäre eine eigene, spätere Aufgabe. Inochi2D bleibt entfernt; der Schwerpunkt liegt
auf VRM.

## 2. Figur im Chat (G3-Versuch)

Einzelmessung, Figurfläche 636 × 1170 Pixel, CPU als Summe über alle Prozesse.

| Darstellung | Bilder/s | CPU | Zusätzlicher Prozess |
|---|---|---|---|
| three.js (heute) | nicht gezählt, gedrosselt auf ~30 | 17 % | – |
| three.js ohne Film-Look | nicht gezählt, gedrosselt auf ~30 | 19 % | – |
| Godot, Bild zurück in die App | 15 (45 ms je Bild) | 75 % | 545 MB |

## 3. Was der Pet-Umbau über einen Umstieg auf reines Rust verrät

Der Umbau war klein (36 Dateien, rund 2.100 neue Zeilen), **weil** das Verhalten im Webview blieb. Godot ersetzt nur das
Zeichnen. Genau der Teil, den ein reiner Rust-Umstieg zusätzlich verlangt, wurde nicht angefasst.

| Teil | Umfang heute | Was der Umbau gezeigt hat | Schätzung |
|---|---|---|---|
| Backend | 82.000 Zeilen Rust, 14.000 in Crates | bleibt; über 400 Tauri-Befehle werden zu direkten Aufrufen | 2–3 Wochen |
| Figur zeichnen (Pet) | 1.300 Zeilen GDScript, 600 Rust | **erledigt und übernehmbar**, auch Fenster, Klicks, Treffer | wenige Tage |
| Pet-Verhalten, Posen, Federn, Mimik | 13.000 Zeilen `companion/`, 9.700 `avatar/` (mit Oberfläche) | muss nach Rust; Haarphysik kann Godot übernehmen | 4–6 Wochen |
| Figur im Chatfenster | – | Rückbild zu langsam; braucht gemeinsame GPU-Textur oder eigenen wgpu-Renderer | 2–4 Wochen, hohes Risiko |
| Oberfläche | rund 67.000 übrige Zeilen TypeScript | nicht berührt | 6–12 Wochen |
| Tests, Updater, Tray, Dialoge, OBS-Overlay, Web-Client | 18.000 Zeilen Vitest, 155 E2E-Skripte | E2E hängt am Webview und müsste neu entstehen | 3–4 Wochen |

**Summe: grob 4–7 Monate** bei Arbeit nacheinander. Die zweite Schätzung (2–5 Monate) war zu günstig: Sie rechnete die
Posen- und Verhaltensschicht nicht einzeln und kannte das Problem mit der Figur im Chatfenster nicht. Der Prototyp auf
`codex/native-rust-gui` (Iced, gut 30.000 neue Zeilen) kann den Posten Oberfläche verkürzen; wie viel davon
übernehmbar ist, wurde nicht geprüft. Alle Wochenwerte sind Schätzungen, keine Messungen.

**Was er brächte** (frühere Messung, Release-Build 0.7.10 gegen Prototyp): Chat mit Bild 126–146 statt 271–307 MB RAM und
etwa 1 statt 11–15 % CPU. Mit Figur schrumpft der Vorteil, denn Godot bringt seine rund 465 MB in jedem Fall mit.

## 4. Empfehlung

1. **Kein Komplettumstieg vor 0.8.0.** Aufwand und Risiko stehen in keinem Verhältnis zu rund 150 MB im Chat.
2. **Godot weiter verkleinern:** exportiertes Programm ohne Editor und Zeichnen auf der Intel-GPU. Das kleinere Fenster ist
   schon umgesetzt und sparte rund 200 MB RAM und 200 MB Grafikspeicher.
3. **Das Pet-Verhalten nach Rust zu holen lohnt sich für den Speicher kaum** (4–6 Wochen). Das Pet-Webview kostet neben
   Godot nur noch rund 95 MB. Sinnvoll ist der Schritt nur als bewusster erster Teil eines Umstiegs.
4. Nach 0.8.0 neu entscheiden, mit den Zahlen aus Schritt 2.
