// The shared headless game loop (src/sim/runner.ts): whose turn, the standard
// RNG pool, and matches that rotate the dealer and advance the hand number.
import { describe, expect, it } from 'vitest';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { diminishingWhist, euchre, hearts, ohHell, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { actorOf, playHand, playMatch, standardRngPool } from '../src/sim/runner.js';

const TACT = [tacticianBot, tacticianBot, tacticianBot, tacticianBot] as const;

describe('actorOf', () => {
  it('names the bidder, the passer, the trump caller and the player on turn', () => {
    const bid = dealHand(ohHell, makeMatch(ohHell), mulberry32(1));
    expect(bid.phase.kind).toBe('bidding');
    expect(actorOf(bid)).toEqual({ seat: bid.phase.kind === 'bidding' ? bid.phase.bidder : -1, stream: 'bid' });

    const pass = dealHand(hearts, makeMatch(hearts), mulberry32(1));
    expect(pass.phase.kind).toBe('passing');
    expect(actorOf(pass)).toEqual({ seat: 0, stream: 'pass' });

    const call = dealHand(euchre, makeMatch(euchre), mulberry32(1));
    expect(call.phase.kind).toBe('trumpSelection');
    expect(actorOf(call).stream).toBe('bid');

    const play = dealHand(whist, makeMatch(whist), mulberry32(1));
    expect(play.phase.kind).toBe('playing');
    expect(actorOf(play)).toEqual({ seat: play.phase.kind === 'playing' ? play.phase.currentPlayer : -1, stream: 'play' });
  });

  it('refuses the scoring phase', () => {
    const done = playHand(whist, TACT, makeMatch(whist), 3);
    expect(() => actorOf(done)).toThrow(/scoring/);
  });
});

describe('standardRngPool', () => {
  it('hands each (stream, seat) its own stream that advances across calls', () => {
    const pool = standardRngPool(40);
    const a = pool(0, 'play');
    const first = a.next();
    expect(pool(0, 'play')).toBe(a);
    expect(pool(0, 'play').next()).not.toBe(first);
    expect(pool(1, 'play')).not.toBe(a);
    expect(pool(0, 'bid')).not.toBe(a);
    // The bench's and fixtures' historical seeding: seed + {0, 100, 1000} + seat.
    expect(standardRngPool(40)(2, 'pass').next()).toBe(mulberry32(142).next());
  });
});

describe('playMatch', () => {
  it('rotates the dealer and advances the hand number, as a table does', () => {
    const run = playMatch(whist, TACT, 5, { handCap: 9, keepHands: true });
    expect(run.handStates.map((h) => h.handNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].slice(0, run.hands));
    expect(run.handStates.map((h) => h.dealer)).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0].slice(0, run.hands));
  });

  it("deals Hearts' pass rotation and Diminishing Whist's shrinking hands in order", () => {
    const h = playMatch(hearts, TACT, 7, { handCap: 4, keepHands: true });
    // Where seat 0's three cards went: left (seat 1), right (3), across (2), held.
    expect(h.handStates.map((s) => s.passLog?.[0]?.to ?? null)).toEqual([1, 3, 2, null]);

    const d = playMatch(diminishingWhist, TACT, 7, { handCap: 7, keepHands: true });
    expect(d.handStates.map((s) => s.completedTricks.length)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it('accumulates to the target and names the winners', () => {
    const run = playMatch(whist, [tacticianBot, randomBot, randomBot, randomBot], 11);
    expect(run.decided).toBe(true);
    expect(run.winners.length).toBeGreaterThan(0);
    const best = Math.max(...run.scores);
    for (const w of run.winners) expect(run.scores[w]).toBe(best);
    expect(best).toBeGreaterThanOrEqual(run.match.targetScore);
  });

  it('is a pure function of its seed', () => {
    const a = playMatch(ohHell, TACT, 99, { handCap: 5 });
    const b = playMatch(ohHell, TACT, 99, { handCap: 5 });
    expect(b.scores).toEqual(a.scores);
    expect(b.hands).toBe(a.hands);
  });

  it('stops at the hand cap when nobody reaches the target', () => {
    const run = playMatch(whist, TACT, 3, { handCap: 2 });
    expect(run.hands).toBe(2);
    expect(run.decided).toBe(false);
    expect(run.winners).toEqual([]);
    expect(run.handStates).toEqual([]);
  });
});
