# Changelog

## [Unveröffentlicht]

### Neu

- Das Desktop-Pet spricht, wenn Du es streichelst oder anstupst, mit der Stimme der Figur und passendem Gefühl. Nach dem ersten Mal kommen die Sprüche ohne Wartezeit. Es fällt keiner Antwort ins Wort und bleibt beim Fokus und im Spiel still.
- Über dem Desktop-Pet wird der Mauszeiger zur Hand: Am Kopf streichelt sie, am Körper ist sie offen, und beim Anfassen greift sie zu.
- Das Desktop-Pet hat jetzt Profile: „Ruhig“, „Lebendig“ und „Gesprächig“. Beim ersten Öffnen wählst Du eines, später im Pet-Tab. Jedes zeigt, ob es KI-Anfragen stellt, wie oft und was davon an einen Cloud-Anbieter geht. Die Einzelschalter bleiben darunter erreichbar.
- Das Desktop-Pet tanzt auf Wunsch, auch ohne Musik: Rechtsklick → „Tanzen“. Hat die Figur mehrere Tänze (eigene als `.vrma`, `.fbx` oder `.vmd`), wählst Du einen aus oder nimmst den Zufall. Läuft Musik, wechselt sie die Tänze jetzt von selbst ab, und mit „Aufhören zu tanzen“ setzt sie aus.
- Ist ein Gast-Pet da, tanzen beide denselben Tanz im Takt, auf Wunsch und zur Musik. Der Gast setzt über sein eigenes Menü aus.
- Neues Bewegungspaket „Dance Moves“ im Hub: Macarena, Twist, Cabbage Patch, Egyptian Walk, Charleston, Ententanz, indischer Tanz und Salsa nach echten Bewegungsaufnahmen (Hub → „Avatare“ → Bewegungspakete).
- Neues Bewegungspaket „Quaternius Gestures“ im Hub: Die Figur zeigt den Daumen hoch, wenn sie zustimmt, schüttelt bei Ärger den Kopf und verschränkt beim Nachdenken die Arme (Hub → „Avatare“ → Bewegungspakete).
- OtakuSoul kann mit Windows starten (Einstellungen → Allgemein → „Mit Windows starten“, ab Werk aus). Es bleibt dann im Tray, ohne ein Fenster zu öffnen, und das Desktop-Pet erscheint, wenn bei ihm „Beim Start öffnen“ an ist. Auch der Task-Manager kann den Eintrag abschalten, und beim Deinstallieren verschwindet er.
- Wecker am Desktop-Pet: in einer beliebigen Zeit, zu einer Uhrzeit oder täglich, mit eigenem Text und mehrere gleichzeitig (Rechtsklick → „Timer & Wecker“ → „Wecker stellen …“). Die Figur sagt Deinen Text mit ihrer Stimme. Ist das Pet zu, bekommst Du eine Benachrichtigung.
- Das Desktop-Pet reagiert auf Wunsch auf seinen Namen: „Hey Ayu, wie spät ist es?“ beginnt das Gespräch, nach 10 Sekunden Stille endet es (Companion → Desktop-Pet oder im Menü am Pet, ab Werk aus). Ein eigenes Weckwort geht auch. Erkannt wird nur auf Deinem Rechner, alles ohne Weckwort wird sofort verworfen, und solange das Mikrofon offen ist, zeigt das Pet ein Ohr.
- Neues Tastenkürzel zum Reden mit dem Desktop-Pet: `Strg+Alt+Umschalt+M` startet das Gespräch und beendet es wieder, auch wenn das Pet zu ist oder ein Spiel im Vollbild läuft. Es lässt sich im Pet-Tab ändern.
- Die Bindung zum Desktop-Pet bringt jetzt auf jeder Stufe etwas Neues: eine Verbeugung, eine Blüte im Haar, Tee zu zweit, ein großes Herz und zuletzt Euren eigenen Tanz. Die Figur sagt es Dir, zeigt es, und danach findest Du es per Rechtsklick → „Nur für Dich“. Was noch kommt, steht offen unter Companion → Desktop-Pet. Nichts davon läuft ab oder geht verloren, und wer schon länger zusammen ist, bekommt alles Erreichte sofort. Verbeugung, Herz und Tanz brauchen eine VRM-Figur.
- Am Ende von Timer und Pomodoro-Phasen läutet das Pet mit einer kleinen Glocke und sagt Bescheid. Die Glocke folgt dem Regler „Geräusche“, die Stimme dem Schalter für gesprochene Sprüche.
- Das Desktop-Pet kann jetzt auch eine Live2D-Figur oder das Bild der Figur sein. Es steht, läuft, schaut Dir nach, spricht und wechselt mit der Stimmung. Du wählst das je Figur im Pet-Tab oder per Rechtsklick → „Figur & Größe“; ab Werk bleibt es beim 3D-Modell, das weiterhin am meisten kann.
- Snowwhite Oakheart benutzt ihre Flügel: Sie schlägt damit, wenn Du sie am Desktop hochhebst oder sie springt, gleitet beim Fallen und legt sie beim Gehen, Sitzen und Schlafen an. Dafür die Figur im Hub unter „Avatare“ aktualisieren.

