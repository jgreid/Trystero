// The playtest feedback page (`?feedback`): reads what testers said about
// their hands from the Worker (GET /admin/feedback, which needs ADMIN_TOKEN)
// and shows it in aggregate: thumbs per game, per table make-up (which bots
// were playing), and the notes, newest first. "Copy summary" puts the whole
// read on the clipboard as one page of text (feedbackDigest), to paste into a
// message or a document; CSV download for a spreadsheet; "clear" empties the
// store after a round of testing. Under them, the error reports browsers sent
// by themselves (GET /admin/errors), one row a distinct break.
//
// For the person running the deployment, not for players: nothing links here.
// The token is typed once per tab and kept in sessionStorage only. A lazy
// chunk, off every player's path.

import { useState, type FormEvent } from 'react';
import { GAMES } from '../games/index.js';
import type { FeedbackEntry, FeedbackGroup, FeedbackSummary } from '../wire/feedback.js';
import { feedbackDigest, tableOf, tallyAnswers } from '../wire/feedback.js';
import { betaQuestionText } from './data/beta.js';
import type { ErrorGroup } from '../wire/errorReport.js';
import { effectiveLobbyUrl } from './data/buildConfig.js';
import { normalizeLobbyBase } from './data/lobby.js';
import { loadState } from './data/persistence.js';

const TOKEN_KEY = 'trystero:admin-token';

/** GET /admin/errors: the distinct breaks browsers reported (src/wire/errorReport.ts), most recent first. */
interface Breaks {
  readonly total: number;
  readonly groups: readonly ErrorGroup[];
}

interface Loaded {
  readonly summary: FeedbackSummary;
  readonly entries: readonly FeedbackEntry[];
}

const gameName = (id: string): string => (GAMES as Readonly<Record<string, { readonly name: string } | undefined>>)[id]?.name ?? id;

const pct = (g: { up: number; down: number }): string =>
  g.up + g.down === 0 ? '–' : `${Math.round((100 * g.up) / (g.up + g.down))}%`;

