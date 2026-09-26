// The seat steward (V3_HARDENING_PLAN B2): an away seat gets a grace period,
// then a stand-in bot under the same playerId; the human's return supersedes
// it. Driven against a real InProcessServer with three fill bots and fake
// timers (bot moves are timer-deferred, so a tick is one millisecond).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whist } from '../../src/games/index.js';
import {
  InProcessServer,
  attachSeatSteward,
  fillSeatsWithBots,
  type BotFillHandle,
  type SeatStewardHandle,
} from '../../src/server/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ServerMessage } from '../../src/wire/types.js';

const GRACE = 90_000;

interface Harness {
  readonly server: InProcessServer;
  readonly fill: BotFillHandle;
  readonly steward: SeatStewardHandle;
  readonly inbox: ServerMessage[];
  readonly takeovers: string[];
  readonly standDowns: string[];
  /** Attach a sink for 'me' and handshake (join first time, rejoin after). */
  attach(): void;
  /** Drop 'me' as a transport would: server.disconnect then noteDisconnect. */
  drop(): void;
  /** Return as a transport would: noteReconnect, connect, rejoin. */
  comeBack(): void;
}

function harness(seed = 1, targetScore?: number): Harness {
  const server = new InProcessServer({
    def: whist,
    rng: mulberry32(seed),
    ...(targetScore !== undefined ? { targetScore } : {}),
  });
  const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: seed + 100 });
  const takeovers: string[] = [];
  const standDowns: string[] = [];
  const steward = attachSeatSteward(server, {
    def: whist,
    awayGraceMs: GRACE,
    seed: seed + 200,
    onTakeover: (id, seat) => takeovers.push(`${id}@${seat}`),
    onStandDown: (id, seat) => standDowns.push(`${id}@${seat}`),
  });
  const inbox: ServerMessage[] = [];
  let joined = false;
  return {
    server,
    fill,
    steward,
    inbox,
    takeovers,
    standDowns,
    attach() {
      server.connect('me', (m) => inbox.push(m));
      if (!joined) {
        server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'me' });
        joined = true;
      } else {
        server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'me', lastStateVersion: 0 });
      }
    },
    drop() {
      server.disconnect('me');
      steward.noteDisconnect('me');
    },
    comeBack() {
      steward.noteReconnect('me');
      this.attach();
    },
  };
}

const currentPlayer = (server: InProcessServer): number | null => {
  const snap = server.snapshot();
  const phase = snap.hand?.phase;
  return phase && phase.kind === 'playing' ? phase.currentPlayer : null;
};
const version = (server: InProcessServer): number => server.snapshot().stateVersion;

