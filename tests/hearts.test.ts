// Hearts against the standard rules (canonical-rules pass, 2026-12-07).
// Covers the shooter's choice after a moon (26 to the other three, or 26 off
// the shooter's own score when adding would end the match against them:
// `heartsMoonChoice`), the jack-of-diamonds house rule (−10 to its taker, read
// from the hand's own `houseRules`), and that a hand's house rules reach the
// seat and spectator views and survive reconstruction.

import { describe, expect, it } from 'vitest';
import { dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, MatchState, SeatTuple } from '../src/core/types.js';
import { cutthroatWhist, hearts } from '../src/games/index.js';
import { HEARTS_JACK_OF_DIAMONDS } from '../src/modules/scoring.js';
import { mulberry32 } from '../src/modules/prng.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { card, scoringState } from './fixtures.js';

const hearts13 = Array.from({ length: 13 }, (_, i) => card('hearts', i + 2));
const moonBy = (seat: number): SeatTuple<readonly Card[]> => {
  const wc: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  wc[seat] = [...hearts13, card('spades', 12)];
  return wc;
};

/** A finished hand with `won` captured, scored by Hearts itself. */
function scored(won: SeatTuple<readonly Card[]>, rules?: Record<string, boolean>): HandState {
  const base = { ...scoringState(won), ...(rules ? { houseRules: rules } : {}) };
  return { ...base, phase: { kind: 'scoring', result: hearts.scoring(base) } };
}

const matchAt = (scores: SeatTuple<number>): MatchState => ({ ...makeMatch(hearts), cumulativeScores: scores });

describe('Hearts: the shooter’s choice', () => {
  it('adds 26 to the other three when the match goes on', () => {
    const m = finalizeHand(hearts, scored(moonBy(0)), matchAt([40, 30, 20, 10]));
    expect(m.cumulativeScores).toEqual([40, 56, 46, 36]);
    expect(m.winners).toBeNull();
    expect((m.aux as { moonOffOwn?: unknown }).moonOffOwn).toBeUndefined();
  });

  it('adds 26 when that ends the match with the shooter on the lowest score', () => {
    const m = finalizeHand(hearts, scored(moonBy(0)), matchAt([30, 80, 40, 50]));
    expect(m.cumulativeScores).toEqual([30, 106, 66, 76]);
    expect(m.winners).toEqual([0]);
  });

  it('takes 26 off the shooter instead when adding would end the match against them', () => {
    // Adding: 60 / 106 / 36 / 66, seat 2 wins. Taking off keeps the shooter alive.
    const m = finalizeHand(hearts, scored(moonBy(0)), matchAt([60, 80, 10, 40]));
    expect(m.cumulativeScores).toEqual([34, 80, 10, 40]);
    expect(m.winners).toBeNull();
    expect(m.aux).toMatchObject({ moonOffOwn: { hand: 1, seat: 0 } });
  });

  it('an earlier hand’s record does not mark a later plain moon', () => {
    const first = finalizeHand(hearts, scored(moonBy(0)), matchAt([60, 80, 10, 40]));
    const later = finalizeHand(hearts, { ...scored(moonBy(1)), handNumber: 2 }, first);
    expect(later.cumulativeScores).toEqual([60, 80, 36, 66]);
    expect(later.aux).toMatchObject({ moonOffOwn: { hand: 1, seat: 0 } });
    expect(later.handNumber).toBe(2);
  });
});

describe('Hearts: jack of diamonds (house rule)', () => {
  const won: SeatTuple<readonly Card[]> = [
    [card('diamonds', 11), card('hearts', 5)],
    [card('spades', 12)],
    [...hearts13.slice(1)],
    [],
  ];

  it('is worth nothing in the standard game', () => {
    const r = hearts.scoring(scored(won));
    expect(r.handScores).toEqual([1, 13, 12, 0]);
    expect(r.breakdown[0]).not.toHaveProperty('jack');
  });

  it('takes 10 off its taker when the hand plays the rule', () => {
    const r = hearts.scoring(scored(won, { [HEARTS_JACK_OF_DIAMONDS]: true }));
    expect(r.handScores).toEqual([-9, 13, 12, 0]);
    expect(r.breakdown.map((b) => b['jack'])).toEqual([true, false, false, false]);
  });

  it('still counts for a shooter, and a moon is still the 26 only', () => {
    const wc = moonBy(2);
    const withJack: SeatTuple<readonly Card[]> = [wc[0], wc[1], [...wc[2], card('diamonds', 11)], wc[3]];
    const r = hearts.scoring(scored(withJack, { [HEARTS_JACK_OF_DIAMONDS]: true }));
    expect(r.handScores).toEqual([26, 26, -10, 26]);
    expect(r.shotTheMoon).toBe(2);
  });

  it('a dealt hand carries the match’s rules only when one is on', () => {
    const on = makeMatch(hearts, { houseRules: { [HEARTS_JACK_OF_DIAMONDS]: true } });
    const hand = dealHand(hearts, on, mulberry32(7));
    expect(hand.houseRules).toEqual({ [HEARTS_JACK_OF_DIAMONDS]: true });
    expect('houseRules' in dealHand(hearts, makeMatch(hearts), mulberry32(7))).toBe(false);
    expect('houseRules' in dealHand(cutthroatWhist, makeMatch(cutthroatWhist), mulberry32(7))).toBe(false);
  });

  it('reaches the seat and spectator views and survives reconstruction', () => {
    const on = makeMatch(hearts, { houseRules: { [HEARTS_JACK_OF_DIAMONDS]: true } });
    const hand = dealHand(hearts, on, mulberry32(7));
    const view = projectHandFor(hand, 1);
    expect(view.houseRules).toEqual({ [HEARTS_JACK_OF_DIAMONDS]: true });
    expect(projectForSpectator(hand).houseRules).toEqual({ [HEARTS_JACK_OF_DIAMONDS]: true });
    expect(reconstructStateFromPlayerView(view).houseRules).toEqual({ [HEARTS_JACK_OF_DIAMONDS]: true });
  });
});