### Geändert

- Zubehör wie Hut oder Heiligenschein lässt sich jetzt leicht wieder ablegen: direkt im Hub, wo Du es geladen hast („Anziehen“/„Ablegen“), unter Companion → Desktop-Pet, im Avatar-Manager und am Pet per Rechtsklick → „Figur & Größe“ → „Zubehör ablegen“.
- Alle eigenen 3D-Figuren sind überarbeitet: Haare, Kleidung und Zubehör sitzen besser und stechen seltener durch. Schon geladene Figuren aktualisierst Du im Hub unter „Avatare“.
- Die eigenen 3D-Figuren stehen jetzt unter der OtakuSoul Avatar License 1.0: Du darfst sie in OtakuSoul, OtakuSoul für Android und Nudgeling verwenden, aber nicht außerhalb, nicht in Forks und nicht für Veröffentlichungen mit Einnahmen. Beim Teilen einer Figur wird ihr 3D-Modell deshalb nicht mehr mitgepackt.
- OtakuSoul braucht mit Desktop-Pet weniger Arbeitsspeicher und Grafikspeicher, vor allem im Tray: Die 3D-Figur im Chat wird dort nach 30 Sekunden entladen und kommt mit dem Fenster zurück.

### Behoben

- Live2D-Figuren bewegen beim Sprechen jetzt auch im Chat den Mund und erröten bei passenden Gefühlen, sofern das Modell das vorsieht.
- Wer Zubehör im Hub löschte, sah es an der Figur noch bis zum nächsten Laden. Es verschwindet jetzt sofort.
- Ein Gespräch per Mikrofon endet jetzt auch, wenn das Desktop-Pet hinter ein Vollbild oder den Sperrbildschirm zurücktritt. Bisher blieb das Mikrofon dabei ohne Anzeige offen.
- Manche Modelle (etwa Ministral) kürzen den Gefühls-Tag am Ende der Antwort zu „[teasing]“ ab. Er wird jetzt erkannt, ausgeblendet und nicht mehr vorgelesen, und der Avatar zeigt das passende Gefühl.

## [0.8.4]

### Neu

- Neue Stimme: Higgs Audio v3 spricht jeden Satz mit seinem Gefühl, darunter Zuneigung, Scham, Sehnsucht oder Stolz, und macht Aktionen wie *lacht*, *seufzt*, *weint* oder *niest* hörbar. Sie nutzt Deine geklonten Stimmen oder entworfene Stimmen mit eingeübten Gefühlen und braucht etwa 5,6 GB Grafikspeicher. Die Lizenz erlaubt nur nicht kommerzielle Nutzung: Die App zeigt sie vor dem Download, Du entscheidest. Aufnahmen tragen kein Wasserzeichen.
- Navigationsleiste mit Beschriftung: Sie klappt auf, wenn Du mit der Maus darüberfährst, und zeigt die Namen aller Bereiche. Über die kleine Nadel heftest Du sie dauerhaft an. Wer sie lieber klein wie bisher hat, stellt das unter Einstellungen → Allgemein → „Navigationsleiste“ ein. Im Stil Pop stehen die Namen angeheftet unter den Symbolen, beim Darüberfahren klappt eine Übersicht unter der Leiste auf.
- Zwei neue Rollenspiel-Modelle in der Empfehlungsliste: Orion 26B-A4B (sehr schnell, ab 20 GB Grafikspeicher, kann Bilder sehen) und Equinox 31B (für 24-GB-Karten).
- Bei 20 GB Grafikspeicher schlägt die App jetzt Gemma 4 26B-A4B vor statt Qwen3.6 35B-A3B. Es hielt im Test Format und Sprache zuverlässiger, bei ähnlichem Tempo, und kann Bilder sehen. Qwen3.6 bleibt in der Liste.
- Bei 8 GB Grafikspeicher schlägt die App jetzt eine kompakte Fassung von Gemma 4 12B vor statt Qwen3.5 9B. Sie schrieb im Test das natürlichere Deutsch und kann Bilder sehen, ist aber etwas langsamer. Qwen3.5 9B bleibt in der Liste.

