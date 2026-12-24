// Friends boards on the daily pages (src/wire/dailyLeague.ts; the Bridge board
// by default, a daily hand of Hearts or Spades with `source` and `words`): start a
// board and send its link, join one from a link, and see how your friends did
// on today's deal and this week. A lazy chunk of its own, off the table's path.
//
// Two places. `peek` sits above the table before you have played: a join card
// when you arrived from an invite, else one quiet line per board naming who
// has played today (names only, never scores: the board itself withholds
// them until you've played). `full` sits on the result card: today's results
// best first, the week's table, who is still to play, and the invite link.
// Nothing here nags: no counts of days missed, no reminders.

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { CopyButton } from './CopyButton.js';
import { impsText } from '../data/dailyBoard.js';
import type { DailyResult } from '../data/dailyBoard.js';
import {
  boardName,
  fetchStandings,
  forgetBoard,
  inviteUrl,
  joinedBoards,
  rememberBoard,
  setBoardName,
  startBoard,
  syncResults,
  type BoardSource,
  type JoinedBoard,
} from '../data/dailyLeague.js';
import { cleanName, type LeagueGame, type LeagueStandings, type TodayRow, type WeekRow } from '../../wire/dailyLeague.js';

/** How a page's game reads on the board: a day's row, a week's figure, and what one day's play is called. */
export interface BoardWords {
  /** What the player did, and the day's figure ("4♠ by S +1", "+2 IMPs"). */
  readonly today: (r: TodayRow) => readonly [string, string];
  readonly week: (r: WeekRow) => string;
  /** "board" / "hand": counted in the week's table. */
  readonly unit: string;
}
const BRIDGE_WORDS: BoardWords = {
  today: (r) => [r.contract === null ? 'passed out' : `${r.contract} ${r.result}`, impsText(r.imps)],
  week: (r) => impsText(r.imps),
  unit: 'board',
};

export interface FriendsBoardProps<R = DailyResult> {
  /** The Worker's friends-board base (dailyLeague.leagueBase). */
  readonly base: string;
  readonly today: string;
  /** Every stored day's first, scored result (read when syncing). */
  readonly results: () => Readonly<Record<string, R>>;
  /** A daily hand's page: its game and how its stored results post (absent: the Bridge board). */
  readonly source?: BoardSource<R>;
  /** A daily hand's page: how its rows read (absent: the Bridge board's contracts and IMPs). */
  readonly words?: BoardWords;
  readonly streak: number;
  /** A board code from an invite link, or null. */
  readonly invite: string | null;
  /** Bumped when a new result is stored: post it and refresh. */
  readonly version: number;
  readonly mode: 'peek' | 'full';
  /** A fallback name (Settings → Network) for the name field. */
  readonly defaultName: string;
  /** The invite was answered (joined or declined): take it off the address. */
  readonly onInviteDone: () => void;
  /** Open a friend's play of today's deal beside the reader's own (`you`: the reader's row). Absent: rows are not opened. */
  readonly onCompare?: (theirs: TodayRow, you: TodayRow | undefined) => void;
}

type Loaded = LeagueStandings | 'gone' | null | undefined;