/** Let the timer-deferred bots act until it is seat 3's turn (bounded). */
async function untilOurTurn(server: InProcessServer): Promise<void> {
  for (let i = 0; i < 12 && currentPlayer(server) !== 3; i++) await vi.advanceTimersByTimeAsync(1);
  expect(currentPlayer(server)).toBe(3);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('seat steward: grace, then a stand-in', () => {
  it('waits the full grace with the seat "away", then a stand-in plays the seat', async () => {
    const h = harness();
    h.attach();
    await untilOurTurn(h.server);
    const v0 = version(h.server);

    h.drop();
    expect(h.server.presence()[3]).toBe('away');
    await vi.advanceTimersByTimeAsync(GRACE - 1);
    // Nothing moved: the seat is waiting for its player.
    expect(version(h.server)).toBe(v0);
    expect(h.takeovers).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(h.takeovers).toEqual(['me@3']);
    expect(h.server.presence()[3]).toBe('bot');
    expect(h.steward.isStandingIn('me')).toBe(true);
    // The stand-in acts on the seat's turn and the table moves on.
    await vi.advanceTimersByTimeAsync(5);
    expect(version(h.server)).toBeGreaterThan(v0);
    expect(currentPlayer(h.server)).not.toBe(3);
    h.steward.stop();
    h.fill.stop();
  });

  it('a mid-match leave skips the grace: the stand-in plays at once (wire v3)', async () => {
    const h = harness();
    h.attach();
    await untilOurTurn(h.server);
    const v0 = version(h.server);
    h.server.handle({ kind: 'leave', playerId: 'me' });
    expect(h.takeovers).toEqual(['me@3']);
    expect(h.server.seatOf('me')).toBe(3); // the seat is kept, not freed
    expect(h.server.presence()[3]).toBe('bot');
    await vi.advanceTimersByTimeAsync(5);
    expect(version(h.server)).toBeGreaterThan(v0);
    // Coming back under the same id supersedes the stand-in, as after a drop.
    h.comeBack();
    expect(h.standDowns).toEqual(['me@3']);
    expect(h.server.presence()[3]).toBe('connected');
    h.steward.stop();
    h.fill.stop();
  });

  it('a return inside the grace cancels it; no stand-in ever appears', async () => {
    const h = harness();
    h.attach();
    await untilOurTurn(h.server);
    const v0 = version(h.server);
    h.drop();
    await vi.advanceTimersByTimeAsync(GRACE / 2);
    h.comeBack();
    expect(h.server.presence()[3]).toBe('connected');
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(h.takeovers).toEqual([]);
    expect(version(h.server)).toBe(v0); // still our turn, still waiting for us
    expect(currentPlayer(h.server)).toBe(3);
    h.steward.stop();
    h.fill.stop();
  });

  it('a return after the takeover stands the stand-in down: the seat is the human\'s again and the bot never moves for it', async () => {
    const h = harness();
    h.attach();
    await untilOurTurn(h.server);
    h.drop();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.takeovers).toEqual(['me@3']);
    // Let the stand-in play a couple of tricks' worth, then come back on our
    // turn.
    await untilOurTurn(h.server);
    await vi.advanceTimersByTimeAsync(2);
    await untilOurTurn(h.server);
    const vBack = version(h.server);

    h.comeBack();
    expect(h.standDowns).toEqual(['me@3']);
    expect(h.steward.isStandingIn('me')).toBe(false);
    expect(h.server.isBotDriven('me')).toBe(false);
    expect(h.server.presence()[3]).toBe('connected');
    const welcome = h.inbox.filter((m) => m.kind === 'welcome').at(-1)!;
    expect(welcome.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome.kind === 'welcome' && welcome.seat).toBe(3);
    expect(welcome.kind === 'welcome' && welcome.presence).toEqual(['bot', 'bot', 'bot', 'connected']);

    // The stand-in is gone: the seat waits for the human now.
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(version(h.server)).toBe(vBack);
    expect(currentPlayer(h.server)).toBe(3);
    h.steward.stop();
    h.fill.stop();
  });

  it('ignores spectators, strangers, fill bots and a seat already on the clock', async () => {
    const h = harness();
    h.attach();
    h.server.connect('watcher', () => {});
    h.server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    h.server.disconnect('watcher');
    h.steward.noteDisconnect('watcher');
    h.steward.noteDisconnect('nobody');
    for (const id of h.fill.botIds) h.steward.noteDisconnect(id);
    // Twice for the same seat arms once.
    h.drop();
    h.steward.noteDisconnect('me');
    await vi.advanceTimersByTimeAsync(GRACE + 5);
    expect(h.takeovers).toEqual(['me@3']);
    h.steward.stop();
    h.fill.stop();
  });

  it('a player who re-attached without telling the steward is not taken over', async () => {
    const h = harness();
    h.attach();
    h.drop();
    // A transport that only re-connected the sink (no noteReconnect).
    h.server.connect('me', (m) => h.inbox.push(m));
    await vi.advanceTimersByTimeAsync(GRACE + 5);
    expect(h.takeovers).toEqual([]);
    expect(h.server.presence()[3]).toBe('connected');
    h.steward.stop();
    h.fill.stop();
  });

  it('stop() cancels a grace and stands every stand-in down', async () => {
    const h = harness();
    h.attach();
    await untilOurTurn(h.server);
    h.drop();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.steward.standingIn()).toEqual(['me']);
    h.steward.stop();
    expect(h.steward.standingIn()).toEqual([]);
    expect(h.server.isBotDriven('me')).toBe(false);
    expect(h.server.presence()[3]).toBe('away');
    // Nothing fires after stop, even a grace armed before it.
    h.steward.noteDisconnect('me');
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(h.takeovers).toEqual(['me@3']);
    h.fill.stop();
  });

  it('a concluded match gets no stand-in', async () => {
    // First to 3 tricks: the hand the stand-in plays out also ends the match.
    const h = harness(1, 3);
    h.attach();
    await untilOurTurn(h.server);
    h.drop();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.takeovers).toEqual(['me@3']);
    // Four bots now: the hand plays out and the match concludes.
    await vi.runAllTimersAsync();
    expect(h.server.isOver()).toBe(true);
    // The player looks in on the result and leaves again: nothing to play.
    h.comeBack();
    expect(h.steward.isStandingIn('me')).toBe(false);
    h.drop();
    expect(h.server.presence()[3]).toBe('away');
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(h.takeovers).toEqual(['me@3']);
    expect(h.server.isBotDriven('me')).toBe(false);
    h.steward.stop();
    h.fill.stop();
  });
});

describe('seat steward: after a restore', () => {
  it('armAllAway starts the grace for every seated human with no sink; a reconnect cancels it', async () => {
    const h = harness(3);
    h.attach();
    await untilOurTurn(h.server);
    const snap = h.server.snapshot();
    h.steward.stop();
    h.fill.stop();

    // A fresh process: bots re-seat as bots, the human is bound but absent.
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(99) }, snap);
    const fill = fillSeatsWithBots(restored, { def: whist, count: 3, seed: 5, resume: h.fill.botIds });
    const takeovers: string[] = [];
    const steward = attachSeatSteward(restored, {
      def: whist,
      awayGraceMs: GRACE,
      seed: 9,
      onTakeover: (id, seat) => takeovers.push(`${id}@${seat}`),
    });
    steward.armAllAway();
    expect(restored.presence()).toEqual(['bot', 'bot', 'bot', 'away']);

    // Nobody comes back: the stand-in takes the human's seat and play resumes.
    const v0 = restored.snapshot().stateVersion;
    await vi.advanceTimersByTimeAsync(GRACE + 5);
    expect(takeovers).toEqual(['me@3']);
    expect(restored.snapshot().stateVersion).toBeGreaterThan(v0);
    steward.stop();
    fill.stop();
  });
});
