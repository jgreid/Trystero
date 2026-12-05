// Ninety-Nine and the engine seams it needs: a three-player table (seat 3 is
// a permanently empty chair), the bid-by-discard pass (three cards laid aside
// whose suits are the bid), hidden bids and their wire projection, the
// declare / reveal premiums and which one stands, scoring, the trump that
// follows last hand's successes, determinization of hidden discards, and
// whole bot-played matches.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch, resolvePremium } from '../src/core/engine.js';
import type { Card, HandState, MatchState, SeatIndex } from '../src/core/types.js';
import { playingSeats } from '../src/core/types.js';
import { ninetyNine } from '../src/games/index.js';
import { bidOfDiscards, ninetyNineAux, PREMIUM_VALUE, SUCCESS_BONUS } from '../src/games/ninetyNine.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { forecasterBot, randomBot, saboteurBot, specialistBot, tacticianBot } from '../src/bots/index.js';
import { heuristicDiscard } from '../src/bots/bidByDiscard.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { playMatch, playOut, standardRngPool } from '../src/sim/runner.js';

const T = tacticianBot;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank: rank as Card['rank'], id: `${suit}-${rank}` });

const deal = (seed = 1, match: MatchState = makeMatch(ninetyNine)): HandState =>
  dealHand(ninetyNine, match, mulberry32(seed));

/** Every seat discards its first three cards, with the given premiums. */
function discardAll(s: HandState, premiums: Partial<Record<SeatIndex, 'declare' | 'reveal'>> = {}): HandState {
  for (const seat of [0, 1, 2] as const) {
    const premium = premiums[seat];
    s = applyMove(ninetyNine, s, {
      kind: 'passSelect',
      seat,
      cards: s.hands[seat].slice(0, 3),
      ...(premium !== undefined ? { premium } : {}),
    });
  }
  return s;
}

describe('a three-player table', () => {
  it('has three chairs in play', () => {
    expect(playingSeats(ninetyNine)).toEqual([0, 1, 2]);
  });

  it('deals 12 cards each from the 36-card piquet pack and none to the empty chair', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 12, 0]);
    expect(s.seatsInPlay).toEqual([true, true, true, false]);
    const all = s.hands.flat();
    expect(new Set(all.map((x) => x.id)).size).toBe(36);
    expect(all.every((x) => x.rank >= 6 && x.rank <= 14)).toBe(true);
  });

  it('opens with the discard pass, the empty chair already committed', () => {
    const s = deal();
    expect(s.phase.kind).toBe('passing');
    if (s.phase.kind !== 'passing') return;
    expect(s.phase.pass.direction).toBe('discard');
    expect(s.phase.pass.selections).toEqual([null, null, null, []]);
  });

  it('plays nine three-card tricks', () => {
    const s = playOut(ninetyNine, [T, T, T, T], deal(3), standardRngPool(3));
    expect(s.phase.kind).toBe('scoring');
    expect(s.completedTricks).toHaveLength(9);
    for (const t of s.completedTricks) {
      expect(t.plays).toHaveLength(3);
      expect(t.plays.some((p) => p.seat === 3)).toBe(false);
    }
  });
});

describe('bid by discard', () => {
  it('reads a bid from the suits: ♦ 0, ♠ 1, ♥ 2, ♣ 3', () => {
    expect(bidOfDiscards([c('diamonds', 6), c('diamonds', 7), c('diamonds', 8)])).toBe(0);
    expect(bidOfDiscards([c('spades', 6), c('hearts', 7), c('clubs', 8)])).toBe(6);
    expect(bidOfDiscards([c('clubs', 6), c('clubs', 7), c('clubs', 8)])).toBe(9);
  });

  it('turns the discards into hidden bids and starts play with nine cards each', () => {
    const s0 = deal(5);
    const s = discardAll(s0);
    expect(s.phase.kind).toBe('playing');
    expect(s.hands.map((h) => h.length)).toEqual([9, 9, 9, 0]);
    for (const seat of [0, 1, 2] as const) {
      expect(s.discards?.[seat]).toEqual(s0.hands[seat].slice(0, 3));
      expect(s.bids[seat]).toBe(bidOfDiscards(s0.hands[seat].slice(0, 3)));
    }
    expect(s.hiddenBids).toEqual([true, true, true, false]);
    expect(s.premium ?? null).toBeNull();
  });

  it('rejects a discard of the wrong size', () => {
    const s = deal(5);
    expect(() =>
      applyMove(ninetyNine, s, { kind: 'passSelect', seat: 0, cards: s.hands[0].slice(0, 2) }),
    ).toThrow();
  });

  it('clears the secrecy at the end of the hand', () => {
    const s = playOut(ninetyNine, [T, T, T, T], deal(6), standardRngPool(6));
    expect(s.phase.kind).toBe('scoring');
    expect(s.hiddenBids?.some(Boolean) ?? false).toBe(false);
  });
});

