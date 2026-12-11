// Choosing chairs before the first deal (wire v14, `ServerOptions.seating`):
// a seated player may `sit` in another chair (an open one is taken, a held
// one swapped, and everyone moved is told with a fresh `welcome`); a table
// two or more people share waits for one of them to `start`, while a table
// with one person and bots is dealt at once; `start` with chairs open has
// the host seat bots in them (`onStartRequested`) or is refused; nothing of
// it is accepted after the deal or at a server without the option; a
// three-player table never offers its empty fourth chair; the waiting table
// survives a snapshot; and bots moved to another chair play the match out.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ninetyNine, whist } from '../../src/games/index.js';
import { InProcessServer, type ServerOptions } from '../../src/server/InProcessServer.js';
import { fillSeatsWithBots } from '../../src/server/botFill.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { fallbackMove } from '../../src/core/botMove.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerError, ServerMessage, ServerState, ServerWelcome } from '../../src/wire/types.js';

function table(opts: Partial<ServerOptions> = {}) {
  let server!: InProcessServer;
  const inboxes = new Map<string, ServerMessage[]>();
  const options: ServerOptions = { def: whist, rng: mulberry32(7), seating: true, ...opts };
  server = new InProcessServer(options);
  const join = (id: string, name?: string): void => {
    const inbox: ServerMessage[] = [];
    inboxes.set(id, inbox);
    server.connect(id, (m) => inbox.push(m));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: id, ...(name !== undefined ? { displayName: name } : {}) });
  };
  const bots = (count: number, seed = 5) => fillSeatsWithBots(server, { def: options.def, count, seed });
  const last = <K extends ServerMessage['kind']>(id: string, kind: K) =>
    inboxes.get(id)!.filter((m): m is Extract<ServerMessage, { kind: K }> => m.kind === kind).at(-1);
  return {
    get server() {
      return server;
    },
    inboxes,
    join,
    bots,
    welcome: (id: string): ServerWelcome => last(id, 'welcome')!,
    state: (id: string): ServerState => last(id, 'state')!,
    error: (id: string): ServerError | undefined => last(id, 'error'),
    dealt: (): boolean => server.snapshot().hand !== null,
    seats: (): Record<number, string> => Object.fromEntries(server.snapshot().seatBindings),
  };
}

afterEach(() => vi.useRealTimers());

describe('seating: the first deal waits for the people at the table', () => {
  it('one person and three bots are dealt at once', () => {
    const t = table();
    t.join('ann');
    t.bots(3);
    expect(t.dealt()).toBe(true);
    expect(t.state('ann').seating).toBeUndefined();
  });

  it('two people and two bots wait for one of them to start', () => {
    const t = table();
    t.join('ann');
    t.bots(2);
    expect(t.welcome('ann').seating).toEqual({ full: false, fill: false });
    t.join('ben');
    expect(t.dealt()).toBe(false);
    expect(t.welcome('ben').seating).toEqual({ full: true, fill: false });
    expect(t.state('ann').seating).toEqual({ full: true, fill: false });
    expect(t.state('ann').view).toBeNull();
    t.server.handle({ kind: 'start', playerId: 'ben' });
    expect(t.dealt()).toBe(true);
    expect(t.state('ann').view).not.toBeNull();
    expect(t.state('ann').seating).toBeUndefined();
  });

  it('without the option a full table is dealt at once and sit and start are refused', () => {
    const t = table({ seating: false });
    t.join('ann');
    t.join('ben');
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 2 });
    expect(t.error('ann')?.code).toBe('seating-closed');
    t.server.handle({ kind: 'start', playerId: 'ann' });
    expect(t.error('ann')?.code).toBe('seating-closed');
    t.join('cy');
    t.join('di');
    expect(t.dealt()).toBe(true);
    expect(t.seats()).toEqual({ 0: 'ann', 1: 'ben', 2: 'cy', 3: 'di' });
  });
});

describe('seating: changing chairs', () => {
  it('an open chair is taken, and the others see it', () => {
    const t = table();
    t.join('ann', 'Ann');
    t.join('ben', 'Ben');
    t.server.handle({ kind: 'sit', playerId: 'ben', seat: 2 });
    expect(t.seats()).toEqual({ 0: 'ann', 2: 'ben' });
    expect(t.welcome('ben').seat).toBe(2);
    expect(t.welcome('ben').resumed).toBe(true);
    expect(t.state('ann').presence).toEqual(['connected', 'empty', 'connected', 'empty']);
    expect(t.state('ann').seatNames).toEqual(['Ann', null, 'Ben', null]);
  });

  it('a chair a bot holds is swapped, and the bot is told its new seat', () => {
    const t = table();
    t.join('ann');
    const fill = t.bots(2);
    t.join('ben');
    expect(t.seats()).toEqual({ 0: 'ann', 1: fill.botIds[0]!, 2: fill.botIds[1]!, 3: 'ben' });
    // Ben wants to be Ann's partner: the chair opposite her.
    t.server.handle({ kind: 'sit', playerId: 'ben', seat: 2 });
    expect(t.seats()).toEqual({ 0: 'ann', 1: fill.botIds[0]!, 2: 'ben', 3: fill.botIds[1]! });
    expect(t.welcome('ben').seat).toBe(2);
    expect(t.state('ann').presence).toEqual(['connected', 'bot', 'connected', 'bot']);
    expect(t.dealt()).toBe(false);
  });

  it('two people swap, and each is told', () => {
    const t = table();
    for (const id of ['ann', 'ben', 'cy', 'di']) t.join(id);
    expect(t.dealt()).toBe(false);
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 3 });
    expect(t.seats()).toEqual({ 0: 'di', 1: 'ben', 2: 'cy', 3: 'ann' });
    expect(t.welcome('ann').seat).toBe(3);
    expect(t.welcome('di').seat).toBe(0);
    // Sitting where you already sit changes nothing and says nothing.
    const before = t.inboxes.get('ann')!.length;
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 3 });
    expect(t.inboxes.get('ann')!.length).toBe(before);
  });

  it('is refused once the cards are out, and from someone not seated', () => {
    const t = table();
    for (const id of ['ann', 'ben', 'cy', 'di']) t.join(id);
    t.inboxes.set('eve', []);
    t.server.connect('eve', (m) => t.inboxes.get('eve')!.push(m));
    t.server.handle({ kind: 'sit', playerId: 'eve', seat: 1 });
    expect(t.error('eve')?.code).toBe('unknown-player');
    t.server.handle({ kind: 'start', playerId: 'eve' });
    expect(t.error('eve')?.code).toBe('unknown-player');
    t.server.handle({ kind: 'start', playerId: 'ann' });
    expect(t.dealt()).toBe(true);
    t.server.handle({ kind: 'sit', playerId: 'ben', seat: 0 });
    expect(t.error('ben')?.code).toBe('seating-closed');
    expect(t.seats()).toEqual({ 0: 'ann', 1: 'ben', 2: 'cy', 3: 'di' });
  });

  it('a three-player table never gives out its empty fourth chair', () => {
    const t = table({ def: ninetyNine });
    t.join('ann');
    t.join('ben');
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 3 });
    expect(t.error('ann')?.code).toBe('seating-closed');
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 2 });
    expect(t.seats()).toEqual({ 1: 'ben', 2: 'ann' });
    t.join('cy');
    expect(t.welcome('cy').seat).toBe(0);
    expect(t.welcome('cy').seating).toEqual({ full: true, fill: false });
  });
});

