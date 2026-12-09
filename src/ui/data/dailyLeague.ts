// Friends boards, the browser side: which boards this browser has joined,
// the name it plays under, and the three calls to the Worker (start a board,
// post a day's result, read the standings). The shapes and their validation
// live in src/wire/dailyLeague.ts, shared with the Worker.
//
// Boards live on the same Worker as remote play and feedback (the lobby this
// build was deployed with, or the player's Settings → Network address). A
// local build with no lobby has nowhere to keep a board, and the page doesn't
// offer one.

import { feedbackEndpoint, testerId } from './feedback.js';
import type { DailyResult } from './dailyBoard.js';
import { againstOf } from './dailyBoard.js';
import { addDays, cleanName, normalizeCode, type LeagueResult, type LeagueStandings } from '../../wire/dailyLeague.js';

const BOARDS_KEY = 'trystero:daily:boards';
const NAME_KEY = 'trystero:daily:name';
/** Per board, the days this browser has already posted: a reopened card doesn't post again. */
const postedKey = (code: string) => `trystero:daily:posted:${code}`;

export interface JoinedBoard {
  readonly code: string;
  readonly name: string;
}

function store(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The Worker's friends-board base (`…/api/daily/leagues`), or null with no lobby. */
export function leagueBase(lobby: string): string | null {
  const fb = feedbackEndpoint(lobby);
  return fb === null ? null : fb.replace(/\/api\/feedback$/, '/api/daily/leagues');
}

/** The boards this browser has joined, oldest first. */
export function joinedBoards(): JoinedBoard[] {
  try {
    const raw = JSON.parse(store()?.getItem(BOARDS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((b: unknown) => {
      const r = b as Partial<JoinedBoard> | null;
      const code = typeof r?.code === 'string' ? normalizeCode(r.code) : null;
      return code === null ? [] : [{ code, name: cleanName(r?.name) ?? 'Friends' }];
    });
  } catch {
    return [];
  }
}

export function rememberBoard(board: JoinedBoard): JoinedBoard[] {
  const next = [...joinedBoards().filter((b) => b.code !== board.code), board];
  try {
    store()?.setItem(BOARDS_KEY, JSON.stringify(next));
  } catch {
    /* blocked storage: the board works for this visit */
  }
  return next;
}

export function forgetBoard(code: string): JoinedBoard[] {
  const next = joinedBoards().filter((b) => b.code !== code);
  try {
    store()?.setItem(BOARDS_KEY, JSON.stringify(next));
    store()?.removeItem(postedKey(code));
  } catch {
    /* ignore */
  }
  return next;
}

/** The name this browser plays the daily board under ('' until set). */
export function boardName(fallback = ''): string {
  try {
    return cleanName(store()?.getItem(NAME_KEY)) ?? cleanName(fallback) ?? '';
  } catch {
    return cleanName(fallback) ?? '';
  }
}

export function setBoardName(name: string): void {
  const clean = cleanName(name);
  if (clean === null) return;
  try {
    store()?.setItem(NAME_KEY, clean);
  } catch {
    /* ignore */
  }
}

/** The invite link for a board: the daily page with the board's code. */
export function inviteUrl(origin: string, pathname: string, code: string): string {
  return `${origin}${pathname}?daily&friends=${code}`;
}

/** `?friends=CODE` on the page URL, normalized, or null. */
export function codeFromUrl(search: string): string | null {
  const raw = new URLSearchParams(search).get('friends');
  return raw === null ? null : normalizeCode(raw);
}

/** The body posted for one stored day. */
export function resultBody(r: DailyResult, name: string, streak: number, tester: string = testerId()): LeagueResult {
  return {
    tester,
    name,
    day: r.key,
    number: r.number,
    imps: r.imps,
    against: againstOf(r),
    nsScore: r.nsScore,
    contract: r.contract,
    result: r.result,
    streak,
  };
}

export async function startBoard(base: string, name: string): Promise<JoinedBoard | null> {
  try {
    const res = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { code?: unknown; name?: unknown };
    const code = typeof body.code === 'string' ? normalizeCode(body.code) : null;
    return code === null ? null : { code, name: cleanName(body.name) ?? name };
  } catch {
    return null;
  }
}

/** Post one result. 'ok' also covers a repeat (204; 409 from a Worker before 3.2): the board already has that day, which is the point. */
export async function postResult(base: string, code: string, body: LeagueResult): Promise<'ok' | 'gone' | 'failed'> {
  try {
    const res = await fetch(`${base}/${code}/results`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok || res.status === 409) return 'ok';
    return res.status === 404 ? 'gone' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * Post every stored result from the last week that a board may not have yet
 * (joining mid-week brings the week along; a post that failed offline is
 * retried). Each was that day's first, scored play; the board keeps the first.
 */
export async function syncResults(
  base: string,
  code: string,
  results: Readonly<Record<string, DailyResult>>,
  today: string,
  name: string,
  streak: number,
): Promise<'ok' | 'gone' | 'failed'> {
  const since = addDays(today, -6);
  let posted: string[] = [];
  try {
    const raw = JSON.parse(store()?.getItem(postedKey(code)) ?? '[]') as unknown;
    if (Array.isArray(raw)) posted = raw.filter((d): d is string => typeof d === 'string' && d >= since);
  } catch {
    /* start over: the board refuses repeats anyway */
  }
  const days = Object.keys(results)
    .filter((k) => k >= since && k <= today && !posted.includes(k))
    .sort();
  let outcome: 'ok' | 'gone' | 'failed' = 'ok';
  for (const day of days) {
    const r = await postResult(base, code, resultBody(results[day]!, name, streak));
    if (r === 'gone') return 'gone';
    if (r === 'failed') outcome = 'failed';
    else posted.push(day);
  }
  try {
    store()?.setItem(postedKey(code), JSON.stringify(posted));
  } catch {
    /* ignore */
  }
  return outcome;
}

export async function fetchStandings(base: string, code: string, day: string): Promise<LeagueStandings | 'gone' | null> {
  try {
    const q = new URLSearchParams({ day, me: testerId() });
    const res = await fetch(`${base}/${code}?${q.toString()}`);
    if (res.status === 404) return 'gone';
    if (!res.ok) return null;
    return (await res.json()) as LeagueStandings;
  } catch {
    return null;
  }
}