### Geändert

- Geklonte Stimmen sprechen nicht mehr von sich aus „Diese Stimme ist KI-generiert“ vorweg. Wer eine Stimme weitergibt, etwa im Stream, schaltet den Hinweis in den Stimmen-Einstellungen ein. Eine gespeicherte Einstellung bleibt.

### Behoben

- Figurenpakete: Eine geklonte Stimme wird nicht mehr als Kennung mitgegeben, die auf einem anderen Rechner stumm bliebe. Die Aufnahme selbst war nie enthalten.
- Lokale Modelle mit strenger Chat-Vorlage (etwa Rocinante oder Ministral) antworten jetzt auch in Chats, die mit der Begrüßung der Figur beginnen oder in denen sie zweimal hintereinander schreibt. Bisher brach die Antwort mit einem Serverfehler ab.
- Länderkette: Die Figur eröffnet nicht mehr mit einem Land, auf das es keine Antwort gibt (etwa „Uruguay“). Bisher hattest Du dann verloren, bevor Du dran warst.
- Besser lesbar: GPU-Temperatur und „Werkzeug ausführen“ im Companion, die Freigabe-Schaltfläche und „Online“ im Hub haben jetzt genug Kontrast.

## [0.8.3]

### Neu

- Blick im Sprachanruf: Über das Auge zeigst Du der Figur ein offenes Fenster oder ein Webcam-Foto. Nach Deiner Freigabe geht das Bild einmal mit Deinem nächsten Satz mit. Es wird nie gespeichert und braucht ein Modell, das Bilder sieht.
- Desktop-Pet: „Schau mich an (Webcam)“ macht ein einzelnes Foto, danach ist die Kamera sofort wieder aus. Die Freigabe zeigt genau dieses Foto.
- Wortspiele im Chat: „Wer bin ich?“ in beide Richtungen, Länderkette und Stadt, Land, Fluss mit allen Figuren.
- Spiele aus dem Hub: Käsekästchen und Streichhölzer lassen sich unter „Spiele“ laden.
- Eigene Brettspiele für zwei als JavaScript-Datei in einer Sandbox, mit Beispiel und Vorlage. Über „Zum Hub beisteuern“ gibst Du sie weiter.
- Verstecken mit dem Desktop-Pet: Es versteckt sich hinter einem offenen Fenster (Windows) oder am Bildschirmrand, ein Klick findet es.
- Neues Zubehör im Hub: Hasenohren, Krone, Teufelshörner, Haarschleife und Blumenkranz.
- Zubehör sitzt je Figur nach Wunsch: Höhe, vor/zurück und Größe im Avatar-Manager.
- Desktop-Pet unter Linux mit X11: Es läuft und sitzt auf Fensterkanten und schubst Fenster an (noch nicht in einer echten X11-Sitzung geprüft).
- Snowwhite Oakheart bewegt im Leerlauf ab und zu ihre Flügel.

### Behoben

- Ist das eigene VRoid-Hub-Modell einer Figur nicht verfügbar, weil Du abgemeldet bist, springt ein anderes Modell ein, statt dass die Bühne leer bleibt.
- Freigabe-Anfragen aus dem Pet-Fenster erscheinen sofort im Hauptfenster.

## [0.8.2]

### Neu