const dim: CSSProperties = { color: 'var(--t-text-muted)' };
const fade: CSSProperties = { color: 'var(--t-text-muted)' };
const smallBtn = 'min-h-11 rounded-sm border px-3 text-xs uppercase tracking-widest';
const smallBtnStyle: CSSProperties = { borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' };
const goldBtnStyle: CSSProperties = { borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', background: 'var(--t-border-soft)' };
const inputStyle: CSSProperties = {
  background: 'var(--t-panel)',
  color: 'var(--t-text)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
};

const pageInvite = (code: string, game?: LeagueGame) => inviteUrl(window.location.origin, window.location.pathname, code, game);

/** "Ana", "Ana and Bo", "Ana, Bo and Cy". */
export function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Everyone the board knows, in a stable order. */
const members = (s: LeagueStandings): string[] =>
  [...new Set([...s.played, ...s.waiting, ...s.week.map((r) => r.name)])].sort((a, b) => a.localeCompare(b));

export function FriendsBoard<R = DailyResult>(props: FriendsBoardProps<R>) {
  const { base, today, results, streak, invite, version, mode, defaultName, onInviteDone, source, words = BRIDGE_WORDS, onCompare } = props;
  const game = source?.game;
  const [boards, setBoards] = useState<JoinedBoard[]>(joinedBoards);
  const [name, setName] = useState(() => boardName(defaultName));
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const pendingInvite = invite !== null && !boards.some((b) => b.code === invite) ? invite : null;

  const refresh = useCallback(
    async (list: readonly JoinedBoard[], who: string) => {
      const next: Record<string, Loaded> = {};
      for (const b of list) {
        // Only the result card posts: the peek line above the table reads.
        if (who !== '' && mode === 'full') {
          const synced = await syncResults(base, b.code, results(), today, who, streak, source);
          if (synced === 'gone') {
            next[b.code] = 'gone';
            continue;
          }
        }
        next[b.code] = await fetchStandings(base, b.code, today, game);
      }
      setLoaded((prev) => ({ ...prev, ...next }));
    },
    [base, results, today, streak, mode, source, game],
  );

  useEffect(() => {
    void refresh(boards, name);
    // A new stored result (version) or a board joined: post and re-read.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- name changes go through join/start
  }, [boards, version, refresh]);

  // The invite's board, read once for its name and who plays there.
  const [invited, setInvited] = useState<Loaded>(undefined);
  useEffect(() => {
    if (pendingInvite === null) return;
    let live = true;
    void fetchStandings(base, pendingInvite, today, game).then((s) => live && setInvited(s));
    return () => {
      live = false;
    };
  }, [base, pendingInvite, today, game]);

  const join = (who: string) => {
    const clean = cleanName(who);
    if (pendingInvite === null || clean === null || invited === undefined || invited === null || invited === 'gone') return;
    setBoardName(clean);
    setName(clean);
    setBoards(rememberBoard({ code: pendingInvite, name: invited.name }));
    onInviteDone();
  };

  if (pendingInvite !== null && mode === 'peek') {
    return <JoinCard invited={invited} name={name} onJoin={join} onDecline={onInviteDone} />;
  }

  if (mode === 'peek') {
    const lines = boards.flatMap((b) => {
      const s = loaded[b.code];
      if (s === undefined || s === null || s === 'gone') return [];
      const others = s.played;
      return [
        <p key={b.code} className="mb-2 text-center text-sm" style={dim}>
          <span style={{ color: 'var(--t-gold)' }}>{s.name}</span>:{' '}
          {others.length === 0 ? 'nobody has played today yet' : `${nameList(others)} played today`}
        </p>,
      ];
    });
    return lines.length === 0 ? null : <>{lines}</>;
  }

  return (
    <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--t-border-soft)' }}>
      {boards.map((b) => (
        <BoardView
          key={b.code}
          board={b}
          s={loaded[b.code]}
          words={words}
          {...(game !== undefined ? { game } : {})}
          {...(onCompare !== undefined ? { onCompare } : {})}
          onLeave={() => setBoards(forgetBoard(b.code))}
        />
      ))}
      {boards.length === 0 && (
        <StartCard
          name={name}
          onStart={async (who) => {
            const clean = cleanName(who);
            if (clean === null) return 'failed';
            setBoardName(clean);
            setName(clean);
            const board = await startBoard(base, `${clean}'s table`);
            if (board === null) return 'failed';
            setBoards(rememberBoard(board));
            return 'ok';
          }}
        />
      )}
    </div>
  );
}

type OnCompare = NonNullable<FriendsBoardProps['onCompare']>;

function BoardView({ board, s, words, game, onLeave, onCompare }: { readonly board: JoinedBoard; readonly s: Loaded; readonly words: BoardWords; readonly game?: LeagueGame; readonly onLeave: () => void; readonly onCompare?: OnCompare }) {
  const title = s !== undefined && s !== null && s !== 'gone' ? s.name : board.name;
  return (
    <section className="mb-3" aria-label={`Friends board: ${title}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
          {title}
        </h3>
        <span className="flex gap-1">
          <CopyButton text={() => pageInvite(board.code, game)} label="invite" shareTitle={`Join ${title} on Trystero`} className={smallBtn} style={goldBtnStyle} />
          <button type="button" onClick={onLeave} className={smallBtn} style={smallBtnStyle}>
            leave
          </button>
        </span>
      </div>
      {s === undefined && <p className="mt-1 text-sm" style={dim}>Loading the board…</p>}
      {s === null && <p className="mt-1 text-sm" style={dim}>Couldn't reach the board just now. It will catch up next time.</p>}
      {s === 'gone' && <p className="mt-1 text-sm" style={dim}>This board isn't there any more.</p>}
      {s !== undefined && s !== null && s !== 'gone' && <Standings s={s} words={words} {...(onCompare !== undefined ? { onCompare } : {})} />}
    </section>
  );
}

function Standings({ s, words, onCompare }: { readonly s: LeagueStandings; readonly words: BoardWords; readonly onCompare?: OnCompare }) {
  const solo = s.played.length <= 1 && s.week.length <= 1 && s.waiting.length === 0;
  // A friend's row opens once their browser has sent how they played the board.
  const opens = (r: TodayRow): boolean => onCompare !== undefined && r.play !== undefined && !r.you;
  const you = s.today?.find((r) => r.you);
  return (
    <>
      {s.today !== null ? (
        <table className="mt-1 w-full text-sm">
          <caption className="text-left text-xs" style={dim}>
            Today
          </caption>
          <tbody>
            {s.today.map((r, i) => (
              <tr key={`${r.name}-${i}`} style={r.you ? { color: 'var(--t-gold-bright)' } : undefined}>
                <td className="pr-2">
                  {opens(r) ? (
                    <button
                      type="button"
                      onClick={() => onCompare?.(r, you)}
                      aria-label={`Compare your play with ${r.name}’s`}
                      className="t-hover-text min-h-9 text-left underline"
                      style={{ color: 'var(--t-gold)' }}
                    >
                      {r.name}
                    </button>
                  ) : (
                    r.name
                  )}
                </td>
                <td className="pr-2" style={r.you ? undefined : dim}>
                  {words.today(r)[0]}
                </td>
                <td className="text-right tabular-nums">{words.today(r)[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-1 text-sm" style={dim}>
          {s.played.length === 0 ? 'Nobody has played today yet.' : `${nameList(s.played)} played today.`}
        </p>
      )}
      {s.today?.some(opens) && (
        <p className="mt-1 text-xs" style={fade}>
          Choose a name to set their play of the board beside yours.
        </p>
      )}
      {/* On a Monday the week is today: one table is enough. */}
      {s.week.length > 0 && !solo && s.weekStart !== s.day && (
        <table className="mt-2 w-full text-sm">
          <caption className="text-left text-xs" style={dim}>
            This week
          </caption>
          <tbody>
            {s.week.map((r, i) => (
              <tr key={`${r.name}-${i}`} style={r.you ? { color: 'var(--t-gold-bright)' } : undefined}>
                <td className="pr-2">{r.name}</td>
                <td className="pr-2 text-xs" style={dim}>
                  {r.boards} {words.unit}{r.boards === 1 ? '' : 's'}
                  {r.streak >= 2 ? ` · 🔥${r.streak}` : ''}
                </td>
                <td className="text-right tabular-nums">{words.week(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {s.waiting.length > 0 && (
        <p className="mt-1 text-xs" style={fade}>
          Still to play today: {nameList(s.waiting)}
        </p>
      )}
      {solo && (
        <p className="mt-1 text-xs" style={fade}>
          Just you so far. Send the invite: friends play the same deal and see each other's results once they've played it.
        </p>
      )}
    </>
  );
}

function NameField({ id, value, onChange }: { readonly id: string; readonly value: string; readonly onChange: (v: string) => void }) {
  return (
    <>
      <label htmlFor={id} className="block text-xs uppercase tracking-widest" style={dim}>
        Your name on the board
      </label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={24}
        autoComplete="nickname"
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-sm border px-3 text-base"
        style={inputStyle}
      />
    </>
  );
}

function StartCard({ name, onStart }: { readonly name: string; readonly onStart: (name: string) => Promise<'ok' | 'failed'> }) {
  const [draft, setDraft] = useState(name);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setState('busy');
        void onStart(draft).then((r) => setState(r === 'ok' ? 'idle' : 'failed'));
      }}
      className="space-y-2"
    >
      <p className="text-sm" style={dim}>
        Play it with friends: start a board and send them the link. Same deal for all, results shown once you've played.
      </p>
      <NameField id="board-start-name" value={draft} onChange={setDraft} />
      <button type="submit" disabled={state === 'busy' || cleanName(draft) === null} className={`${smallBtn} w-full`} style={goldBtnStyle}>
        {state === 'busy' ? 'starting…' : 'start a friends board'}
      </button>
      {state === 'failed' && <p className="text-xs" style={dim}>Couldn't start a board just now. Try again in a bit.</p>}
    </form>
  );
}

function JoinCard({
  invited,
  name,
  onJoin,
  onDecline,
}: {
  readonly invited: Loaded;
  readonly name: string;
  readonly onJoin: (name: string) => void;
  readonly onDecline: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const ok = invited !== undefined && invited !== null && invited !== 'gone';
  return (
    <form
      aria-label="Join a friends board"
      onSubmit={(e) => {
        e.preventDefault();
        onJoin(draft);
      }}
      className="mx-auto mb-3 max-w-sm space-y-2 rounded-sm p-3"
      style={{ background: 'var(--t-panel)', border: '1px solid var(--t-gold)' }}
    >
      {invited === undefined && <p className="text-sm" style={dim}>Finding the friends board…</p>}
      {(invited === null || invited === 'gone') && (
        <p className="text-sm" style={dim}>
          {invited === 'gone' ? "That friends board doesn't exist. Check the link." : "Couldn't reach the friends board just now."}
        </p>
      )}
      {ok && (
        <>
          <p className="text-sm">
            You're invited to <span style={{ color: 'var(--t-gold-bright)' }}>{invited.name}</span>
            {members(invited).length > 0 ? `, where ${nameList(members(invited))} ${members(invited).length === 1 ? 'plays' : 'play'}` : ''}. Everyone plays the same deal each day;
            you see their results once you've played it.
          </p>
          <NameField id="board-join-name" value={draft} onChange={setDraft} />
        </>
      )}
      <div className="flex gap-2">
        {ok && (
          <button type="submit" disabled={cleanName(draft) === null} className={`${smallBtn} flex-1`} style={goldBtnStyle}>
            join
          </button>
        )}
        <button type="button" onClick={onDecline} className={smallBtn} style={smallBtnStyle}>
          {ok ? 'not now' : 'close'}
        </button>
      </div>
    </form>
  );
}
