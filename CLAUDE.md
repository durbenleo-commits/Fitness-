# CLAUDE.md

Fitness-App als Videospiel: „Questfit“. Besitzer: Leo (GitHub `durbenleo-commits`, Repo `Fitness-`, öffentlich).
Leo schreibt Deutsch. App-Texte sind Deutsch; Code, Kommentare und Commits auf Englisch.

## Was die App ist

- Tägliche Sport-Quests mit XP, Level, Rängen, Serie und Saison (30/66/90 Tage).
- Jeden Tag 4 feste Pflicht-Quests: Schritte, Liegestütze, Kniebeugen, Unterarmstütz, dazu „Lesen“ (abschaltbar) und
  tägliche eigene Quests. Nur die Pflicht zählt für Tagesbonus und Serie.
- Dazu 4 wechselnde Extra-Quests (freiwillig, mehr XP und Attributpunkte); der Tausch-Joker gilt nur für offene Extras.
  Alte Tage ohne Extras zählen weiter komplett als Pflicht.
- Jede Quest geht bis 2×: mehr XP (bis doppelt) und bei 2× ein Bonus-Attributpunkt. Die Kamera zählt über das Ziel
  hinaus bis 2×, Samsung Health und Lesen zählen automatisch mit. Erledigte Quests: „Mehr machen“ oder „Zurücknehmen“.
- Heute: Pflicht und Extra lassen sich einklappen (Kopf zeigt weiter z. B. „3/5“; Pflicht offen, Extra zu, pro Gerät
  gemerkt). Antippen einer offenen Quest öffnet ihr Menü (`views/QuestMenu.tsx`): Menge, Nachweis, Normal/Leichter,
  Anleitung zum Aufklappen und „Starten“. Arena-Angriffe öffnen dasselbe Menü („Angreifen“).
- Arena: bis zu 3 Gegner pro Tag, Wochen-Boss (Mo–So, 3–4 Phasen, immer mit einer Schritte-Phase). Treffer = per Kamera
  gezählte Wiederholungen/Zeit oder Daten aus Samsung Health.
- Erfolge (Bronze/Silber/Gold), Werte mit Klasse (Krieger, Läufer, …) und Vergleich 7 Tage / seit Tag 1.
- Ausrüstung und Möglichkeiten (Hanteln, Schwimmbad, „keine Sprungübungen“ …) steuern, welche Übungen kommen.
- Schwere Extra-Übungen sind gesperrt, bis beides erfüllt ist: Spieler-Level (`EXERCISE_MIN_LEVEL` in game.ts) und
  Meisterschaft (`src/mastery.ts`: jede erledigte Quest = 1 Punkt pro Übung, leicht 0,5; Stufe 1/2/3 ab 3/10/25;
  `PREREQUISITES`, z. B. Dips: Liegestütze Stufe 2). Gilt für Extras, Joker und Arena, nie für Pflicht und eigene Quests.
  Today zeigt einmal „Neu freigeschaltet“ (`seenUnlocks`). Trainingsziel (`Profile.trainingGoal`, Meisterschaft „Als Ziel“) legt
  bis zu 2 fehlende Vorstufen in die Extras neuer Tage.
- Kamera-Zähler (MediaPipe Pose, läuft nur auf dem Handy; die meisten Übungen gehen von der Seite und von vorne, die App sagt, wenn die Ansicht nicht passt) und Samsung Health über Health Connect (Schritte, Läufe,
  Radfahren, Schwimmen, Stockwerke, Krafttraining).
- **Nachweis-Pflicht:** Jede Quest und jeder Arena-Treffer braucht einen Nachweis (`proof.ts`): Kamera zählt (Wiederholungen,
  Halten), Dehn-Routine (5 Dehnungen à 30 s vor der Kamera, zeigt, was gedehnt wird), Kamera-Zeit (Zeit läuft nur, solange man im Bild ist),
  Samsung Health (hakt automatisch ab) oder Foto der Seite (Lesen). Kein Abhaken von Hand.
