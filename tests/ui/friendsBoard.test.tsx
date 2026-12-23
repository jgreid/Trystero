// Friends boards in the browser (components/FriendsBoard.tsx,
// data/dailyLeague.ts) against the real Worker routes and DailyLeague
// Durable Object over fake storage: starting a board posts the day's stored
// result and shows it; an invite link's join card names the board and its
// players; the peek line above the table names who has played without
// scores; a reopened card doesn't post a day twice; and the helpers (board
// base, invite link, ?friends= code, stored boards) read what they should.
// And a daily hand's page on the same board: its own table, rows in the
// hand's words, its own invite link and its own record of days posted. And the
// post-mortem's door: a friend's row whose play the board holds is a button
// that hands their row and yours to the page; a row without one is plain.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FriendsBoard, nameList, type FriendsBoardProps } from '../../src/ui/components/FriendsBoard.js';
import { codeFromUrl, inviteUrl, joinedBoards, leagueBase, rememberBoard } from '../../src/ui/data/dailyLeague.js';
import { TESTER_KEY } from '../../src/ui/data/feedback.js';
import type { DailyResult } from '../../src/ui/data/dailyBoard.js';
import { DAILY_HANDS, boardRowWords, boardWeekWords, handBoardBody, type DailyHandResult } from '../../src/ui/data/dailyHand.js';

const UI = 'https://trystero.pages.dev';
const BASE = 'https://w.example/api/daily/leagues';
const TODAY = '2026-12-09';

function fakeStorage() {
  const map = new Map<string, unknown>();
  return {
    map,
    get: async (k: string) => structuredClone(map.get(k)),
    put: async (k: string | Record<string, unknown>, v?: unknown) => {
      if (typeof k === 'string') map.set(k, structuredClone(v));
      else for (const [kk, vv] of Object.entries(k)) map.set(kk, structuredClone(vv));
    },
    list: async (o: { prefix?: string; start?: string; end?: string }) =>
      new Map(
        [...map]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .filter(([k]) => (o.prefix === undefined || k.startsWith(o.prefix)) && (o.start === undefined || k >= o.start) && (o.end === undefined || k < o.end)),
      ),
    delete: async (keys: string[]) => keys.filter((k) => map.delete(k)).length,
  };
}

let posts: string[] = [];

// The real Worker, loaded by a computed path: this file typechecks under the
// UI project, which has no Cloudflare types, so tsc must not follow it.
interface WorkerModule {
  default: { fetch(r: Request, env: unknown): Promise<Response> };
  leagueLimiter: { reset(): void };
}
interface LeagueModule {
  DailyLeague: new (state: unknown) => { fetch(r: Request): Promise<Response> };
}
const WORKER_SRC = '../../worker/src/';
const { default: worker, leagueLimiter } = (await import(`${WORKER_SRC}app.js`)) as WorkerModule;
const { DailyLeague } = (await import(`${WORKER_SRC}DailyLeague.js`)) as LeagueModule;

function serve() {
  const rooms = new Map<string, InstanceType<LeagueModule['DailyLeague']>>();
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      fetch: (r: Request) => {
        if (!rooms.has(id.name)) rooms.set(id.name, new DailyLeague({ storage: fakeStorage() }));
        return rooms.get(id.name)!.fetch(r);
      },
    }),
  };
  const env = { MATCH_ROOM: {}, DAILY_LEAGUE: ns, ALLOWED_ORIGINS: UI };
  vi.stubGlobal('fetch', async (url: string, init: Parameters<typeof fetch>[1] = {}) => {
    if (init.method === 'POST' && String(url).endsWith('/results')) posts.push(String(init.body));
    const headers = new Headers(init.headers);
    headers.set('Origin', UI);
    return worker.fetch(new Request(url, { ...init, headers }), env);
  });
  return env;
}

const stored = (over: Partial<DailyResult> = {}): DailyResult => ({
  key: TODAY, number: 5, contract: '4♠ by S', result: '=', nsScore: 420, parNs: 420, parContracts: ['4S-NS'], imps: 2.5, scoredAgainst: 'field', ...over,
});

function props(over: Partial<FriendsBoardProps> = {}): FriendsBoardProps {
  return {
    base: BASE, today: TODAY, results: () => ({}), streak: 3, invite: null, version: 0, mode: 'full', defaultName: '', onInviteDone: () => {},
    ...over,
  };
}