- Minispiele mit Deinen Figuren: Im Chat wählst Du über „+“ → „Spielen“ Vier gewinnt, Schiffe versenken oder Mäxchen. Mäxchen spielen in einem Gruppenchat alle Figuren mit, ob sie flunkern oder zweifeln, entscheidet ihr Wesen. Wie stark eine Figur spielt, hängt von ihrem Wesen ab (oder Du stellst Leicht bzw. Stark ein). Sie kommentiert Treffer, Bluffs und Siege, merkt sich die Bilanz und zeigt ihre Laune am Avatar. Kommentare kommen aus festen Sätzen oder auf Wunsch vom Chat-Modell. Die Spiele landen nicht im Chatverlauf.
- Weitere Spiele im Chat: Reversi, Gomoku, Mühle und Dame gegen die Figur, dazu Fünf Würfel (bis zu fünf Spielende) und der Wettlauf (bis zu vier) mit allen Figuren im Chat. Die Figuren rechnen ihre Züge selbst, wie gut, hängt von ihrem Wesen ab. Große Spielfelder passen sich in die Höhe ein, ohne Nachrichten und Eingabe zu verdrängen.
- Schere, Stein, Papier mit dem Desktop-Pet (Ringmenü): Das Pet zeigt seine Hand neben dem Kopf, freut sich oder schmollt und merkt sich Deine Gewohnheiten, je nach Wesen spielt es gezielt dagegen.
- Eigener Menüpunkt „Spiele“ in der Seitenleiste: alle Spiele auf einen Blick, ein Klick öffnet das Spiel im aktuellen Chat.
- Standard-Stimme für alle Figuren: Im Stimmdialog übernimmt „Als Standard für alle“ Sprachausgabe, Spracherkennung und Effekte für jede Figur ohne eigene Stimme (bisher fiel sie auf Edge-TTS zurück). Die Stimmbeschreibung kommt weiter von der jeweiligen Karte. Auch die im Einrichtungsassistenten geladene Stimme gilt jetzt für alle Figuren.
- Bleibt nach einem Absturz oder harten Beenden ein lokaler llama-server zurück, beendet die App ihn beim nächsten Start selbst, statt mit „Port … ist nicht verfügbar“ abzubrechen. Fremde Programme bleiben unberührt.
- Hütchenspiel mit dem Desktop-Pet: Es mischt drei Becher, je nach Wesen schneller und öfter, und Du suchst die Kugel. Eine VRM-Figur setzt sich dafür im Schneidersitz auf den Boden, versteckt die Kugel mit der Hand und schiebt die Becher mit den eigenen Händen. Manchmal verrät ihr Blick den richtigen Becher.
- Schere, Stein, Papier am Pet mit Countdown, Handzeichen der Figur, Laune und Rivalität: Je nach Wesen will das Pet Revanche, blufft, schummelt oder schmollt nach zu vielen Niederlagen. Bei Spiellust lädt es Dich von selbst ein.
- Lebendigeres Desktop-Pet: natürlicher Blick statt Dauerstarren auf den Zeiger (zu Dir beim Zuhören, nach oben beim Nachdenken, zu neuen Fenstern), natürlicherer Lidschlag, Atmen nach Anstrengung, schwere Lider und Hinsetzen zum Dösen, Strecken nach dem Aufwachen. VRM-Figuren reagieren mit dem Körper (Jubeln, Zusammenzucken, Winken, Gähnen, Hand am Kinn), zucken bei plötzlichem Lärm am Rechner zusammen, werden verlegen, wenn der Zeiger lange vor dem Gesicht ruht, und merken sich Stupsen und Streicheln.
- Gefühle für VoiceDesign-Stimmen: „Gefühle einüben“ in den Stimmeinstellungen erzeugt je Gefühl eine Klon-Referenz, die der Kartenstimme am nächsten kommt. Im Gespräch spricht jeder Satz dann mit dem Klang seines Gefühls.
- Figuren aus dem Hub bringen ihr 3D-Modell mit: Nennt die Karte ein VRM, das der Hub anbietet, wird es beim Installieren (auch als Sammlung oder Update) gleich geladen und ist der Figur zugeordnet.

### Behoben