- Lesen als feste Tagesquest (abschaltbar): Buch anlegen (optional mit Cover-Foto und Seitenzahl, Fortschritt in %),
  Seite mit Foto eintragen, letzte Seite gespeichert, Buch bearbeiten, Buch beenden (auf der letzten Seite fragt die App).
  Bringt das Attribut Intelligenz (Klasse „Gelehrter“).
- Leichtere Varianten (Knie-Liegestütze, Australische Klimmzüge …) über `Profile.easyVariants`; die Kamera prüft dann die
  leichtere Ausführung.
- Offene Punkte und nächste Schritte stehen in `OFFEN.md`.

## Technik

- React 18 + TypeScript + Vite, PWA (`vite-plugin-pwa`).
- Android-App über Capacitor 8 (`android/`), Plugin `@capgo/capacitor-health` für Health Connect.
- Pose-Erkennung: `@mediapipe/tasks-vision`. Das Modell liegt in `public/models/`, die WebAssembly-Dateien
  kopiert `scripts/copy-mediapipe.mjs` vor jedem Build nach `public/mediapipe/` (nicht im Repo).
- Kein Server. Spielstand im Browser-Speicher unter `questfit.state.v1`, Backup als JSON-Datei.

## Wie Leo die App bekommt

- Jeder Push auf `main` startet den Workflow „Android APK“: Tests, Build, signierte APK, Release „Questfit N“.
- Leo installiert über `https://github.com/durbenleo-commits/Fitness-/releases/latest` (Update über die alte App).
- „Deploy to GitHub Pages“ läuft nur von Hand: Das Repo ist öffentlich, Pages ist aus.
- Die App prüft beim Start auf neue Releases; „[pflicht]“ in der Commit-Nachricht macht das Update zur Pflicht.
- Erst sagen, dass eine neue Version da ist, wenn der Release wirklich existiert (Actions/Releases prüfen).

## Befehle

```bash
npm install          # einmalig
npm run dev          # Vorschau im Browser, http://localhost:5173
npm test             # Spiellogik-Tests (vitest)
npm run build        # Typprüfung + Build nach dist/
npx cap sync android # nur für lokale Android-Builds (braucht Android Studio)
```

Vor jedem Push: `npm test` und `npm run build` müssen grün sein.

## Aufbau

```
src/mastery.ts       Meisterschaft: Punkte, Stufen, Voraussetzungen, Weg zum Trainingsziel (rein, getestet)
src/game.ts          Spielregeln: Quests, Level, Serie, Saison, Ausrüstung, Varianten, Spielstand-Migration (normalize)
src/proof.ts         Welcher Nachweis gilt für welche Quest / Arena-Phase (Kamera, Kamera-Zeit, Samsung Health, Foto)
src/reading.ts       Bücher, Seiten pro Tag, Lese-Quest (nur über logPages mit Foto)
src/battle.ts        Gegner, Bosse, Wellen, Schaden, Sieg
src/pose.ts          Wiederholungen, Halten, Dehn-Routine und Kamera-Zeit aus Körperpunkten (rein, getestet)
src/achievements.ts  Erfolge
src/store.ts         React-State, Speichern, Health-Connect-Abgleich
src/health.ts        Brücke zu Health Connect (nur Android)
src/views/           Bildschirme: Today, Arena, Stats, Achievements, Settings, Scanner, Reading, Onboarding, ui
src/App.tsx          Tabs Heute / Arena / Menü. Menü (views/Hub.tsx) öffnet Unterseiten per history.pushState
                     (Zurück-Knopf oben, Browser-Zurück und Android-Zurück über @capacitor/app führen zurück zum Menü)
src/views/Hub.tsx    Menü: gruppierte Zeilen mit Kurzinfo (Meisterschaft, Erfolge, Werte, Quests & Übungen, Lesen, Einstellungen)
src/views/Mastery.tsx  Meisterschaft: Trainingsziel, Wege (SKILL_PATHS in mastery.ts) Stufe für Stufe, „Als Ziel“
src/views/Exercises.tsx  Quests & Übungen: Pflicht-Liste, Extras an/aus (mit Anleitung), eigene Quests
src/views/NavBar.tsx   Leiste einer Unterseite: Zurück + kleiner Titel beim Scrollen
src/views/QuestMenu.tsx  Menü hinter Quest / Arena-Angriff: Nachweis, Ausführung, Anleitung, Starten
src/views/Reading.tsx  Lese-Sheet: Buch anlegen (mit Cover-Foto und Seitenzahl), „Buch bearbeiten“, Seite + Foto eintragen, Buch beenden
src/views/Icons.tsx  Linien-Icons und 3D-Abzeichen
src/views/Sprites.tsx  die 14 Monster als SVG
src/styles.css       Design („Clay Arena“), Farben als CSS-Variablen in :root
*.test.ts            Tests neben dem Code
android/             Capacitor-Projekt; android/app/questfit.keystore = Signaturschlüssel
.github/workflows/   android.yml (APK), deploy.yml (Pages, manuell)
```