function savedToken(): string {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function FeedbackAdmin({ onLeave }: { readonly onLeave: () => void }) {
  const [lobby, setLobby] = useState(() => effectiveLobbyUrl(loadState()?.settings.lobbyUrl ?? ''));
  const [token, setToken] = useState(savedToken);
  const [data, setData] = useState<Loaded | null>(null);
  const [breaks, setBreaks] = useState<Breaks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');

  const call = async (method: 'GET' | 'DELETE', query = '', route: 'feedback' | 'errors' = 'feedback'): Promise<Response | null> => {
    const base = normalizeLobbyBase(lobby);
    if (base === null) {
      setError('Enter the Worker address (the lobby URL).');
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/admin/${route}${query}`, {
        method,
        headers: { Authorization: `Bearer ${token.trim()}` },
      });
      if (res.status === 401) setError('That token was refused.');
      else if (res.status === 404) setError('This Worker has no feedback route: ADMIN_TOKEN is not set, or it predates feedback.');
      else if (!res.ok) setError(`The Worker answered ${res.status}.`);
      return res.ok ? res : null;
    } catch {
      setError("Couldn't reach the Worker.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const load = async (e?: FormEvent) => {
    e?.preventDefault();
    try {
      window.sessionStorage.setItem(TOKEN_KEY, token.trim());
    } catch {
      /* storage blocked: keep it for this render only */
    }
    const res = await call('GET');
    if (res === null) return;
    setData((await res.json()) as Loaded);
    setCopied('no');
    // The error reports ride on the same page. A Worker from before them answers 404: say nothing of it.
    const errors = await call('GET', '', 'errors');
    setBreaks(errors !== null ? ((await errors.json()) as Breaks) : null);
    setError(null);
  };

  const copySummary = async () => {
    if (data === null) return;
    try {
      await navigator.clipboard.writeText(feedbackDigest(data.entries, { gameName, question: betaQuestionText }));
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  const clearBreaks = async () => {
    if (!window.confirm('Delete every error report?')) return;
    if ((await call('DELETE', '', 'errors')) !== null) await load();
  };

  const downloadCsv = async () => {
    const res = await call('GET', '?format=csv');
    if (res === null) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `trystero-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clear = async () => {
    if (!window.confirm('Delete every feedback entry? Download the CSV first if you want to keep it.')) return;
    if ((await call('DELETE')) !== null) await load();
  };

  const asked = data === null ? [] : tallyAnswers(data.entries);
  const notes = data === null ? [] : [...data.entries].filter((e) => e.comment !== undefined).reverse();

  return (
    <div className="min-h-screen px-4 py-6 font-sans" style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl" style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>
            Playtest feedback
          </h1>
          <button type="button" onClick={onLeave} className="min-h-11 rounded-sm border px-3 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}>
            back to the table
          </button>
        </div>

        <form onSubmit={(e) => void load(e)} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-1 flex-col gap-1" style={{ color: 'var(--t-text-muted)' }}>
            Worker
            <input value={lobby} onChange={(e) => setLobby(e.target.value)} placeholder="https://trystero.example.workers.dev" className="min-h-10 rounded-sm border px-2" style={inputStyle} />
          </label>
          <label className="flex flex-1 flex-col gap-1" style={{ color: 'var(--t-text-muted)' }}>
            Admin token
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" className="min-h-10 rounded-sm border px-2" style={inputStyle} />
          </label>
          <button type="submit" disabled={busy || token.trim() === ''} className="min-h-10 rounded-sm border px-4 text-xs font-semibold uppercase tracking-widest disabled:opacity-40" style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)' }}>
            {data === null ? 'load' : 'refresh'}
          </button>
        </form>

        {error !== null && (
          <p role="alert" className="text-sm" style={{ color: 'var(--t-red)' }}>
            {error}
          </p>
        )}

        {data !== null && (
          <>
            <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>
              {data.summary.total.up + data.summary.total.down} vote{data.summary.total.up + data.summary.total.down === 1 ? '' : 's'} from {data.summary.total.testers} tester
              {data.summary.total.testers === 1 ? '' : 's'}: {data.summary.total.up} 👍, {data.summary.total.down} 👎 ({pct(data.summary.total)} liked),{' '}
              {data.summary.total.comments} with a note.
            </p>
            <GroupTable title="By game" rows={data.summary.byGame} />
            <GroupTable title="By game and table (who was playing)" rows={data.summary.byTable} withTable />
            {asked.length > 0 && (
              <section>
                <h2 className="mb-2 text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
                  Beta questions
                </h2>
                <ul className="flex flex-col gap-1 text-sm">
                  {asked.map((q) => (
                    <li key={`${q.game}:${q.question}`}>
                      <span style={{ color: 'var(--t-text-muted)' }}>{gameName(q.game)} · </span>
                      {betaQuestionText(q.game, q.question)}{' '}
                      <strong>{q.answers.map(([a, c]) => `${a} ${c}`).join(' · ')}</strong>
                      <span style={{ color: 'var(--t-text-muted)' }}> ({q.testers} tester{q.testers === 1 ? '' : 's'})</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2 className="mb-2 text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
                Notes, newest first
              </h2>
              {notes.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>No notes yet.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {notes.map((e) => (
                    <li key={e.id} className="rounded-sm border p-2" style={{ borderColor: 'var(--t-border-soft)' }}>
                      <div className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                        {e.verdict === 'up' ? '👍' : e.verdict === 'down' ? '👎' : '·'} {gameName(e.game)} · {e.kind}
                        {e.hand !== undefined ? ` ${e.hand}` : ''} · {tableOf(e)} · {e.name ?? e.tester ?? 'anonymous'} ·{' '}
                        {new Date(e.ts).toLocaleString()}
                      </div>
                      <div>{e.comment}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {breaks !== null && (
              <section>
                <h2 className="mb-2 text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
                  Error reports: {breaks.total} from {breaks.groups.length} distinct break{breaks.groups.length === 1 ? '' : 's'}, latest first
                </h2>
                {breaks.groups.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>Nothing has broken.</p>
                ) : (
                  <ul className="flex flex-col gap-2 text-sm">
                    {breaks.groups.map((g) => (
                      <li key={g.key} className="rounded-sm border p-2" style={{ borderColor: 'var(--t-border-soft)' }}>
                        <div className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                          {g.count}× · {g.report.kind} · {g.report.build} · {g.report.where}
                          {g.report.game !== undefined ? ` · ${gameName(g.report.game)}` : ''}
                          {g.report.screen !== undefined ? ` · ${g.report.screen}` : ''} · first {new Date(g.first).toLocaleString()} · last{' '}
                          {new Date(g.last).toLocaleString()}
                        </div>
                        <div>{g.report.message}</div>
                        <details className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                          <summary>stack and browser</summary>
                          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{[g.report.stack ?? '(no stack)', g.report.ua ?? ''].join('\n')}</pre>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void copySummary()} disabled={busy} className="min-h-11 rounded-sm border px-4 text-xs font-semibold uppercase tracking-widest" style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)' }}>
                copy summary
              </button>
              <button type="button" onClick={() => void downloadCsv()} disabled={busy} className="min-h-11 rounded-sm border px-4 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)' }}>
                download CSV
              </button>
              <button type="button" onClick={() => void clear()} disabled={busy} className="min-h-11 rounded-sm border px-4 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}>
                clear all
              </button>
              {breaks !== null && breaks.groups.length > 0 && (
                <button type="button" onClick={() => void clearBreaks()} disabled={busy} className="min-h-11 rounded-sm border px-4 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}>
                  clear error reports
                </button>
              )}
              <span role="status" className="text-sm" style={{ color: 'var(--t-text-muted)' }}>
                {copied === 'yes' ? 'Copied: paste it anywhere.' : copied === 'failed' ? "The browser wouldn't copy. Download the CSV instead." : ''}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const inputStyle = { background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' } as const;

function GroupTable({ title, rows, withTable = false }: { readonly title: string; readonly rows: readonly FeedbackGroup[]; readonly withTable?: boolean }) {
  return (
    <section>
      <h2 className="mb-2 text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>No feedback yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead style={{ color: 'var(--t-text-muted)' }}>
            <tr>
              <th className="py-1 font-normal">Game</th>
              {withTable && <th className="py-1 font-normal">Table</th>}
              <th className="py-1 text-right font-normal">👍</th>
              <th className="py-1 text-right font-normal">👎</th>
              <th className="py-1 text-right font-normal">liked</th>
              <th className="py-1 text-right font-normal">notes</th>
              <th className="py-1 text-right font-normal">testers</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={`${g.game}\n${g.table ?? ''}`} className="border-t" style={{ borderColor: 'var(--t-border-soft)' }}>
                <td className="py-1">{gameName(g.game)}</td>
                {withTable && <td className="py-1 text-xs">{g.table}</td>}
                <td className="py-1 text-right">{g.up}</td>
                <td className="py-1 text-right">{g.down}</td>
                <td className="py-1 text-right">{pct(g)}</td>
                <td className="py-1 text-right">{g.comments}</td>
                <td className="py-1 text-right">{g.testers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
