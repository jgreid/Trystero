// Seat names on the wire (V3_RELEASE_READINESS R23).
//
// A `join` or `rejoin` may carry a display name; the server sanitizes and
// keeps it per player, and every welcome / state carries `seatNames` beside
// `presence`. A rename is a handshake away and is pushed to the table like a
// presence change; a `leave` that frees the seat drops the name, a mid-match
// leave keeps it for the stand-in; the names ride in the snapshot.

import { describe, expect, it } from 'vitest';
import { InProcessServer, fillSeatsWithBots } from '../../src/server/index.js';
import { PYNCHON_NAMES, regularFor } from '../../src/bots/regulars.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerMessage } from '../../src/wire/types.js';

type Inbox = ServerMessage[];
const welcomes = (inbox: Inbox) => inbox.filter((m): m is Extract<ServerMessage, { kind: 'welcome' }> => m.kind === 'welcome');
const states = (inbox: Inbox) => inbox.filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state');

function seat(server: InProcessServer, id: string, displayName?: string): Inbox {
  const inbox: Inbox = [];
  server.connect(id, (m) => inbox.push(m));
  server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id, ...(displayName !== undefined ? { displayName } : {}) });
  return inbox;
}

describe('seat names: join, the welcome and the table', () => {
  it('a named join is on the welcome and on the pushes the others get; an unnamed seat is null', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const ada = seat(server, 'ada', 'Ada');
    expect(welcomes(ada)[0]!.seatNames).toEqual(['Ada', null, null, null]);
    const ben = seat(server, 'ben');
    expect(welcomes(ben)[0]!.seatNames).toEqual(['Ada', null, null, null]);
    // Ada was told Ben arrived: presence changed, names unchanged.
    expect(states(ada).at(-1)!.seatNames).toEqual(['Ada', null, null, null]);
    expect(server.seatNames()).toEqual(['Ada', null, null, null]);
  });

  it('a spectator sees the names and never has one on a seat', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    seat(server, 'ada', 'Ada');
    const watcher: Inbox = [];
    server.connect('w', (m) => watcher.push(m));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'w', displayName: 'Watcher' });
    expect(welcomes(watcher)[0]!.seatNames).toEqual(['Ada', null, null, null]);
    seat(server, 'ben', 'Ben');
    expect(states(watcher).at(-1)!.seatNames).toEqual(['Ada', 'Ben', null, null]);
  });

  it('fill bots are named as regulars, each a different one; the deal carries every name to everyone', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 7 });
    const me = seat(server, 'me', 'Ada');
    const names = welcomes(me)[0]!.seatNames!;
    expect(names[3]).toBe('Ada');
    const bots = names.slice(0, 3) as string[];
    for (const n of bots) expect(PYNCHON_NAMES as readonly string[]).toContain(n);
    expect(new Set(bots).size).toBe(3);
    // Each is the regular its id draws, so a restarted room seats the same three.
    const taken = new Set<string>();
    fill.botIds.forEach((id, i) => {
      expect(bots[i]).toBe(regularFor(id, taken));
      taken.add(bots[i]!);
    });
    expect(states(me).at(-1)!.seatNames).toEqual(names);
    fill.stop();
  });
});

describe('seat names: sanitized', () => {
  it('trims, collapses whitespace, strips control and format characters, and caps at 64', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const a = seat(server, 'a', '  Ada\u0000​  Lovelace \n');
    expect(welcomes(a)[0]!.seatNames![0]).toBe('Ada Lovelace');
    const b = seat(server, 'b', 'x'.repeat(100));
    expect(welcomes(b)[0]!.seatNames![1]).toBe('x'.repeat(64));
    // Only control/format characters, or only whitespace: no name.
    const c = seat(server, 'c', ' ​\u0007 ');
    expect(welcomes(c)[0]!.seatNames![2]).toBeNull();
  });
});