## Regeln

- **Spielstand nie kaputt machen.** Neue Felder nur mit Standardwert in `normalize()` (game.ts) einführen.
  Alte Spielstände müssen weiter laden.
- **Signaturschlüssel nie ändern** (`android/app/questfit.keystore`, Passwörter in `android/app/build.gradle`).
  Sonst lässt sich die App nicht mehr über die alte installieren und Leo verliert seinen Fortschritt.
- **Keine Emojis in der Oberfläche.** Icons aus `Icons.tsx`, Monster aus `Sprites.tsx`.
- **Kein Nachbau von Life Reset** (Look, Farben, Schrift, Bilder, Texte). Ideen ja, Kopie nein.
- **Ehrlich sagen, was getestet ist.** Kamera und Health Connect lassen sich nur auf Leos Handy prüfen. Dann
  „nur im Browser getestet“ schreiben. UI-Änderungen mit Playwright-Screenshots (Pixel 7) prüfen.
- **Design erst zeigen.** Bei größeren Design-Änderungen Leo vorher Screenshots schicken.
- Spiellogik gehört in `game.ts` / `battle.ts` / `pose.ts` und bekommt Tests. Die Views zeigen nur an.

## Arbeiten am Handy und am PC

- **Handy:** Claude-App → Code → Repo `durbenleo-commits/Fitness-` wählen. Die Sitzung läuft in der Cloud,
  pusht auf `main`, GitHub baut die APK.
- **PC (Browser):** genauso über claude.ai/code.
- **PC (lokal):** Ordner `C:\Users\durbe\Documents\Fitness-`. Einmalig `git clone` und `npm install`, dann
  `npm run dev`. Vor dem Arbeiten immer `git pull`, damit Handy- und PC-Stand gleich sind.

## Arbeitsweise und Modell-Wahl

Leo will Tokens sparen (Dezember 2026: das 5-Stunden-Limit war nach einem Abend mit vielen Agenten voll).

- **Selbst arbeiten ist der Normalfall.** Kleine und mittlere Aufgaben macht der Haupt-Chat direkt.
- **Sub-Agenten nur, wenn Leo es verlangt** oder eine Aufgabe wirklich groß ist (z. B. ein ganzes neues
  System). Jeder Agent liest das Projekt neu ein und kostet viel.
- **Kein eigener Prüf-Agent für jede Änderung.** `npm test` und `npm run build` reichen. Ein zweiter
  Prüfer nur bei riskanten Änderungen am Spielstand oder an der Zählung, und nur nach Rückfrage.
- **Große Dateien nicht ganz lesen.** `src/pose.ts` und `src/pose.test.ts` haben über 1.000 Zeilen:
  mit `grep` die Stelle suchen und nur den Abschnitt lesen. Videos nicht mehrfach in Bilder zerlegen.
- **Tests gezielt.** Erst nur die betroffene Testdatei (`npx vitest run src/pose.test.ts`), die ganze
  Suite einmal vor dem Push.
- **Modell:** Wenn doch ein Agent nötig ist, zuerst Sonnet 5.5; Opus 5.5 nur für schwere Fehler.
  Kein Fable, wenn es extra kostet.
- **Melden:** Leo kurz sagen, was gemacht und was getestet wurde.