- Ist ein VRoid-Hub-Modell der Standard-Avatar und Du bist abgemeldet, melden andere Figuren nicht mehr „nicht angemeldet“. Stattdessen zeigen sie ein anderes vorhandenes Modell.
- Desktop-Pet: Die Füße stehen auf der Taskleiste statt darüber zu schweben. Das Kürzel schickt das Pet auch weg, wenn es selbst vorne ist. Die Kopfneigung stimmt auch bei VRM-0.x-Figuren.

## [0.8.1]

### Geändert

- VRoid Hub: Bevor Du ein geliktes Modell einer anderen Person hinzufügst, zeigt OtakuSoul seine Nutzungsbedingungen („Model Data Conditions of Use“) zum Bestätigen.

## [0.8.0]

### Neu

- Desktop-Pet mit Eigenleben: Es fasst von sich aus Vorhaben (auf ein Fenster klettern und sich hinsetzen, wieder herunterkommen, umherstreifen, sich ein Plätzchen suchen), jede Figur nach ihrem eigenen Wesen. Wie lebhaft, stellst Du unter „Eigenleben“ ein. Ganz ohne KI-Anfragen.
- Desktop-Pet klopft an den Bildschirm wie an eine Scheibe, wenn Du es lange nicht beachtet hast (abschaltbar; wie bald, hängt von „Eigenleben“ und Wesen ab).
- Pet und Gast-Pet verbringen Zeit miteinander: Sie begrüßen sich, klatschen ab, plaudern, sitzen zusammen oder spielen Fangen, je nach Wesen der beiden (abschaltbar).
- Desktop-Pet macht leise Geräusche (Klopfen, Schritte, Landen, Kauen, Abklatschen) mit Lautstärkeregler; still im Fokus- und Spielmodus.
- Desktop-Pet kennt Deine Gewohnheiten: seinen Lieblingsplatz (wo Du es hinsetzt und streichelst), wann Du meist kommst und was Ihr oft zusammen macht (abschaltbar, bleibt auf Deinem Gerät bzw. in Deiner Sicherung).
- Desktop-Pet mit eigenem Innenleben, auch ohne laufende KI: Müdigkeit, Neugier, Nähe und Spieltrieb entscheiden, was es als Nächstes tut. Es merkt sich Schönes und Stürze samt Platz am Boden, meidet schlechte Stellen und verrät ab und zu in einer Gedankenblase den Grund. Alles steht in der Statuskarte; redest Du am Desktop mit ihm, weiß es davon (abschaltbar).
- Desktop-Pet: Das Wesen kommt jetzt aus der Charakterkarte statt vom Zufall. Alle mitgelieferten und Hub-Figuren haben eigene Werte, auch als Mischung (etwa schüchtern und etwas neugierig) und mit Lieblingsessen; bei anderen Karten liest OtakuSoul es aus Persönlichkeit und Beschreibung. Im Charakter-Editor änderst Du es selbst.
- Desktop-Pet: Ball spielen. Im Pet-Menü holst Du den Ball heraus, wirfst ihn über den Bildschirm, und die Figur läuft hinterher und bringt ihn zurück.
- Desktop-Pet macht mehr mit der Scheibe: Es haucht sie an und malt ein Herz, drückt sich die Nase platt oder legt die Hand dagegen und wartet, bis Du die Maus dagegenhältst.
- Desktop-Pet fragt beim Anklopfen auf Wunsch nach etwas, das Du erzählt hast, etwa wie ein Termin war (eine KI-Anfrage je Klopfen, standardmäßig aus).
- Desktop-Pet: Zeig ihm nur ein bestimmtes Fenster oder einen markierten Bereich statt des ganzen Bildschirms (Windows, Linux mit X11). Die Freigabe nennt genau, was zu sehen ist, OtakuSoul macht für das Bild Platz, und ein Zeichen an der Figur zeigt, solange sie es ansieht.
- Gast-Pet kann von selbst aus dem offenen Gruppenchat kommen und geht wieder mit ihm.
- Gast-Pet: Das kurze Gespräch bleibt auf Wunsch als eigener Chat der Gast-Figur erhalten.
- Figur als Komplettpaket weitergeben: Im Charakter-Archiv speicherst Du Karte, Lorebooks und Stimme in einer Datei (`.otakusoul`), dazu den 3D-Avatar, wenn seine Lizenz das erlaubt. Freunde lesen sie über „Importieren“ ein. Schlüssel, geklonte Stimmen und VRoid-Hub-Modelle bleiben bei Dir.
- Die vier Einsteigerfiguren (Shiori Amane, Sota Minase, Lirwen, Faelion) bringen eigene VRM-1.0-Avatare mit. Figuren aus dem Hub ohne eigenes Modell holen es per Knopf im Chat nach; ältere Kopien der Einsteigerkarten erben es.

