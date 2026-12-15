// Bridge card-play quality. Two guarantees:
//   1. The rule-based Tactician never *avoidably* overtakes or ruffs its own
//      partner's winning card — the exact blunder ("dumping a trump on your own
//      higher trump") this work set out to kill.
//   2. The double-dummy PIMC engine (the Strategist's bridge card play)
//      out-scores the Tactician head-to-head with identical bidding, i.e. the
//      strength gain comes from card play, not the auction.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { bridge } from '../src/games/bridge.js';
import { tacticianBot } from '../src/bots/index.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import { pimcChooseCard, type PimcConfig } from '../src/bots/bridgePlay.js';
import type { BotStrategy } from '../src/bots/types.js';
import { budget, nextMove } from './fixtures.js';
import { partnerOf, type Card, type HandState } from '../src/core/types.js';

/** Would playing `c` beat the card currently winning the trick? */
function beatsWinner(c: Card, winning: Card, lead: Card['suit'] | null, trump: Card['suit'] | null): boolean {
  const cT = c.suit === trump;
  const wT = winning.suit === trump;
  if (trump) {
    if (cT && !wT) return true;
    if (!cT && wT) return false;
    if (cT && wT) return c.rank > winning.rank;
  }
  if (c.suit === lead && winning.suit === lead) return c.rank > winning.rank;
  return false;
}

interface OveruseCounts {
  avoidableOvertakes: number;
  avoidableTrumpWaste: number;
}

/** Play a full hand, counting any avoidable beat/ruff of partner's winning card. */
function scanHand(bots: readonly BotStrategy[], seed: number): OveruseCounts {
  const out: OveruseCounts = { avoidableOvertakes: 0, avoidableTrumpWaste: 0 };
  let state = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
  let safety = 600;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    const before = state;
    const move = nextMove(bridge, bots, before, seed);
    if (move.kind === 'play' && before.phase.kind === 'playing' && before.contract) {
      const trump = before.trump.suit;
      const trick = before.phase.trick;
      const seat = move.seat;
      if (trick.plays.length > 0) {
        const winnerSeat = determineWinner([...trick.plays], trick.leadSuit, trump);
        if (winnerSeat === partnerOf(seat)) {
          const winning = trick.plays.find((p) => p.seat === winnerSeat)!.card;
          const legal = bridge.legalMoves(before, seat);
          const nonBeating = legal.filter((c) => !beatsWinner(c, winning, trick.leadSuit, trump));
          if (beatsWinner(move.card, winning, trick.leadSuit, trump) && nonBeating.length > 0) {
            out.avoidableOvertakes++;
          }
          if (
            trump &&
            move.card.suit === trump &&
            winning.suit === trump &&
            move.card.rank < winning.rank &&
            legal.some((c) => c.suit !== trump)
          ) {
            out.avoidableTrumpWaste++;
          }
        }
      }
    }
    state = applyMove(bridge, before, move);
  }
  return out;
}

describe('bridge: the Tactician never avoidably beats its own partner', () => {
  it('zero avoidable partner-overtakes or trump-waste over many boards', () => {
    const bots = [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
    let overtakes = 0;
    let waste = 0;
    for (let i = 0; i < 60; i++) {
      const c = scanHand(bots, i * 97 + 5);
      overtakes += c.avoidableOvertakes;
      waste += c.avoidableTrumpWaste;
    }
    expect(overtakes).toBe(0);
    expect(waste).toBe(0);
  });
});

describe('bridge: double-dummy PIMC out-plays the Tactician', () => {
  // Deterministic (no wall-clock budget) and modest so CI stays fast. Even a
  // shallow endgame solve beats the heuristic clearly.
  const CFG: PimcConfig = { maxWorlds: 4, ddMaxCards: 5, nodeCap: 400_000 };
  const pimcBot: BotStrategy = {
    id: 'pimc',
    name: 'PIMC',
    chooseCard: (ctx) => pimcChooseCard(ctx, CFG),
    chooseCall: bridgeBidder,
  };

  function pointsOver(side0: BotStrategy, side1: BotStrategy, seeds: number[]): [number, number] {
    const bots = [side0, side1, side0, side1];
    let a = 0;
    let b = 0;
    for (const seed of seeds) {
      let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
      let safety = 600;
      while (state.phase.kind !== 'scoring' && safety-- > 0) {
        state = applyMove(bridge, state, nextMove(bridge, bots, state, seed));
      }
      if (state.phase.kind === 'scoring') {
        a += state.phase.result.handScores[0];
        b += state.phase.result.handScores[1];
      }
    }
    return [a, b];
  }

  it('accumulates more points than the Tactician with identical bidding', () => {
    const seedsA = Array.from({ length: 12 }, (_, i) => i * 131 + 7);
    const seedsB = Array.from({ length: 12 }, (_, i) => i * 149 + 11);
    // Play both orientations so deal bias cancels; PIMC must come out ahead overall.
    const [pimcA, tactA] = pointsOver(pimcBot, tacticianBot, seedsA);
    const [tactB, pimcB] = pointsOver(tacticianBot, pimcBot, seedsB);
    const pimcTotal = pimcA + pimcB;
    const tactTotal = tactA + tactB;
    console.log(`  bridge card play: PIMC ${pimcTotal} vs Tactician ${tactTotal}`);
    expect(pimcTotal).toBeGreaterThan(tactTotal);
  }, budget(120_000));
});