describe('premiums', () => {
  it('a reveal beats a declaration; ties go to the seat nearest the dealer\'s left', () => {
    expect(resolvePremium([null, null, null, null], 0)).toBeNull();
    expect(resolvePremium(['declare', 'reveal', null, null], 0)).toEqual({ seat: 1, kind: 'reveal' });
    expect(resolvePremium(['declare', null, 'declare', null], 0)).toEqual({ seat: 2, kind: 'declare' });
    expect(resolvePremium(['declare', null, 'declare', null], 1)).toEqual({ seat: 2, kind: 'declare' });
    expect(resolvePremium(['declare', null, 'declare', null], 2)).toEqual({ seat: 0, kind: 'declare' });
  });

  it('a declarer\'s bid is public, the others stay hidden', () => {
    const s = discardAll(deal(7), { 1: 'declare' });
    expect(s.premium).toEqual({ seat: 1, kind: 'declare' });
    expect(s.hiddenBids).toEqual([true, false, true, false]);
    expect(s.exposedSeat ?? null).toBeNull();
  });

  it('a revealer also plays with their hand face up', () => {
    const s = discardAll(deal(7), { 2: 'reveal', 0: 'declare' });
    expect(s.premium).toEqual({ seat: 2, kind: 'reveal' });
    expect(s.hiddenBids).toEqual([true, true, false, false]);
    expect(s.exposedSeat).toBe(2);
  });
});

describe('the wire keeps hidden bids hidden', () => {
  const s = discardAll(deal(8), { 0: 'declare' });

  it('a player sees their own bid and discards, and the declarer\'s', () => {
    const v = projectHandFor(s, 1);
    expect(v.bids[1]).toBe(s.bids[1]);
    expect(v.discards?.[1]).toEqual(s.discards?.[1]);
    expect(v.bids[0]).toBe(s.bids[0]);
    expect(v.bids[2]).toBeNull();
    expect(v.discards?.[2]).toBeNull();
    expect(v.premium).toEqual({ seat: 0, kind: 'declare' });
  });

  it('a spectator sees only the public bid', () => {
    const v = projectForSpectator(s);
    expect(v.bids[0]).toBe(s.bids[0]);
    expect(v.bids[1]).toBeNull();
    expect(v.bids[2]).toBeNull();
  });

  it('no projection carries a hidden discard\'s cards anywhere', () => {
    const secret = s.discards![2]!.map((x) => x.id);
    const json = JSON.stringify(projectHandFor(s, 1));
    for (const id of secret) expect(json).not.toContain(id);
  });
});

describe('scoring', () => {
  /** A finished bot-played hand with no premium. */
  function scored() {
    let s = deal(9);
    s = discardAll(s);
    s = playOut(ninetyNine, [T, T, T, T], s, standardRngPool(9));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    const tricks = [0, 0, 0, 0];
    for (const t of s.completedTricks) tricks[t.winner]!++;
    return { s, tricks, result: s.phase.result };
  }

  it('one point a trick, plus the bonus shared out by the number of successes', () => {
    const { s, tricks, result } = scored();
    const made = [0, 1, 2].map((seat) => s.bids[seat] === tricks[seat]);
    const bonus = SUCCESS_BONUS[made.filter(Boolean).length]!;
    for (const seat of [0, 1, 2] as const) {
      expect(result.handScores[seat]).toBe(tricks[seat]! + (made[seat] ? bonus : 0));
    }
    expect(result.handScores[3]).toBe(0);
    expect(tricks.slice(0, 3).reduce((a, b) => a + b, 0)).toBe(9);
  });

  it('a premium pays its maker on success, or each opponent on failure', () => {
    for (let seed = 0; seed < 12; seed++) {
      let s = deal(seed);
      s = discardAll(s, { 0: 'declare' });
      s = playOut(ninetyNine, [T, T, T, T], s, standardRngPool(seed));
      if (s.phase.kind !== 'scoring') throw new Error('not scored');
      const b = s.phase.result.breakdown;
      const made = (b[0] as { made: boolean }).made;
      expect((b[0] as { premium: number }).premium).toBe(made ? PREMIUM_VALUE.declare : 0);
      expect((b[1] as { premium: number }).premium).toBe(made ? 0 : PREMIUM_VALUE.declare);
      expect((b[2] as { premium: number }).premium).toBe(made ? 0 : PREMIUM_VALUE.declare);
      expect(b[3]).toEqual({ emptySeat: true });
    }
  });
});