### Geändert

- VRM-Figuren zeigen ihre Farben so, wie das Modell sie mitbringt (ohne Film-Look darüber).

### Entfernt

- Inochi2D-Avatare samt Laufzeit und Beispielpuppe. Wer sie benutzt hat, sieht wieder das Porträt und einmalig einen Hinweis; die Dateien bleiben liegen. VRM, GLB/glTF, MMD und Live2D bleiben.

### Behoben

- Mitgelieferte Figuren behalten beim Bearbeiten ihre Chats, ihr Gedächtnis und die Bindung zum Desktop-Pet.
- Bildschirmfoto eines bestimmten Fensters: Ist das Fenster nicht zu finden, gibt es eine Meldung statt eines Bildes vom ganzen Bildschirm.
- Desktop-Pet: Die Statuskarte zeigt wieder die Uhrzeit, zu der Du meist kommst, statt des Platzhalters.
- Die 3D-Figur im Hauptfenster zeichnet nicht mehr weiter, solange die App im Tray liegt.
- Desktop-Pet: Nach dem Fallen sinkt die liegende Figur nicht mehr unter den Fensterrand.

## [0.7.10]

### Neu

- Desktop-Pet: per Mikrofon mit der Figur reden (Gesprächsmodus mit kurzen gesprochenen Antworten, Hineinreden), Sprüche in der Stimme der Figur, Blick auf den Bildschirm mit Kommentar (nach Freigabe, mit lokalem Modell einmal je Sitzung), Spielmodus über Vollbild-Spielen.
- Desktop-Pet: Gehen mit Anlauf, Hinsetzen und Aufstehen, Klettern an Fensterkanten, Sitzen an Fensterecken, Flugpose und federnde Landung; Licht nach den Desktop-Farben; KDE Wayland verhält sich wie Windows.
- Desktop-Pet: Bindung in der Datenbank (mit Sicherung und Sync).
- Gast-Pet: eigenes kurzes Gespräch über „Etwas sagen …“, Antwort in der Stimme der Gast-Figur.
- Zubehör als neue Hub-Kategorie (Heiligenschein, Katzenohren, Hexenhut, runde Brille): auswählbar im Avatar-Manager und im Pet-Menü, getragen im Chat, in der Vorschau und als Pet, für VRM, glTF und MMD.
- Spracherkennung: whisper.cpp-Modell direkt in der App laden; Erkennung auf der GPU über CrispASR; optionales Weckwort und Anruf-Ansicht mit Wellenform und Mitschrift.
- Oberflächenstile Glow und Pop mit eigenem App-Rahmen, neue Leerbilder und Maskottchen, neues App-Symbol; Ersteinrichtung in drei Stufen mit Stilwahl; Ladebildschirm beim Start.
- Befehlspalette mit übergreifender Suche; „Problem melden“ mit vorbefülltem GitHub-Issue; Einstellungen neu geordnet.
- Chat: Kontext-Einblick (woraus der Kontext der letzten Antwort bestand), privates Flüstern und Beziehungsnotizen im Gruppen-Chat, Ambient-Klang im Lautstärke-Feld, JavaScript-Regeln in einer Sandbox.
- Stage: Spielstände und „Erlebtes jetzt merken“, Fraktionen und Ruf, ruhige Geschichten ohne Kampfwerte, KI-Entwürfe im Szenen-Editor, Standardaktionen, Deckung und Flankieren im 5e-Kampf, improvisierte Kampfkarten aus einem Bild.
- Lorebooks: KI-Entwurfs-Assistent und Beitrag zum Hub.
- OBS-Overlay zeigt die 3D-Figur; fehlende KI-Laufzeit wird beim Start automatisch eingerichtet.

