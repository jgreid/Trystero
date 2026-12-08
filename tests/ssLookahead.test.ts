// The Sloppy Seconds Tactician's lookahead (bots/ssLookahead.ts, balance pass
// 2026-12-05): always a legal card, reproducible for a seeded RNG, the
// standings potential reads second place the way the scorer does, and the
// Forecaster's rollouts still use the cheap per-card heuristic.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { sloppySeconds } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { ssHeuristicCard, ssLookaheadCard, ssPotential } from '../src/bots/ssLookahead.js';
import { tacticianBot, tacticianPlayoutCard } from '../src/bots/tactician.js';

const def = sloppySeconds;
const deal = (seed: number): HandState => dealHand(def, makeMatch(def), mulberry32(seed));
const turn = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'playing') throw new Error('not playing');
  return s.phase.currentPlayer;
};

describe('Sloppy Seconds lookahead', () => {
  it('plays a legal card on every decision of whole hands', () => {
    for (const seed of [1, 2, 3]) {
      let s = deal(seed);
      const rng = mulberry32(seed + 100);
      while (s.phase.kind === 'playing') {
        const seat = turn(s);
        const card = ssLookaheadCard(def, s, seat, rng);
        expect(def.legalMoves(s, seat).some((c) => c.id === card.id)).toBe(true);
        s = applyMove(def, s, { kind: 'play', seat, card });
      }
      expect(s.phase.kind).toBe('scoring');
    }
  });

  it('is reproducible for the same RNG seed', () => {
    let s = deal(7);
    for (let i = 0; i < 5; i++) s = applyMove(def, s, { kind: 'play', seat: turn(s), card: ssHeuristicCard(def, s, turn(s)) });
    const a = ssLookaheadCard(def, s, turn(s), mulberry32(42));
    const b = ssLookaheadCard(def, s, turn(s), mulberry32(42));
    expect(a.id).toBe(b.id);
  });

  it('is the Tactician’s card in Sloppy Seconds, while its rollout card stays the heuristic', () => {
    const s = deal(9);
    const seat = turn(s);
    expect(tacticianBot.chooseCard({ state: s, def, seat, rng: mulberry32(5) }).id).toBe(
      ssLookaheadCard(def, s, seat, mulberry32(5)).id,
    );
    expect(tacticianPlayoutCard({ state: s, def, seat, rng: mulberry32(5) }).id).toBe(ssHeuristicCard(def, s, seat).id);
  });

  it('values second place: with nothing left to play, the potential is the scorer’s credit gap', () => {
    // Seat 0 has the most hearts (13 points), seat 1 the second most (12): seat 1 credits 12.
    const h = (rank: number): Card => ({ id: `h${rank}`, suit: 'hearts', rank } as Card);
    const base = deal(1);
    const s: HandState = {
      ...base,
      hands: [[], [], [], []],
      wonCards: [[h(13)], [h(12)], [h(3)], []],
      phase: { ...base.phase, kind: 'playing', currentPlayer: 0, trick: { plays: [], leadSuit: null } } as HandState['phase'],
    };
    // Every other hand is raised to the 5-point floor (the published rule).
    expect(ssPotential(s, 1, mulberry32(1), 4, 3)).toBe(12 - (5 + 5 + 5) / 3);
    // Seat 0 is first (credits nothing, so scores the floor) and trails the others' mean.
    expect(ssPotential(s, 0, mulberry32(1), 4, 3)).toBeCloseTo(5 - (12 + 5 + 5) / 3);
    // House rule "a blank hand scores nothing": blanks stay at 0.
    const old: HandState = { ...s, houseRules: { blankScoresNothing: true } };
    expect(ssPotential(old, 1, mulberry32(1), 4, 3)).toBe(12 - (0 + 0 + 0) / 3);
    expect(ssPotential(old, 0, mulberry32(1), 4, 3)).toBeCloseTo(0 - 12 / 3);
  });
});
