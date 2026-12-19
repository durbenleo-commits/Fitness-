import { useRef, useState } from 'react';
import { OWN_BUILD, checkForUpdate } from '../updateCheck';
import { DIFFICULTY_LABEL, MAX_REMINDER_TIMES, QUEST_POOL, isGameState, readingOn, reminderTimesOf, remindersOn, toDateKey, type Difficulty } from '../game';
import type { Game } from '../store';
import { SCANNABLE, STRETCH } from '../pose';
import { Icon } from './Icons';
import { EquipmentPicker, Segmented } from './ui';

export function SettingsView({ game }: { game: Game }) {
  const { state } = game;
  const profile = state.profile!;
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `questfit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage('Backup gespeichert. Bewahre die Datei gut auf.');
  };

  const importBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!isGameState(parsed)) throw new Error('format');
      if (!confirm('Dein aktueller Fortschritt wird durch das Backup ersetzt. Fortfahren?')) return;
      game.replaceState(parsed);
      setMessage('Backup geladen.');
    } catch {
      setMessage('Diese Datei ist kein Questfit-Backup. Wähle eine Datei, die du über „Backup speichern“ erstellt hast.');
    }
  };

  return (
    <section className="settings">
      <label className="field">
        <span>Name</span>
        <input value={profile.name} maxLength={20} onChange={(e) => game.updateProfile({ name: e.target.value })} />
      </label>

      <fieldset className="field">
        <legend>Schwierigkeit</legend>
        <Segmented
          options={([1, 2, 3] as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY_LABEL[d] }))}
          value={profile.difficulty}
          onChange={(d) => game.updateProfile({ difficulty: d })}
        />
        <small>Gilt ab den Quests von morgen.</small>
      </fieldset>

      <GearSection game={game} />

      <VariantsSection game={game} />

      <ReadingSection game={game} />

      <RemindersSection game={game} />

      <ProofSection />

      <HealthSection game={game} />

      <VersionSection />

      <div className="field">
        <span>Backup</span>
        <p className="small-text">
          Dein Fortschritt ist nur auf diesem Handy gespeichert. Wenn du die Browserdaten löschst, ist er weg. Speichere ab und zu ein Backup.
        </p>
        <div className="row">
          <button className="secondary" onClick={exportBackup}>
            Backup speichern
          </button>
          <button className="secondary" onClick={() => fileRef.current?.click()}>
            Backup laden
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importBackup(f);
            e.target.value = '';
          }}
        />
        {message && (
          <p className="small-text" role="status">
            {message}
          </p>
        )}
      </div>

      <div className="field">
        <span>Neu anfangen</span>
        <button
          className="danger"
          onClick={() => {
            if (confirm('Alle Level, XP, Erfolge und Quests werden gelöscht. Das lässt sich nicht rückgängig machen. Wirklich neu anfangen?'))
              game.resetAll();
          }}
        >
          Fortschritt löschen
        </button>
      </div>
    </section>
  );
}

function HealthSection({ game }: { game: Game }) {
  const { state, health } = game;
  const last = state.health.lastSync ? new Date(state.health.lastSync) : null;

  if (!health.supported) {
    return (
      <div className="field">
        <span>Samsung Health</span>
        <p className="small-text">
          Schritte, Läufe, Radfahren, Schwimmen, Stockwerke und Krafttraining aus Samsung Health kann nur die Android-App lesen, nicht die
          Browser-Version. Lade die neueste APK unter
          „Releases“ im GitHub-Repository herunter und installiere sie. Dein Fortschritt zieht über „Backup speichern“ und „Backup laden“ mit.
        </p>
      </div>
    );
  }

  return (
    <div className="field">
      <span>Samsung Health</span>
      {state.health.connected ? (
        <>
          <p className="small-text">
            Verbunden über Health Connect. Schritte, Läufe, Radfahren, Schwimmen, Stockwerke und Krafttraining haken ihre Quests selbst ab
            und treffen Gegner automatisch.
            {last && ` Zuletzt abgeglichen: ${last.toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`}
          </p>
          <div className="row">
            <button className="secondary" onClick={health.sync} disabled={health.syncing}>
              {health.syncing ? 'Gleiche ab …' : 'Jetzt abgleichen'}
            </button>
            <button className="secondary" onClick={health.disconnect}>
              Trennen
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="small-text">
            Schritte, Läufe, Radfahren, Schwimmen, Stockwerke und Krafttraining zählen nur über Samsung Health. So geht's: Öffne Samsung
            Health, tippe auf ⋮ → Einstellungen → Health Connect und erlaube Samsung Health, Schritte und Training zu teilen. Danach hier
            verbinden und Questfit den Lesezugriff erlauben.
          </p>
          <button className="primary" onClick={health.connect}>
            Mit Health Connect verbinden
          </button>
        </>
      )}
      {health.error && (
        <p className="error" role="alert">
          {health.error}
        </p>
      )}
    </div>
  );
}

function GearSection({ game }: { game: Game }) {
  const profile = game.state.profile!;
  const [applied, setApplied] = useState(false);
  const nothingDoneToday = !game.state.days[toDateKey(new Date())]?.quests.some((q) => q.done);
  return (
    <fieldset className="field">
      <legend>Ausrüstung und Möglichkeiten</legend>
      <p className="small-text">
        Quests, Gegner und Bosse nehmen nur Übungen, die du damit machen kannst. Ohne Ausrüstung bekommst du Übungen mit dem eigenen
        Körpergewicht.
      </p>
      <EquipmentPicker
        equipment={profile.equipment}
        noJumping={profile.noJumping}
        onChange={(equipment, noJumping) => {
          game.updateProfile({ equipment, noJumping });
          setApplied(false);
        }}
      />
      <small>Gilt ab morgen.</small>
      {nothingDoneToday && (
        <button
          className="secondary"
          onClick={() => {
            game.applyToToday();
            setApplied(true);
          }}
          disabled={applied}
        >
          {applied ? 'Heute ist angepasst' : 'Schon heute anwenden'}
        </button>
      )}
    </fieldset>
  );
}

function VariantsSection({ game }: { game: Game }) {
  const profile = game.state.profile!;
  const nothingDoneToday = !game.state.days[toDateKey(new Date())]?.quests.some((q) => q.done);
  return (
    <div className="field">
      <span>Varianten</span>
      <label className="check">
        <input
          type="checkbox"
          checked={!!profile.easyVariants}
          onChange={(e) => {
            game.updateProfile({ easyVariants: e.target.checked });
            game.applyToToday();
          }}
        />
        <span>
          Leichtere Varianten
          <small>
            Zum Beispiel Knie-Liegestütze statt Liegestütze oder Australische Klimmzüge statt Klimmzüge. Für alle, die einfacher einsteigen
            wollen. Menge und XP bleiben gleich, die Kamera prüft die leichtere Ausführung.{' '}
            {nothingDoneToday ? 'Gilt sofort.' : 'Gilt ab morgen, weil heute schon etwas erledigt ist.'}
          </small>
        </span>
      </label>
    </div>
  );
}

function ReadingSection({ game }: { game: Game }) {
  const on = readingOn(game.state.profile);
  return (
    <div className="field">
      <span>Lesen</span>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => game.setReading(e.target.checked)} />
        <span>
          Lesen als tägliche Quest
          <small>Jeden Tag ein paar Seiten. Nachweis ist ein Foto der Seite, bis zu der du gekommen bist. Bringt Intelligenz.</small>
        </span>
      </label>
    </div>
  );
}

/** A free time for "Zeit hinzufügen": an hour after the last one, else the first free full hour from 8:00. */
function nextFreeTime(times: string[]): string {
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const last = times.length ? Number(times[times.length - 1].slice(0, 2)) : 7;
  for (const h of [last + 1, ...Array.from({ length: 16 }, (_, i) => i + 8)]) {
    if (h <= 23 && !times.includes(pad(h))) return pad(h);
  }
  return '07:00';
}

function RemindersSection({ game }: { game: Game }) {
  const profile = game.state.profile;
  const on = remindersOn(profile);
  const times = reminderTimesOf(profile);
  const { permission, setOn, setTimes } = game.reminders;
  // while a time is being edited the rows keep their order; the saved list is sorted on blur
  const [draft, setDraft] = useState<string[] | null>(null);
  const rows = draft ?? times;

  const change = (i: number, value: string) => {
    const next = rows.map((t, j) => (j === i ? value : t));
    setDraft(next);
    setTimes(next);
  };

  return (
    <div className="field reminders">
      <span>Erinnerungen</span>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span>
          Erinnern, wenn Pflicht-Quests offen sind
          <small>Kommt nur, wenn deine Pflicht noch nicht erledigt ist.</small>
        </span>
      </label>
      {on && (
        <>
          <ul className="reminder-times">
            {rows.map((t, i) => (
              <li key={i}>
                <input
                  type="time"
                  value={t}
                  aria-label={`Erinnerung ${i + 1}`}
                  onChange={(e) => change(i, e.target.value)}
                  onBlur={() => setDraft(null)}
                />
                <button
                  type="button"
                  className="icon-link"
                  aria-label={`Erinnerung um ${t} entfernen`}
                  onClick={() => {
                    setDraft(null);
                    setTimes(rows.filter((_, j) => j !== i));
                  }}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
          {times.length === 0 && <p className="small-text">Keine Zeit eingestellt, also auch keine Erinnerung.</p>}
          <button
            type="button"
            className="secondary"
            disabled={times.length >= MAX_REMINDER_TIMES}
            onClick={() => {
              setDraft(null);
              setTimes([...times, nextFreeTime(times)]);
            }}
          >
            {times.length >= MAX_REMINDER_TIMES ? `Höchstens ${MAX_REMINDER_TIMES} Zeiten` : 'Zeit hinzufügen'}
          </button>
          {permission === 'denied' && (
            <p className="error" role="alert">
              Benachrichtigungen sind blockiert. Erlaube sie in den Android-Einstellungen unter Apps → Questfit → Benachrichtigungen.
            </p>
          )}
          {permission === 'unsupported' && <p className="small-text">Erinnerungen kommen nur in der Android-App, nicht in der Browser-Version.</p>}
        </>
      )}
    </div>
  );
}

/** How each kind of quest is proven. Proof is always required. */
function ProofSection() {
  const names = (ids: string[]) =>
    ids
      .map((id) => QUEST_POOL.find((q) => q.id === id)?.title)
      .filter(Boolean)
      .join(', ');
  const camera = names(Object.keys(SCANNABLE).filter((id) => id !== STRETCH));
  return (
    <div className="field">
      <span>Nachweise</span>
      <p className="small-text">Jede Quest und jeder Treffer in der Arena braucht einen Nachweis. Abhaken von Hand gibt es nicht.</p>
      <ul className="proof-list">
        <li>
          <Icon name="camera" size={20} />
          <span>
            <strong>Kamera zählt</strong>
            {camera}.
          </span>
        </li>
        <li>
          <Icon name="camera" size={20} />
          <span>
            <strong>Dehn-Routine</strong>
            Dehnen, Dehnen mit Band, Mobilisation und Hüftöffner: fünf Dehnungen, jede 30 Sekunden vor der Kamera halten.
          </span>
        </li>
        <li>
          <Icon name="timer" size={20} />
          <span>
            <strong>Kamera-Zeit</strong>
            Seilspringen und eigene Quests: Die Zeit läuft nur, solange du im Bild bist.
          </span>
        </li>
        <li>
          <Icon name="heart" size={20} />
          <span>
            <strong>Samsung Health</strong>
            Schritte, Laufen, Radfahren, Schwimmen, Treppen und Gerätetraining.
          </span>
        </li>
        <li>
          <Icon name="book" size={20} />
          <span>
            <strong>Foto der Seite</strong>
            Lesen: die Seite fotografieren, bis zu der du gekommen bist.
          </span>
        </li>
      </ul>
      <p className="small-text">Die Kamerabilder bleiben auf dem Handy und werden nirgends gespeichert. Nur das letzte Seitenfoto pro Buch wird klein gespeichert.</p>
    </div>
  );
}

function VersionSection() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setResult(null);
    const r = await checkForUpdate('manual');
    setBusy(false);
    if (!r) setResult('Du hast die neueste Version.');
    else if (r.kind === 'current') setResult('Du hast die neueste Version.');
    else if (r.kind === 'newer') setResult(`Questfit ${r.release.build} ist verfügbar.`);
    else setResult(`Keine Verbindung zu GitHub${r.status ? ` (Fehler ${r.status})` : ''}.`);
  };

  return (
    <div className="field">
      <span>App-Version</span>
      <p className="small-text">{OWN_BUILD > 0 ? `Questfit ${OWN_BUILD}` : 'Browser-Version'}</p>
      {OWN_BUILD > 0 && (
        <>
          <div className="row">
            <button className="secondary" onClick={run} disabled={busy}>
              {busy ? 'Suche …' : 'Nach Updates suchen'}
            </button>
          </div>
          {result && (
            <p className="small-text" role="status">
              {result}
            </p>
          )}
        </>
      )}
    </div>
  );
}