beforeEach(() => {
  posts = [];
  leagueLimiter.reset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('FriendsBoard', () => {
  it('starts a board, posts today’s stored result once, and shows it', async () => {
    serve();
    window.localStorage.setItem(TESTER_KEY, 't-alice-0001');
    const results = () => ({ [TODAY]: stored() });
    const view = render(<FriendsBoard {...props({ results, defaultName: 'Alice' })} />);
    expect((screen.getByLabelText('Your name on the board') as HTMLInputElement).value).toBe('Alice');
    fireEvent.click(screen.getByRole('button', { name: 'start a friends board' }));
    await screen.findByRole('region', { name: "Friends board: Alice's table" });
    await screen.findByText('+2.5 IMPs');
    expect(screen.getByText('4♠ by S =')).toBeTruthy();
    expect(screen.getByText(/Just you so far/)).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(joinedBoards()).toEqual([{ code: expect.stringMatching(/^[0-9A-Z]{8}$/), name: "Alice's table" }]);
    // A reopened card (a new version, or a remount) doesn't post the day again.
    view.rerender(<FriendsBoard {...props({ results, defaultName: 'Alice', version: 1 })} />);
    await act(async () => {});
    expect(posts).toHaveLength(1);
  });

  it('joins from an invite: the card names the board and who plays there', async () => {
    serve();
    // Bob starts a board and plays today.
    window.localStorage.setItem(TESTER_KEY, 't-bob-000001');
    const start = await fetch(BASE, { method: 'POST', body: JSON.stringify({ name: "Bob's table" }) });
    const { code } = (await start.json()) as { code: string };
    await fetch(`${BASE}/${code}/results`, {
      method: 'POST',
      body: JSON.stringify({ tester: 't-bob-000001', name: 'Bob', day: TODAY, number: 5, imps: 6, against: 'field', nsScore: 1430, contract: '6♠ by N', result: '=', streak: 2 }),
    });
    // Ana opens the invite before playing.
    window.localStorage.setItem(TESTER_KEY, 't-ana-000001');
    const done = vi.fn();
    const view = render(<FriendsBoard {...props({ mode: 'peek', invite: code, onInviteDone: done })} />);
    await screen.findByText(/where Bob plays\./);
    expect(screen.getByText("Bob's table")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your name on the board'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'join' }));
    expect(done).toHaveBeenCalled();
    expect(joinedBoards().map((b) => b.code)).toEqual([code]);
    // The peek line: who has played, no scores, no contract.
    view.rerender(<FriendsBoard {...props({ mode: 'peek', invite: null })} />);
    await screen.findByText(/Bob played today/);
    expect(document.body.textContent).not.toContain('6♠');
    expect(document.body.textContent).not.toContain('IMP');
  });

  it('opens a friend’s row whose play the board holds, and posts your own play with your result', async () => {
    serve();
    window.localStorage.setItem(TESTER_KEY, 't-bob-000001');
    const start = await fetch(BASE, { method: 'POST', body: JSON.stringify({ name: "Bob's table" }) });
    const { code } = (await start.json()) as { code: string };
    const post = (tester: string, name: string, extra: object) =>
      fetch(`${BASE}/${code}/results`, {
        method: 'POST',
        body: JSON.stringify({ tester, name, day: TODAY, number: 5, imps: 6, against: 'field', nsScore: 1430, contract: '6♠ by N', result: '=', streak: 2, ...extra }),
      });
    await post('t-bob-000001', 'Bob', { play: '6SPPP|AS' });
    await post('t-cy-0000001', 'Cy', { imps: -3 });
    posts = [];
    // Ana has joined and played, from a browser that keeps the play.
    window.localStorage.setItem(TESTER_KEY, 't-ana-000001');
    rememberBoard({ code, name: "Bob's table" });
    window.localStorage.setItem('trystero:daily:name', 'Ana');
    const onCompare = vi.fn();
    render(<FriendsBoard {...props({ results: () => ({ [TODAY]: stored({ play: '4SPPP|KS' }) }), onCompare })} />);
    const bob = await screen.findByRole('button', { name: 'Compare your play with Bob’s' });
    expect(JSON.parse(posts[0]!)).toMatchObject({ name: 'Ana', play: '4SPPP|KS' });
    // Cy's browser sent no play, and your own row is not a door.
    expect(screen.queryByRole('button', { name: /Cy/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ana/ })).toBeNull();
    expect(screen.getByText('Choose a name to set their play of the board beside yours.')).toBeTruthy();
    fireEvent.click(bob);
    expect(onCompare).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bob', play: '6SPPP|AS' }), expect.objectContaining({ name: 'Ana', play: '4SPPP|KS', you: true }));
  });

  it('leaves the rows plain on a page that opens none', async () => {
    serve();
    window.localStorage.setItem(TESTER_KEY, 't-bob-000001');
    const start = await fetch(BASE, { method: 'POST', body: JSON.stringify({ name: "Bob's table" }) });
    const { code } = (await start.json()) as { code: string };
    await fetch(`${BASE}/${code}/results`, {
      method: 'POST',
      body: JSON.stringify({ tester: 't-bob-000001', name: 'Bob', day: TODAY, number: 5, imps: 6, against: 'field', nsScore: 1430, contract: '6♠ by N', result: '=', streak: 2, play: '6SPPP|AS' }),
    });
    window.localStorage.setItem(TESTER_KEY, 't-ana-000001');
    rememberBoard({ code, name: "Bob's table" });
    window.localStorage.setItem('trystero:daily:name', 'Ana');
    render(<FriendsBoard {...props({ results: () => ({ [TODAY]: stored() }) })} />);
    await screen.findByText('6♠ by N =');
    expect(screen.queryByRole('button', { name: /Compare/ })).toBeNull();
    expect(screen.queryByText(/Choose a name/)).toBeNull();
  });

  it('says so when an invite’s board does not exist', async () => {
    serve();
    render(<FriendsBoard {...props({ mode: 'peek', invite: 'ZZZZZZZZ' })} />);
    await screen.findByText(/doesn't exist/);
    expect(screen.queryByRole('button', { name: 'join' })).toBeNull();
  });

  it('drops a board the Worker no longer has', async () => {
    serve();
    rememberBoard({ code: 'ABCDEFGH', name: 'Old' });
    render(<FriendsBoard {...props()} />);
    await waitFor(() => expect(screen.getByText(/isn't there any more/)).toBeTruthy());
  });
});

describe('FriendsBoard on a daily hand', () => {
  const spec = DAILY_HANDS.hearts;
  const hand: DailyHandResult = { key: TODAY, number: 2, score: 6, beaten: 5, tied: 1, field: [3, 4, 6, 9, 10, 11, 25, 26] };
  const handProps = (over: Partial<FriendsBoardProps<DailyHandResult>> = {}): FriendsBoardProps<DailyHandResult> => ({
    ...(props() as unknown as FriendsBoardProps<DailyHandResult>),
    results: () => ({ [TODAY]: hand }),
    source: { game: 'hearts', body: (r, name, streak) => handBoardBody(spec, r, name, streak, window.localStorage.getItem(TESTER_KEY)!) },
    words: { today: (r) => boardRowWords(spec, r), week: (r) => boardWeekWords(r.imps), unit: 'hand' },
    ...over,
  });

  it('posts the hand to a board joined on the Bridge page and shows it in the hand’s words', async () => {
    serve();
    window.localStorage.setItem(TESTER_KEY, 't-alice-0001');
    // The board exists already, with Alice's Bridge result on it.
    const start = await fetch(BASE, { method: 'POST', body: JSON.stringify({ name: "Alice's table" }) });
    const { code } = (await start.json()) as { code: string };
    rememberBoard({ code, name: "Alice's table" });
    window.localStorage.setItem('trystero:daily:name', 'Alice');
    window.localStorage.setItem(`trystero:daily:posted:${code}`, JSON.stringify([TODAY]));
    posts = [];
    render(<FriendsBoard<DailyHandResult> {...handProps()} />);
    await screen.findByText('beat 5 of 8, level with 1');
    expect(screen.getByText('6 points')).toBeTruthy();
    expect(screen.queryByText(/IMP/)).toBeNull();
    // Posted although the Bridge board's day was already marked: the hand keeps its own record.
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]!)).toMatchObject({ game: 'hearts', nsScore: 6, beaten: 5, tied: 1, tables: 8, contract: null });
    expect(JSON.parse(window.localStorage.getItem(`trystero:daily:posted:${code}:hearts`)!)).toEqual([TODAY]);
  });

  it('words the week and the invite for the hand', () => {
    expect(boardWeekWords(11.5)).toBe('11.5 tables beaten');
    expect(boardWeekWords(1)).toBe('1 table beaten');
    expect(boardRowWords(DAILY_HANDS.spades, { nsScore: -100, beaten: 0, tied: 0, tables: 8 })).toEqual(['−100', 'beat 0 of 8']);
    expect(inviteUrl('https://x.dev', '/', 'ABCDEFGH', 'hearts')).toBe('https://x.dev/?daily=hearts&friends=ABCDEFGH');
    expect(codeFromUrl('?daily=hearts&friends=abcdefgh')).toBe('ABCDEFGH');
  });
});

describe('friends-board helpers', () => {
  it('derives the base, the invite link and the code', () => {
    expect(leagueBase('trystero.example.workers.dev')).toBe('https://trystero.example.workers.dev/api/daily/leagues');
    expect(leagueBase('')).toBeNull();
    expect(inviteUrl('https://x.dev', '/', 'ABCDEFGH')).toBe('https://x.dev/?daily&friends=ABCDEFGH');
    expect(codeFromUrl('?daily&friends=abcdefgh')).toBe('ABCDEFGH');
    expect(codeFromUrl('?daily&friends=nope')).toBeNull();
    expect(codeFromUrl('?daily')).toBeNull();
    expect(nameList(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('reads stored boards defensively', () => {
    window.localStorage.setItem('trystero:daily:boards', JSON.stringify([{ code: 'abcdefgh', name: 'X' }, { code: 'bad' }, null]));
    expect(joinedBoards()).toEqual([{ code: 'ABCDEFGH', name: 'X' }]);
    window.localStorage.setItem('trystero:daily:boards', '{');
    expect(joinedBoards()).toEqual([]);
  });
});
