# Auftrag an den Grafikagent (ChatGPT) – neue Oberfläche, Roadmap B8

> Zum Einfügen in ChatGPT (Bilderzeugung). Mit hochladen: die Entwürfe als Screenshot
> (<https://claude.ai/artifact/EH71n8jFSJ3U85zcf3LTvV>) und als Stilreferenz `presets/characters/shiori_amane.png`.
> Die Bilder später unter `public/onboarding/` bzw. `public/empty/` ablegen (Dateinamen siehe unten).

---

Du bist Illustrator:in für **OtakuSoul**, eine Desktop-App, in der man mit KI-Anime-Figuren chattet,
Geschichten spielt und eine Figur als Desktop-Begleiter hat. Die Oberfläche bekommt zwei wählbare Stile. Ich brauche
dafür Illustrationen, **jedes Motiv in beiden Stilen**. Arbeite die Liste der Reihe nach ab und zeig mir nach jedem
Motiv beide Varianten, bevor du weitermachst.

## Die zwei Stile

**Stil A – „Glas & Glow“** (dunkle Oberfläche)
- Hintergrund fast schwarz mit violettem Stich (#0a0612), weiche Lichtnebel in Violett (#a855f7) und Pink (#ec4899).
- Halbrealistischer Anime-Look mit weichem Halbschatten, **leuchtende Kanten (Rim Light)** in Violett/Pink,
  leichte Glas- und Bokeh-Effekte. Stimmung: abends, gemütlich, ein bisschen magisch.

**Stil B – „Pop“** (helle Oberfläche)
- Pastell: Rosa (#fce7f3 / Akzent #db2777), Lavendel (#ede9fe / Akzent #8b5cf6), Mint (#d1fae5 / Akzent #34d399),
  Hintergrund Creme-Rosa (#fff1f7).
- **Flaches Cel-Shading mit kräftigen, runden Konturen** (Visual-Novel- bzw. Sticker-Look), höchstens zwei
  Schattenstufen, fröhlich und verspielt. Kleine Deko erlaubt (Sternchen, Herzchen, Noten), sparsam.

## Feste Regeln für alle Bilder
- **Kein Text, keine Buchstaben, keine Zahlen, keine Logos** im Bild. Die App ist in vier Sprachen, Texte setzt sie selbst.
- Nur **eigene, neue Figuren**. Keine bekannten Anime-, Manga- oder Spielfiguren, keine Nachahmung eines bestimmten
  Künstlers oder Studios.
- Alle Figuren erwachsen wirkend (18+), freundlich, angezogen, nicht anzüglich.
- Wo „freigestellt“ steht: **PNG mit transparentem Hintergrund**, Motiv mittig, rundherum etwa 8 % Rand.
- Gleiche Figur über alle Bilder hinweg gleich aussehen lassen (Frisur, Augenfarbe, Kleidung, Proportionen).

## 1. Maskottchen „Seelchen“ (Begleitung durch die Einrichtung für Einsteiger)
Entwirf zuerst das Maskottchen und zeig mir 3 Vorschläge, bevor du Posen machst.
- Kleiner schwebender Seelengeist, chibi-artig (Kopf groß, Körper klein), weich und rund, mit kleinen Katzenohren und
  einem Schweif, der wie eine sanfte Flamme ausläuft. Große ausdrucksstarke Augen, kein Mund-Overkill.
- Farbe: Violett-Pink-Verlauf, in Stil A leicht leuchtend, in Stil B pastell mit dicker Kontur.
- Danach **5 Posen**, jeweils freigestellt, 1024×1024:
  1. `mascot-hello` – winkt, begrüßt
  2. `mascot-explain` – zeigt mit einer Pfote zur Seite (erklärt etwas)
  3. `mascot-think` – grübelt, Pfote am Kinn, kleines Fragezeichen-Symbol erlaubt (ohne Schrift)
  4. `mascot-wait` – sitzt gemütlich, hält eine kleine Sanduhr (für Ladezeiten)
  5. `mascot-cheer` – jubelt, Konfetti (für „fertig eingerichtet“)

## 2. Drei Bilder für die Stufenwahl der Ersteinrichtung
Querformat 1536×1024, **nicht freigestellt** (voller Hintergrund im jeweiligen Stil). Das Motiv steht im **oberen
Drittel bis zur Mitte**, das untere Drittel ruhig halten (dort liegt in der App Text darüber, Verlauf nach unten
in die Hintergrundfarbe). Je eine eigene junge erwachsene Figur:
- `level-beginner` – **Einsteiger:** Figur lächelt offen, streckt die Hand zum Betrachter aus („komm, ich zeig’s
  dir“), Seelchen schwebt daneben. Warm, einladend.
- `level-normal` – **Normal:** Figur sitzt entspannt im Schneidersitz auf einem Sitzsack mit Handy, Chatblasen
  (leer, ohne Text) schweben um sie. Locker, vertraut.
- `level-pro` – **Profi:** Figur mit Headset vor mehreren Bildschirmen mit abstrakten Diagrammen und Code-artigen
  Linien (unleserlich, keine echte Schrift), Hand an einer Tastatur, konzentriert-selbstbewusst.

## 3. Bilder für leere Ansichten
Freigestellt, 1024×1024, klein und freundlich, jeweils mit Seelchen:
- `empty-chats` – Seelchen hält eine leere Sprechblase hoch (noch keine Unterhaltung)
- `empty-characters` – Seelchen neben leeren Figurenkarten, die wie Sammelkarten aussehen
- `empty-stories` – Seelchen mit einem aufgeschlagenen, leeren Buch, aus dem Sterne steigen
- `empty-offline` – Seelchen mit einem abgerissenen Kabel / Wolke mit Blitz (keine Verbindung zum Hub)

## 4. App-Zeichen
1024×1024, quadratisch mit abgerundeten Ecken (Radius ca. 22 %), auch in 32×32 noch erkennbar:
- Abstraktes Seelchen-Gesicht (Ohren + Augen) oder ein „O“, das zu einer Seelenflamme wird.
- `icon-glow`: dunkler Grund, leuchtender Violett-Pink-Verlauf. `icon-pop`: rosa Grund, weißes Symbol mit dicker Kontur.

## Benennung und Lieferung
- Dateiname = Motivname + Stil, z. B. `level-beginner-glow.png`, `level-beginner-pop.png`, `mascot-hello-pop.png`.
- Format PNG, sRGB. Nach jedem Motiv kurz notieren, was du für die Konsistenz festgelegt hast
  (Farbcodes, Merkmale der Figuren), und diese Notizen bei den nächsten Bildern einhalten.
