// The Save tab: save everything this browser remembers as a file or a code,
// restore it here or on another device, and ask the browser not to clear it
// (data/backup.ts). Its own chunk: the last tab a player opens.

import { useEffect, useRef, useState } from 'react';
import {
  BACKUP_ERROR_TEXT,
  applyBackup,
  askToKeep,
  backupFileName,
  backupToCode,
  collectBackup,
  keeping,
  readBackup,
  summarizeBackup,
  type Backup,
  type BackupError,
  type Keeping,
} from '../../data/backup.js';
import { BUILD } from '../../data/diagnostics.js';
import { REPO_URL } from '../../data/reportProblem.js';
import { copyText } from '../../data/share.js';
import { gameById } from '../../../games/index.js';
import { Row } from './primitives.js';

const BUTTON = 'min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest';
const buttonStyle = {
  color: 'var(--t-gold-bright)',
  borderColor: 'var(--t-gold)',
  fontFamily: 'Outfit, sans-serif',
  letterSpacing: '0.08em',
} as const;
const NOTE = 'text-sm leading-snug';
const noteStyle = { color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' } as const;

function store(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What a save holds, in a sentence. */
export function describeBackup(backup: Backup): string {
  const s = summarizeBackup(backup);
  const holds = [
    ...(s.matchGame !== null ? [`a match of ${gameById(s.matchGame)?.name ?? s.matchGame} in progress`] : []),
    ...(s.dailyDays > 0 ? [plural(s.dailyDays, 'daily board', 'daily boards')] : []),
    ...(s.dispatchDays > 0 ? [plural(s.dispatchDays, 'daily dispatch', 'daily dispatches')] : []),
    ...(s.handDays > 0 ? [plural(s.handDays, 'daily hand', 'daily hands')] : []),
  ];
  const from = `${s.savedDay !== '' ? `Saved ${s.savedDay}` : 'A save'}${s.version !== '' ? ` by Trystero ${s.version}` : ''}`;
  return `${from}: settings and records${holds.length > 0 ? `, ${holds.join(', ')}` : ''}.`;
}

export function ProgressTab({ reload = () => window.location.reload() }: { readonly reload?: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Backup | null>(null);
  const [error, setError] = useState<BackupError | null>(null);
  const [kept, setKept] = useState<Keeping>('unknown');
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void keeping().then((k) => live && setKept(k));
    return () => {
      live = false;
    };
  }, []);

  const current = (): Backup | null => {
    const s = store();
    return s === null ? null : collectBackup(s, new Date(), BUILD.version);
  };

  const saveFile = () => {
    const backup = current();
    if (backup === null) return setSaid('This browser is not letting the page read its storage.');
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName(backup);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaid(`Saved as ${backupFileName(backup)}, in your downloads.`);
  };

  const copyCode = async () => {
    const backup = current();
    if (backup === null) return setSaid('This browser is not letting the page read its storage.');
    const text = await backupToCode(backup);
    if (await copyText(text)) {
      setSaid('Code copied. Paste it somewhere safe, or into this page on another device.');
    } else {
      // No clipboard (plain http, a locked-down webview): show it to be copied by hand.
      setCode(text);
      setSaid('This browser blocked the clipboard: select the code below and copy it.');
    }
  };

  const read = async (text: string) => {
    const result = await readBackup(text);
    if (typeof result === 'string') {
      setFound(null);
      setError(result);
    } else {
      setError(null);
      setFound(result);
    }
  };

  const restore = () => {
    const s = store();
    if (found === null || s === null) return;
    try {
      applyBackup(s, found);
      // Until the page is gone a bot's next card would save the old match back over the restored one:
      // write the save again as the page leaves, after anything else has had its say.
      window.addEventListener('pagehide', () => applyBackup(s, found));
    } catch {
      setSaid('This browser would not store the save (its storage is full or blocked).');
      return;
    }
    reload();
  };

  return (
    <div className="flex flex-col gap-4">
      <Row
        label="Save"
        hint="Everything this browser remembers: settings, the match in progress, your records, daily results and streaks. Keep the file, or paste the code on another device."
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} style={buttonStyle} onClick={saveFile}>
            Save a file
          </button>
          <button type="button" className={BUTTON} style={buttonStyle} onClick={() => void copyCode()}>
            Copy a code
          </button>
        </div>
      </Row>
      {said !== null && (
        <p role="status" className={NOTE} style={noteStyle}>
          {said}
        </p>
      )}

      <Row label="Restore">
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="A save code"
            placeholder="Paste a code here"
            rows={2}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setFound(null);
              setError(null);
            }}
            className="w-full rounded-sm border bg-transparent p-2 text-sm"
            style={{ color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'ui-monospace, monospace' }}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BUTTON}
              style={{ ...buttonStyle, opacity: code.trim() === '' ? 0.5 : 1 }}
              disabled={code.trim() === ''}
              onClick={() => void read(code)}
            >
              Read the code
            </button>
            <button type="button" className={BUTTON} style={buttonStyle} onClick={() => file.current?.click()}>
              Choose a file
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              aria-label="A save file"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void f.text().then(read, () => setError('not-a-backup'));
              }}
            />
          </div>
        </div>
      </Row>
      {error !== null && (
        <p role="alert" className={NOTE} style={noteStyle}>
          {BACKUP_ERROR_TEXT[error]}
        </p>
      )}
      {found !== null && (
        <div role="group" aria-label="Restore this save" className="flex flex-col gap-2 rounded-sm border p-3" style={{ borderColor: 'var(--t-gold)' }}>
          <p className={NOTE} style={noteStyle}>
            {describeBackup(found)} Restoring replaces what this browser holds now, then reloads the page.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} style={buttonStyle} onClick={restore}>
              Restore it
            </button>
            <button
              type="button"
              className={BUTTON}
              style={{ ...buttonStyle, color: 'var(--t-text-3)', borderColor: 'var(--t-border-mid)' }}
              onClick={() => setFound(null)}
            >
              Leave it
            </button>
          </div>
        </div>
      )}

      {kept !== 'unknown' && (
        <Row
          label="This browser"
          hint={
            kept === 'kept'
              ? 'This browser has agreed to keep your progress until you clear it yourself.'
              : 'A browser may clear a site it has not seen for a while (Safari after seven days, unless the page is on your Home Screen). A saved file or code is the sure way.'
          }
        >
          {kept === 'kept' ? (
            <span className={NOTE} style={noteStyle}>
              Keeping your progress
            </span>
          ) : (
            <button type="button" className={BUTTON} style={buttonStyle} onClick={() => void askToKeep().then(setKept)}>
              Ask it to keep my progress
            </button>
          )}
        </Row>
      )}
      {/* The short privacy note (4.8); docs/PRIVACY.md is the whole of it. */}
      <Row label="Privacy">
        <p className={`m-0 ${NOTE}`} style={noteStyle}>
          No account, no ads, no tracking. Your progress lives in this browser. A friends’ table, a daily friends board (your result and how you played it), a note you choose to send and a Claude
          switch you turn on send what they need. Nothing else about your play leaves this browser.{' '}
          <a href={`${REPO_URL}/blob/main/docs/PRIVACY.md`} target="_blank" rel="noreferrer" style={{ color: 'var(--t-gold-bright)', textDecoration: 'underline' }}>
            The whole note
          </a>
          {' · '}
          <a href="?help" style={{ color: 'var(--t-gold-bright)', textDecoration: 'underline' }}>
            Help
          </a>
        </p>
      </Row>
    </div>
  );
}