describe('trump follows last hand\'s successes', () => {
  it('hand 1 is played without trumps', () => {
    expect(deal().trump.suit).toBeNull();
  });

  it('0 ♦, 1 ♠, 2 ♥, 3 ♣', () => {
    const suits = [0, 1, 2, 3].map(
      (n) => deal(1, { ...makeMatch(ninetyNine), handNumber: 2, aux: { ninetyNine: { lastSuccesses: n } } }).trump.suit,
    );
    expect(suits).toEqual(['diamonds', 'spades', 'hearts', 'clubs']);
  });

  it('finalizeHand records the successes for the next deal', () => {
    let s = deal(11);
    s = playOut(ninetyNine, [T, T, T, T], s, standardRngPool(11));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    const { breakdown } = s.phase.result;
    const made = [0, 1, 2].filter((seat) => (breakdown[seat] as { made: boolean }).made).length;
    const after = finalizeHand(ninetyNine, s, makeMatch(ninetyNine));
    expect(ninetyNineAux(after.aux).lastSuccesses).toBe(made);
  });
});

describe('determinize resamples hidden discards', () => {
  it('keeps my own discard and the public one, and redraws the hidden one from unseen cards', () => {
    const s = discardAll(deal(12), { 1: 'declare' });
    const d = determinize(ninetyNine, s, 0, mulberry32(3));
    expect(d.discards?.[0]).toEqual(s.discards?.[0]);
    expect(d.discards?.[1]).toEqual(s.discards?.[1]);
    expect(d.bids[1]).toBe(s.bids[1]);
    const hidden = d.discards?.[2] ?? [];
    expect(hidden).toHaveLength(3);
    expect(d.bids[2]).toBe(bidOfDiscards(hidden));
    // The sampled world is a whole pack: every card once, across hands and discards.
    const ids = [...d.hands.flat(), ...(d.discards ?? []).flatMap((x) => x ?? [])].map((x) => x.id);
    expect(new Set(ids).size).toBe(36);
    expect(ids).toHaveLength(36);
  });
});

describe('bots', () => {
  it('the heuristic discard is three of my cards and a legal premium', () => {
    const s = deal(13);
    for (const seat of [0, 1, 2] as const) {
      const choice = heuristicDiscard({ def: ninetyNine, state: s, seat, rng: mulberry32(seat) } as never);
      expect(choice.cards).toHaveLength(3);
      for (const x of choice.cards) expect(s.hands[seat].some((h) => h.id === x.id)).toBe(true);
      expect([undefined, null, 'declare', 'reveal']).toContain(choice.premium);
    }
  });

  it.each([
    ['tactician', tacticianBot],
    ['specialist', specialistBot],
    ['random', randomBot],
    ['saboteur', saboteurBot],
  ] as const)('%s plays whole matches to 100 with one winner', (_n, bot) => {
    for (const seed of [1, 2]) {
      const run = playMatch(ninetyNine, [bot, bot, bot, bot], seed);
      expect(run.decided).toBe(true);
      expect(run.winners).toHaveLength(1);
      expect(run.winners[0]).not.toBe(3);
      expect(run.scores[3]).toBe(0);
      expect(Math.max(...run.scores.slice(0, 3))).toBeGreaterThanOrEqual(100);
    }
  });

  it('the search bot plays a hand legally', () => {
    const s = playOut(ninetyNine, [forecasterBot, T, T, T], deal(14), standardRngPool(14));
    expect(s.phase.kind).toBe('scoring');
  });
});
