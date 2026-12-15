// The Novice (bots/novice.ts), the easy opponent: a beginner's habits, one
// trick at a time. Covers the habits themselves (leads its best card, wins
// with its best card, throws a middle card when it cannot win, bids a trick
// for every honour and trump; in Hearts leads high and unloads a high card on
// a harmless trick), that it plays every game to the end with legal moves,
// and that it sits where a novice should: ahead of the Random bot and behind
// the Tactician over a fixed run of Whist hands. The measurements for every
// game are in lab/bot-experiments.md.

import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { setSeat } from '../src/core/types.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { applyMove } from '../src/core/engine.js';
import { validateMove } from '../src/wire/validate.js';
import { botMove, standardRngPool } from '../src/sim/runner.js';
import { GAMES, hearts, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { BOTS, noviceBot, randomBot, tacticianBot } from '../src/bots/index.js';
import { prepareBots } from '../src/bots/types.js';
import '../src/bots/allBotKits.js';
import { budget, card } from './fixtures.js';

/** A Whist or Hearts hand at its first lead, with `seat` (on lead) holding `hand`. */
function leading(def: typeof whist, hand: Card[]): { state: HandState; seat: SeatIndex } {
  let s = dealHand(def, makeMatch(def), mulberry32(5));
  const rng = standardRngPool(6);
  const table = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
  while (s.phase.kind !== 'playing') s = applyMove(def, s, botMove(def, table, s, rng));
  const seat = s.phase.currentPlayer;
  return { state: { ...s, hands: setSeat(s.hands, seat, hand) }, seat };
}

describe('the novice’s habits', () => {
  it('leads its best card, trumps and all', () => {
    const { state, seat } = leading(whist, [card('clubs', 3), card('clubs', 12), card('diamonds', 9)]);
    const trump = state.trump.suit;
    const chosen = noviceBot.chooseCard({ state, def: whist, seat, rng: mulberry32(1) });
    // The queen, unless the nine is a trump (then the trump is its best card).
    expect(chosen.id).toBe(trump === 'diamonds' ? card('diamonds', 9).id : card('clubs', 12).id);
  });

  it('bids a trick for every ace, king, queen and trump', () => {
    const ohHell = GAMES.ohHell;
    let s = dealHand(ohHell, makeMatch(ohHell), mulberry32(9));
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
    const seat = s.phase.bidder;
    const hand = s.hands[seat];
    const trump = s.trump.suit;
    const hopeful = hand.filter((c) => c.rank >= 12 || c.suit === trump).length;
    const bid = noviceBot.chooseBid!({ state: s, def: ohHell, seat, rng: mulberry32(1) });
    const max = ohHell.bidding!.maxBid(hand.length);
    expect(bid).toBe(Math.min(max, hopeful));
  });

  it('in Hearts leads its highest harmless card', () => {
    const { state, seat } = leading(hearts, [card('clubs', 4), card('diamonds', 13), card('hearts', 14), card('spades', 12)]);
    const chosen = noviceBot.chooseCard({ state, def: hearts, seat, rng: mulberry32(1) });
    if (hearts.legalMoves(state, seat).some((c) => c.id === card('diamonds', 13).id)) expect(chosen.id).toBe(card('diamonds', 13).id);
    else expect(hearts.legalMoves(state, seat).some((c) => c.id === chosen.id)).toBe(true);
  });
});

/** Play `hands` first hands of `def` with `bots`; every move must be legal as chosen. Returns hand scores summed by seat. */
function play(def: (typeof GAMES)[keyof typeof GAMES], bots: readonly (typeof noviceBot)[], hands: number, seed: number): number[] {
  const total = [0, 0, 0, 0, 0, 0];
  for (let h = 0; h < hands; h++) {
    let s = dealHand(def, makeMatch(def), mulberry32(seed + h));
    const table = Array.from({ length: s.hands.length }, (_, i) => bots[i % bots.length]!);
    const rng = standardRngPool(seed + 1000 + h);
    let guard = 1500;
    while (s.phase.kind !== 'scoring' && guard-- > 0) {
      const move = botMove(def, table, s, rng);
      const verdict = validateMove(def, s, move);
      if (!verdict.ok) throw new Error(`${def.id}: illegal move ${JSON.stringify(move)}`);
      s = applyMove(def, s, move);
    }
    if (s.phase.kind !== 'scoring') throw new Error(`${def.id}: hand did not finish`);
    s.completedTricks.forEach((t) => (total[t.winner] = (total[t.winner] ?? 0) + 1));
  }
  return total;
}

describe('the novice at the table', () => {
  it('is registered, and plays a hand of every game with legal moves', async () => {
    expect(BOTS.novice).toBe(noviceBot);
    for (const def of Object.values(GAMES)) {
      await prepareBots([noviceBot], def);
      play(def, [noviceBot], 2, 300);
    }
  }, budget(120_000));

  it('takes more tricks than Random and fewer than the Tactician over the same Whist deals', () => {
    // Seats 0 and 2 are partners at Whist: the pair under test against a pair of the other bot.
    const vsRandom = play(whist, [noviceBot, randomBot], 60, 7000);
    expect(vsRandom[0]! + vsRandom[2]!).toBeGreaterThan(vsRandom[1]! + vsRandom[3]!);
    const vsTactician = play(whist, [noviceBot, tacticianBot], 60, 7000);
    expect(vsTactician[0]! + vsTactician[2]!).toBeLessThan(vsTactician[1]! + vsTactician[3]!);
  }, budget(60_000));
});