### Geändert

- Live2D Cubism Core wird nicht mehr mitgeliefert, sondern nach Zustimmung zur Lizenz geladen.
- Bildgenerator ins Bild-Studio verschoben, Avatar-Einstellungen in den Avatar-Reiter.
- Steueraufrufe (Routing, Faktenprüfung) mit JSON-Schema für verlässlichere Ergebnisse.
- Pet-Gespräche antworten schneller (satzweise Sprachausgabe, kürzere Pause).

### Entfernt

- Sprechende Porträts (Talking Head Anime 3 + anime-seg): liefen nicht zuverlässig genug. Das lebendige Porträt (Atmen, Bewegung beim Sprechen) bleibt.
- Discord: Rich Presence und der Discord-Bot unter Einstellungen → Verbindungen. Ein gespeichertes Bot-Token bleibt im Schlüsselbund, bis du es dort löschst.
- Oberflächenstil „Klassisch“ (Glow und Pop bleiben).
- Companion: Code-Ausführung, Datei-Sortierer, Hormon-Monitor sowie Gedanken und Ziele.

### Behoben

- Musikerzeugung blockiert nicht mehr den Port der lokalen Sprachausgabe.
- Mikrofon-Gespräch: Hineinreden, alte Antworten und japanische Erkennung; leere Erkennung nach dem Weckwort wird nicht gesendet.
- Desktop-Pet: Sitzen an Fensterecken, Füttern im Sitzen, Blick zum Zeiger nach oben, Kanten beim Öffnen, Spielmodus bei kurzem Wegsehen.
- VRAM-Vorprüfung mit `cpu_moe`; Schutz vor Massenlöschung bei strukturierten Antworten.
- Stage: kurze Ambient-Klänge schleifen sofort; der Planer sieht nur Annahmen anwesender NPCs.
- Oberfläche: Kontraste, Überlappungen im Avatar-Reiter, kleine Fenster, feste Texte übersetzt.

## [0.7.9]

### Neu

- Song-Studio: eigene Songs mit ACE-Step (Stil, Liedtext oder instrumental, Gesangssprache, Länge, BPM, Versionen), Ordner frei wählbar, Songliste mit Player.
- Bild-Studio: eigene Bilder mit den lokalen Bildmodellen (Modellwahl, Format, bis zu 8 Bilder, Feineinstellungen), LoRA-Auswahl, eigene LoRAs mit 18+-Kennzeichen, Galerie mit Blättern.
- OmniVoice (Stimme aus Beschreibung, Live-Vorschau der verstandenen Stichworte) und VoxCPM2 (Klon, 48 kHz) als lokale Sprachmodelle.
- Klick auf eine Chat-Benachrichtigung öffnet den Chat jetzt auch unter Linux.
- Desktop-Pet nur noch mit echten 3D-Avataren (VRM, GLB/glTF, MMD).
- Einstellungen zur lokalen Chat-KI aufgeräumt, Modellbeschreibung, Lizenz und VRAM-Bedarf unter der Auswahl.
- Gemeinsame Rust-Crates für Profilpfade, Stream-Decoder, Makros, Prompt-Aufbau und Lorebooks; Referenz-Prompts DE/EN als Golden-Test.
- README mit Link zur Website; Website, README und Anleitungen nur noch auf Deutsch und Englisch.

### Behoben

- QR-Code des Web-Clients passt in seinen Rahmen und steht in der Verbindungsadresse.
- Eigene LoRAs anderer Modellfamilien werden nicht mehr still ausgeblendet; Studio-Standardordner unter Linux ohne XDG.
- Ein Gedanken-Delta in der letzten, unvollständigen Stream-Zeile geht nicht mehr verloren.
- Stage bei 960×640: Kopfleiste bricht um, Lautstärke-Popover bleibt im Fenster, 5e-Kampfpanel rutscht nicht unter die Kopfleiste (Zugleiste kompakt bei niedrigen Fenstern).
- Stage zeigt auch direkt nach dem App-Start die laufende Geschichte statt der Galerie.
- Hinweise zu Chat-Modell und Kontextgröße, solange noch kein Modell gefunden ist.

