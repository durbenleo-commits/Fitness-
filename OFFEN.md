# Offen

Was noch zu tun oder zu prüfen ist. In einer neuen Sitzung reicht: **„Mach mit OFFEN.md weiter.“**
Erledigtes hier streichen, neue offene Punkte ergänzen.

## Stand

- Nachweis-Pflicht ist eingebaut: Jede Quest und jeder Arena-Treffer braucht Kamera, Kamera-Zeit, Foto der Seite oder
  Samsung Health. Abhaken von Hand und die „+5 / Alle“-Knöpfe in der Arena gibt es nicht mehr.
- Lesen (Buch, Seite, Foto, Buch beendet), Attribut Intelligenz, leichtere Varianten und die Dehn-Routine sind fertig.
- Der Wochen-Boss hat immer eine Schritte-Phase (aus Samsung Health).
- Ohne Samsung Health (Browser-Version oder Sync-Fehler) lässt sich die feste Schritte-Quest nicht erfüllen: kein Tagesbonus,
  keine Serie, Bosse mit Schritte-Phase sind nicht zu besiegen. So gewollt, aber im Blick behalten.
- Pflicht und Extra: 4 feste Pflicht-Quests (Schritte, Liegestütze, Kniebeugen, Unterarmstütz) + Lesen, dazu 4 freiwillige
  Extras. Jede Quest bis 2× (mehr XP, Bonus-Punkt). Bücher mit Cover und Seitenzahl, Dehn-Routine zeigt, was gedehnt wird.
- Getestet: Spiellogik mit `npm test`, Oberfläche nur im Browser (Playwright, Pixel 7, Kamera simuliert).
  Dass die Kamera echt über das Ziel hinaus bis 2× zählt, ist im Browser nicht prüfbar (simulierte Kamera zählt nichts).

## Auf Leos Handy prüfen

Kamera und Health Connect lassen sich nur auf dem echten Handy prüfen.

- **Kamera-Schwellen** für alle Übungen sind nur mit erfundenen Körperpunkten getestet. Besonders unsicher:
  - Schulterdrücken (`press`): Hände über dem Kopf / unter den Schultern.
  - Dehn-Routine: „Seitneigung links/rechts“ (Schulterlinie > 12° geneigt, Hand über dem Kopf) und
    „Ausfallschritt-Dehnung“ (ein Knie < 120°, das andere > 150°). Vorbeuge und „Arme hoch“ ebenso.
  - Leichtere Varianten: Knie-Liegestütze, Australische Klimmzüge, Unterarmstütz auf den Knien, halbe Kniebeugen,
    halbe Bauchpressen, Wandsitzen höher.
  - Kamera-Zeit (Seilspringen): läuft nur, solange Schulter und Hüfte gut zu sehen sind. Beim Springen evtl. zu streng.
- **„pro Arm“** (Bizepsbeugen): Die Kamera zählt nur den Arm, der zur Kamera zeigt, das Ziel ist die Quest-Menge.
  Ausfallschritte („pro Bein“) sind entschieden: Das Kamera-Ziel ist doppelt so hoch (10 pro Bein = 20 gezählte).
- **Health Connect**: Schritte und Läufe liefen schon. Neu und ungetestet sind Radfahren, Schwimmen, Stockwerke und
  Krafttraining (Gerätetraining). Prüfen, ob Samsung Health diese Trainings an Health Connect gibt und ob die Minuten stimmen.
- **Seitenfoto**: Rückkamera im WebView (getUserMedia mit `facingMode: environment`) und der Ersatz über die
  System-Kamera (`<input capture>`) auf dem Handy ausprobieren. Ist das 320 px breite Foto lesbar genug als Nachweis?
- Unterarmstütz und Liegestütze von vorne (Handy vor dem Kopf) auf dem Handy testen.
- **Liegestütze, neu (nur im Browser und mit erfundenen Körperpunkten getestet):**
  - Handy quer (App bleibt hochkant): Die App liest die Lage aus dem Beschleunigungssensor (`src/orientation.ts`) und
    dreht die Körperpunkte vor dem Zählen gerade. Prüfen: Handy quer vor dem Kopf, beide Richtungen, Front- und
    Rückkamera. Zählt es alle Wiederholungen, wechselt „Von vorne / Von der Seite erkannt“ nicht mehr hin und her?
    Liegt das Handy flach, bleibt die letzte Lage. iPhone (Bewegungssensor braucht Erlaubnis) wird übersprungen.
  - Tiefe etwas milder: von der Seite reicht ein Ellbogen unter 110° (vorher 100°), von vorne etwa 110° (0,68 × eigene
    Höhe oben, vorher 0,6). Halbe Wiederholungen zählen weiter nicht, zeigen aber kurz „Zu flach – tiefer runter“.
    Prüfen, ob Leos Wiederholungen jetzt zählen und halbe sicher nicht.