describe('seat names: rename, leave, restore', () => {
  it('a rejoin with a new name renames the seat, commits, and is pushed to the table (not to the renamer twice)', () => {
    let commits = 0;
    const server = new InProcessServer({ def: whist, rng: mulberry32(1), onCommit: () => commits++ });
    const ada = seat(server, 'ada', 'Ada');
    const ben = seat(server, 'ben', 'Ben');
    const before = { commits, ada: ada.length, ben: ben.length };
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'ada', lastStateVersion: 0, displayName: 'Countess' });
    expect(commits).toBe(before.commits + 1);
    // Ada: one welcome (resumed) carrying the new name, no extra push.
    const adaNew = ada.slice(before.ada);
    expect(adaNew.map((m) => m.kind)).toEqual(['welcome']);
    expect(welcomes(adaNew)[0]!.resumed).toBe(true);
    expect(welcomes(adaNew)[0]!.seatNames).toEqual(['Countess', 'Ben', null, null]);
    // Ben: one state push with the new name and an unchanged version.
    const benNew = states(ben.slice(before.ben));
    expect(benNew).toHaveLength(1);
    expect(benNew[0]!.seatNames).toEqual(['Countess', 'Ben', null, null]);
    expect(benNew[0]!.stateVersion).toBe(welcomes(ben)[0]!.stateVersion);
  });

  it('a join from a bound id with a name is a rename too; without a name it keeps the old one and pushes nothing', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const ada = seat(server, 'ada', 'Ada');
    const ben = seat(server, 'ben', 'Ben');
    const n = ben.length;
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'ada' });
    expect(server.seatNames()[0]).toBe('Ada');
    expect(ben.length).toBe(n);
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'ada', displayName: 'Ada L.' });
    expect(server.seatNames()[0]).toBe('Ada L.');
    expect(states(ben.slice(n))).toHaveLength(1);
    expect(welcomes(ada).at(-1)!.seatNames![0]).toBe('Ada L.');
  });

  it('a leave before the deal frees the seat and its name; the next player at that seat starts unnamed', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    seat(server, 'ada', 'Ada');
    const ben = seat(server, 'ben', 'Ben');
    server.handle({ kind: 'leave', playerId: 'ada' });
    expect(server.seatNames()).toEqual([null, 'Ben', null, null]);
    expect(states(ben).at(-1)!.seatNames).toEqual([null, 'Ben', null, null]);
    seat(server, 'cy');
    expect(server.seatNames()).toEqual([null, 'Ben', null, null]);
  });

  it('a mid-match leave keeps the name for the stand-in, and the returning player still has it', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 7 });
    seat(server, 'me', 'Ada');
    expect(server.isReady()).toBe(true);
    server.handle({ kind: 'leave', playerId: 'me' });
    expect(server.seatNames()[3]).toBe('Ada');
    expect(server.presence()[3]).toBe('away');
    const back: Inbox = [];
    server.connect('me', (m) => back.push(m));
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'me', lastStateVersion: 0 });
    expect(welcomes(back)[0]!.seatNames![3]).toBe('Ada');
    fill.stop();
  });

  it('the names ride in the snapshot; a snapshot without them restores unnamed', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    seat(server, 'ada', 'Ada');
    seat(server, 'ben', 'Ben');
    const snap = JSON.parse(JSON.stringify(server.snapshot())) as ReturnType<InProcessServer['snapshot']>;
    expect(snap.displayNames).toEqual([['ada', 'Ada'], ['ben', 'Ben']]);
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(2) }, snap);
    expect(restored.seatNames()).toEqual(['Ada', 'Ben', null, null]);
    const { displayNames: _dropped, ...legacy } = snap;
    void _dropped;
    const old = InProcessServer.restore({ def: whist, rng: mulberry32(2) }, legacy);
    expect(old.seatNames()).toEqual([null, null, null, null]);
    // A rejoin after a restore with a name fills it in again.
    const ada: Inbox = [];
    old.connect('ada', (m) => ada.push(m));
    old.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'ada', lastStateVersion: 0, displayName: 'Ada' });
    expect(welcomes(ada)[0]!.seatNames).toEqual(['Ada', null, null, null]);
  });
});