[Release Notes auf Deutsch und Englisch](packaging/release-notes/v0.7.9.md)

## [0.7.8]

### Neu

- Desktop-Pet mit Alltag: Bindung je Figur, Hunger- und Langeweile-Hinweise, Lieblingsessen, Begrüßung, Pausen-Erinnerung, Fokus-Modus beim Pomodoro, Briefe bei neuen Nachrichten, Wetter-Requisiten (optional), Fußspuren und Sandburgen.
- Mehr Physik beim Desktop-Pet: Griffe an Hand, Kragen und Fuß, Ziehen über den Boden, Aufprall-Reaktionen, Fensterkanten greifen, Mauszeiger jagen, schrittweises Aufrappeln und eine optionale Ragdoll (Standard aus).
- Neues Pet-Menü als Ring um die Figur, Ess-Animation, Gast-Pet, Streicheln, Timer/Pomodoro, Spähen am Rand, ausblendbare Kleidungsteile; Live2D-, VMD- und VRoid-Hub-Modelle.
- Handy-Web-Client am echten Chat (Live-Text, Bilder) und OBS-Overlay mit eigenem Nur-Lese-Token.
- Avatar wahlweise rechts neben dem Chat, Breite ziehbar.

### Behoben

- Überdeckungen und Zuschnitt bei Dialogen, Menüs und der Chat-Werkzeugleiste.
- Companion-Reiterleiste bricht um; Sprechblase des Pets bleibt beim Ziehen schmal; Companion-Seite lädt schneller.
- macOS-Build: Linken der ONNX-Runtime (CoreML) schlug seit 0.7.6 fehl.

[Release Notes auf Deutsch und Englisch](packaging/release-notes/v0.7.8.md)

## [0.7.7]

### Neu

- Lautstärkeregler-Popover direkt im Chat und im Abenteuerdialog (Stage) zum Regeln und Stummschalten von Musik, Stimmen (TTS) und Soundeffekten.
- Standard-Lautstärke der Musikwiedergabe auf 60 % angehoben.

### Behoben

- Schichtungsreihenfolge (Z-Index) korrigiert: Das Menü „Mehr“ in der Stage-Leiste liegt nicht mehr hinter Chatverlauf und Gruppenanzeige.

[Release Notes auf Deutsch, Englisch und Russisch](packaging/release-notes/v0.7.7.md)

## [0.7.6]

### Neu

- Gemeinsame Ansicht für Chat, Gruppe und Spielbrett in 5e-Abenteuern mit Karte. Der Kartenfokus lässt sich direkt am Brett ein- und ausschalten.
- Umschaltbare Draufsicht und 2.5D-Diorama mit zusammenhängendem Mauerwerk, Zoom und Zentrierung.
- Initiative und Aktionsleiste am Brett sowie Laufwegvorschau mit Bewegungskosten.
- Hub-Reiter **Welten** für Charaktere, Szenarien, Lorebooks und Sammlungen.
- Live2D-ZIP-Import mit Erkennung verschachtelter Modelle und Auswahl bei mehreren Varianten. Offizielle Modell-Downloadlinks in Charakterkarten.

### Geändert

- Kampf und Erkundung verwenden den gemeinsamen Rust-Kern `otakusoul-rules5e`. Ein fest vorgegebener Testablauf prüft die Ergebnisse.
- Abhängigkeiten aktualisiert und lokale Kokoro-Sprachausgabe auf die neuere ONNX-Schnittstelle umgestellt.

[Release Notes auf Deutsch, Englisch und Russisch](packaging/release-notes/v0.7.6.md)

## Frühere Versionen

[Archiv der Release Notes](packaging/release-notes/) · [Alle GitHub-Releases](https://github.com/SnowwhiteOakheart/OtakuSoul/releases)

[0.7.8]: https://github.com/SnowwhiteOakheart/OtakuSoul/compare/v0.7.7...v0.7.8
[0.7.7]: https://github.com/SnowwhiteOakheart/OtakuSoul/compare/v0.7.6...v0.7.7
[0.7.6]: https://github.com/SnowwhiteOakheart/OtakuSoul/compare/v0.7.5...v0.7.6