describe('seating: dealing with chairs still open', () => {
  it('is refused where the host seats no bots', () => {
    const t = table();
    t.join('ann');
    t.join('ben');
    t.server.handle({ kind: 'start', playerId: 'ann' });
    expect(t.error('ann')?.code).toBe('table-not-full');
    expect(t.dealt()).toBe(false);
  });

  it('has the host seat a bot in each open chair, then deals', () => {
    const asked: number[] = [];
    const t = table({
      onStartRequested: (free) => {
        asked.push(free);
        t.bots(free, 9);
      },
    });
    t.join('ann');
    t.join('ben');
    expect(t.welcome('ben').seating).toEqual({ full: false, fill: true });
    t.server.handle({ kind: 'sit', playerId: 'ben', seat: 2 });
    t.server.handle({ kind: 'start', playerId: 'ann' });
    expect(asked).toEqual([2]);
    expect(t.dealt()).toBe(true);
    expect(t.state('ann').presence).toEqual(['connected', 'bot', 'connected', 'bot']);
    expect(t.state('ben').view).not.toBeNull();
  });
});

describe('seating: persistence and play', () => {
  it('a waiting table comes back from a snapshot still waiting, in the chairs chosen', () => {
    const t = table();
    for (const id of ['ann', 'ben', 'cy', 'di']) t.join(id);
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 2 });
    const snap = JSON.parse(JSON.stringify(t.server.snapshot())) as ReturnType<InProcessServer['snapshot']>;
    const back = InProcessServer.restore({ def: whist, rng: mulberry32(1), seating: true }, snap);
    expect(Object.fromEntries(back.snapshot().seatBindings)).toEqual({ 0: 'cy', 1: 'ben', 2: 'ann', 3: 'di' });
    expect(back.snapshot().hand).toBeNull();
    const inbox: ServerMessage[] = [];
    back.connect('ann', (m) => inbox.push(m));
    back.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'ann', lastStateVersion: 0 });
    const welcome = inbox.find((m): m is ServerWelcome => m.kind === 'welcome')!;
    expect(welcome.seat).toBe(2);
    expect(welcome.seating).toEqual({ full: true, fill: false });
    back.handle({ kind: 'start', playerId: 'ann' });
    expect(back.snapshot().hand).not.toBeNull();
  });

  it('bots and people moved to other chairs play the match to its end', async () => {
    vi.useFakeTimers();
    const t = table({ targetScore: 1 });
    t.join('ann');
    const fill = t.bots(2, 11);
    t.join('ben');
    // Ann takes the first bot's chair, Ben the second's: every seat has changed hands.
    t.server.handle({ kind: 'sit', playerId: 'ann', seat: 1 });
    t.server.handle({ kind: 'sit', playerId: 'ben', seat: 2 });
    expect(t.seats()).toEqual({ 0: fill.botIds[0]!, 1: 'ann', 2: 'ben', 3: fill.botIds[1]! });
    t.server.handle({ kind: 'start', playerId: 'ann' });
    const seqs: Record<string, number> = { ann: 0, ben: 0 };
    for (let step = 0; step < 2000 && !t.server.isOver(); step++) {
      const snap = t.server.snapshot();
      const hand = snap.hand!;
      const seat = hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null;
      const id = seat === null ? undefined : t.seats()[seat];
      if (seat !== null && (id === 'ann' || id === 'ben')) {
        // The person's own view names the seat the server moved them to.
        expect(t.welcome(id).seat).toBe(seat);
        seqs[id]! += 1;
        t.server.handle({ kind: 'move', playerId: id, seq: seqs[id]!, basedOnStateVersion: snap.stateVersion, move: fallbackMove(whist, hand, seat)! });
      } else {
        await vi.advanceTimersByTimeAsync(5);
      }
    }
    expect(t.server.isOver()).toBe(true);
    expect(t.error('ann')).toBeUndefined();
    expect(t.error('ben')).toBeUndefined();
    fill.stop();
  });
});