- **Hampelmänner, neu (nur mit erfundenen Körperpunkten getestet):** Die App merkt sich, wie weit Leo die Beine
  öffnet. „Zu“ gilt jetzt auch bei hüftbreitem Stand (unter 70 % der eigenen Öffnung, mindestens 1,1 Schulterbreiten),
  „Auf“ braucht weiter beide Hände über den Schultern und die Füße über 1,4 Schulterbreiten, und die Füße müssen
  mindestens 0,4 Schulterbreiten weiter auseinander sein als zuletzt in der „Zu“-Haltung (Arme wedeln im mittelbreiten
  Stand nach weiten Hampelmännern zählt nicht). Schnelle Hampelmänner
  zählen schon mit einem Bild in der offenen Haltung (mindestens 0,25 s pro Wiederholung), Füße dürfen beim Sprung
  etwas unscharf sein, schnelle Arme werden nicht mehr als Ausreißer zurückgehalten. Nur Arme oder nur Beine zählen
  nicht. Prüfen: Zählt jetzt jede Wiederholung, auch schnell und mit wenig Kraft? Zählt Armewedeln sicher nicht?
- **Beinheben liegend von vorne, neu (nur mit erfundenen Körperpunkten getestet):** Handy vor die Füße auf den Boden
  (etwa 1,5–2 m, leicht erhöht). Gezählt wird, wie weit die Füße über die Hüfte steigen (der tiefere Fuß zählt, ein
  Bein allein reicht nicht), gemessen an Leos eigener höchster Stelle. Leichte Variante: Knie gebeugt, Füße vom Boden.
  Im Stehen oder Sitzen zählt nichts. Von den Füßen aus strenger (Beine kommen auf die Kamera zu, 45° sieht fast wie
  ganz oben aus): die Füße müssen 93 % der eigenen höchsten Stelle erreichen (vom Kopf aus 80 %). Halbe Beinheber
  (40–50°) zählen nach ganzen nicht mehr; macht man von Anfang an nur halbe, misst die App sie an sich selbst (bekannte
  Grenze). Verdecken die hochgestreckten Beine kurz die Hüfte, nimmt die App bis 1,5 s die zuletzt gesehene Hüfthöhe.
  Prüfen: Zählt es zuverlässig, auch mit dem Handy am Kopf? Halbe von den Füßen sicher nicht? Von der Seite wie vorher.
- **Kniebeugen doppelt gezählt, behoben (nur mit erfundenen Körperpunkten getestet):** Ursache war wohl ein kurzer
  Messfehler unten in der Hocke (von der Seite nimmt MediaPipe kurz das verdeckte Bein und schätzt es gestreckt, von vorne
  wirken die Schultern schmaler oder die Hüfte zu hoch). Das zählte schon als „wieder oben“, das echte Aufstehen dann
  noch einmal. Jetzt endet eine Wiederholung erst, wenn Hüfte und Schultern wirklich mindestens halb wieder oben sind
  (gemessen an der Höhe beim letzten Bild oben, so zählt es auch, wenn Leo vor der ersten Kniebeuge nach hinten geht;
  ein Messfehler unten darf bis 2,5 s dauern).
  Gilt auch für Liegestütze, Ausfallschritte, Sprungkniebeugen, Pistol Squats und Split Squats. Prüfen: Jede Kniebeuge
  genau einmal, auch langsam mit Pause unten?
- **Andere Handys und andere Menschen (nur mit erfundenen Körperpunkten getestet):** Glätten und Lernen laufen jetzt nach
  Zeit statt nach Bildern (gleich bei 8–30 Bildern pro Sekunde und bei Rucklern). Kurze Oberschenkel, kurze Arme mit
  breiten Schultern und lange Arme mit schmalen Schultern werden jetzt erkannt (Liegestütze von vorne, Kniebeugen von
  vorne). Getestet mit Kind, groß, ±20 % Beine/Arme/Schultern/Rumpf, nah/fern, gespiegelt, Hoch- und Querformat.
  Prüfen: auf einem zweiten Handy und mit einer anderen Person.
