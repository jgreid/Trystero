// DailyLeague — one Durable Object per friends board for the daily Bridge
// board (src/wire/dailyLeague.ts). The Worker validates every body and
// forwards it here; the instance is `idFromName('league:<code>')`.
//
// A board exists only once it has been started (POST /init writes `meta`):
// a typo'd code, or a script guessing codes, finds nothing to post to (404),
// the way an unissued match room refuses to boot.
//
// Storage:
//   meta                  LeagueMeta
//   m:<tester>            LeagueMember (name, streak, last day posted)
//   r:<day>:<tester>      LeagueEntry, one per player per day: the first one wins
//   r:<day>:<tester>:<game>   the same for a daily hand (Hearts, Spades), since 4.9
// Results older than KEEP_DAYS are pruned on each post, so a board's storage
// stays a few weeks of rows for at most MAX_LEAGUE_MEMBERS players.
//
// Routes (internal: only the Worker's fetch reaches a Durable Object):
//   POST /init    { name }               → 204, 409 when the code is taken
//   POST /result  LeagueResult (valid)   → 204; 200 already posted that day
//                                          (the first stands; a 409 here read
//                                          as an error in a player's console);
//                                          404 no such board; 507 board full
//   GET  /board?code=&day=&me=&game=     → LeagueStandings (one game's; no `game`: the Bridge board); 404 no such board

import {
  KEEP_DAYS,
  MAX_LEAGUE_MEMBERS,
  addDays,
  isLeagueGame,
  standings,
  weekStart,
  type LeagueEntry,
  type LeagueGame,
  type LeagueMember,
  type LeagueMeta,
  type LeagueResult,
} from '../../src/wire/dailyLeague.js';

export const LEAGUE_META_KEY = 'meta';
export const LEAGUE_MEMBER_PREFIX = 'm:';
export const LEAGUE_RESULT_PREFIX = 'r:';

export class DailyLeague implements DurableObject {
  constructor(
    private readonly state: DurableObjectState,
    _env?: unknown,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init' && request.method === 'POST') return this.init((await request.json()) as { name: string });
    if (url.pathname === '/result' && request.method === 'POST') return this.post((await request.json()) as LeagueResult);
    if (url.pathname === '/board' && request.method === 'GET') {
      const game = url.searchParams.get('game');
      return this.board(url.searchParams.get('code') ?? '', url.searchParams.get('day') ?? '', url.searchParams.get('me'), isLeagueGame(game) ? game : undefined);
    }
    return new Response('not found', { status: 404 });
  }

  private async init({ name }: { name: string }, now: number = Date.now()): Promise<Response> {
    const storage = this.state.storage;
    if ((await storage.get<LeagueMeta>(LEAGUE_META_KEY)) !== undefined) return new Response('taken', { status: 409 });
    await storage.put(LEAGUE_META_KEY, { name, created: now } satisfies LeagueMeta);
    return new Response(null, { status: 204 });
  }

  private async post(r: LeagueResult, now: number = Date.now()): Promise<Response> {
    const storage = this.state.storage;
    if ((await storage.get<LeagueMeta>(LEAGUE_META_KEY)) === undefined) return new Response('no such board', { status: 404 });
    const key = `${LEAGUE_RESULT_PREFIX}${r.day}:${r.tester}${r.game !== undefined ? `:${r.game}` : ''}`;
    // The day's first, scored play is the one that counts.
    if ((await storage.get<LeagueEntry>(key)) !== undefined) return new Response('already posted', { status: 200 });
    const memberKey = `${LEAGUE_MEMBER_PREFIX}${r.tester}`;
    const member = await storage.get<LeagueMember>(memberKey);
    if (member === undefined) {
      const members = await storage.list({ prefix: LEAGUE_MEMBER_PREFIX });
      if (members.size >= MAX_LEAGUE_MEMBERS) return new Response('board is full', { status: 507 });
    }
    // A backfilled older day does not roll the member's latest streak back. Each game keeps its own.
    const base: LeagueMember = { ...(member ?? { streak: 0, last: '' }), name: r.name };
    const mine = { streak: r.streak, last: r.day };
    let nextMember: LeagueMember = base;
    if (r.game === undefined) {
      if (r.day >= base.last) nextMember = { ...base, ...mine };
    } else if (r.day >= (base.games?.[r.game]?.last ?? '')) {
      nextMember = { ...base, games: { ...base.games, [r.game]: mine } };
    }
    await storage.put({ [key]: { ...r, ts: now } satisfies LeagueEntry, [memberKey]: nextMember });
    await this.prune(r.day);
    return new Response(null, { status: 204 });
  }

  /** Drop results more than KEEP_DAYS before `day`. */
  private async prune(day: string): Promise<void> {
    const storage = this.state.storage;
    const old = await storage.list({
      start: LEAGUE_RESULT_PREFIX,
      end: `${LEAGUE_RESULT_PREFIX}${addDays(day, -KEEP_DAYS)}`,
    });
    if (old.size > 0) await storage.delete([...old.keys()]);
  }

  private async board(code: string, day: string, me: string | null, game?: LeagueGame): Promise<Response> {
    const storage = this.state.storage;
    const meta = await storage.get<LeagueMeta>(LEAGUE_META_KEY);
    if (meta === undefined) return new Response('no such board', { status: 404 });
    const start = weekStart(day);
    const [memberMap, resultMap] = await Promise.all([
      storage.list<LeagueMember>({ prefix: LEAGUE_MEMBER_PREFIX }),
      // Keys sort by day: Monday's first key up to the end of `day`.
      storage.list<LeagueEntry>({ start: `${LEAGUE_RESULT_PREFIX}${start}`, end: `${LEAGUE_RESULT_PREFIX}${day};` }),
    ]);
    const members = new Map([...memberMap].map(([k, v]) => [k.slice(LEAGUE_MEMBER_PREFIX.length), v]));
    const body = standings(code, meta, members, [...resultMap.values()], day, start, me, game);
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  }
}