- Neue Frontansichten testen: Kniebeugen, Ausfallschritte, Wandsitzen, Bizepsbeugen, Hockstrecksprünge, Klimmzüge
  (jetzt Kinn über die Stange).
- Hinweise „Dreh dich zur Seite“ / „frontal“ prüfen.
- Quest-Aktualisierung bei Tageswechsel im Hintergrund (resume/focus) auf dem Handy prüfen.
- Kamera-Berechtigung in der Android-App für das Seitenfoto (gleiche Berechtigung wie der Kamera-Zähler).
- **Bis 2×**: Kamera zählt nach dem Ziel weiter („Geschafft! Weiter bis 2× für Bonus-XP“), „Fertig“ übernimmt die Zahl,
  bei 2× schließt der Zähler von selbst. Auch „Mehr machen“ an einer erledigten Quest prüfen (zählt ab dem alten Stand weiter)
  und dass Schließen (X) nach dem Ziel die Quest trotzdem abhakt.
- **Cover-Foto**: Neues Buch mit Cover (Rückkamera, Ersatz über System-Kamera), Cover ändern/entfernen unter „Buch bearbeiten“.
  Erkennt man das Buch auf dem 320-px-Bild in den Werten?
- Letzte Seite eintragen → Frage „Buch als fertig markieren?“ auf dem Handy durchspielen.
- **Erinnerungen (neu, nur mit Tests und im Browser geprüft, Benachrichtigungen selbst gar nicht):** Beim ersten Start fragt
  Android nach der Erlaubnis für Benachrichtigungen. Prüfen: Kommt die Frage? Kommen die Erinnerungen zu den eingestellten
  Zeiten (Standard 12:00, 17:00, 20:30; ein paar Minuten später ist normal, keine exakten Wecker)? Stimmt der Text („Noch offen: …“,
  Serie)? Nach erledigter Pflicht: keine weiteren Erinnerungen heute, schon gezeigte verschwinden. Nach „Erlaubnis verweigern“
  zeigt Einstellungen → Erinnerungen einen Hinweis. Kommen sie auch nach einem Neustart des Handys und an Tagen, an denen
  die App nicht geöffnet wurde? Das Symbol in der Statusleiste (Flamme) ansehen. Bekannte Grenze: Schritte gleichen sich nur bei
  offener App ab, eine Erinnerung kann also noch „Schritte“ nennen. Der APK-Build mit dem neuen Plugin
  (`@capacitor/local-notifications`, Kotlin) lief nur in GitHub Actions, nicht lokal.

## Neu (Calisthenics, leichte Versionen, Animationen, Update-Meldung) – auf dem Handy prüfen

- Kamera-Erkennung der 16 neuen Übungen ist nur mit erfundenen Körperpunkten getestet. Am unsichersten: Handstand an der Wand
  (kopfüber), L-Sitz, Wadenheben, Seitstütz, Superman vs. Hollow Hold, Sprungkniebeugen. Diamant-Liegestütze nur von vorne
  sicher (von der Seite zählt auch eine normale Liegestütze).
- Update-Meldung: „Jetzt laden“ öffnet die APK über `window.open(url, '_system')` – auf dem Handy prüfen.
- Animationen: schwächste sind Bergsteiger, Handstand, Radfahren, Seilspringen, Treppen (leicht), Ausfallschritte (leicht, Hand am Stuhl).

## Entscheidung von Leo nötig: Belohnungen für Level und Werte

Vorschlag (noch nicht gebaut):

- **Level** schaltet frei: schwerere Monster, neue Arena-Hintergründe, Titel unter dem Namen.
- **Disziplin 10**: ein zweiter Tausch-Joker pro Tag.
- **Ausdauer 25**: Bonus-XP für Läufe.
- **Stärke 25**: mehr Elite-Gegner (mehr XP).
- **Intelligenz 10**: weitere Lese-Erfolge.

Leo hat nur „Bonus-XP“ gewählt (gebaut: Ausdauer 25 = +25 % XP auf Läufe). Den Rest erst wieder anbieten, wenn er fragt. Die Regeln gehören dann in `game.ts` / `battle.ts` mit Tests.

## Kleinere Ideen

- Profilfeld `cameraRequired` wird nicht mehr benutzt (Nachweis ist immer Pflicht). Bleibt im Spielstand, schadet nicht.
- Lese-Quest: Die Seitenzahl pro Tag wächst nicht mit dem Level, nur mit der Schwierigkeit (10 Seiten bei „Fortgeschritten“).
