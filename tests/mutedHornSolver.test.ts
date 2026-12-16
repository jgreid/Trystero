// The Muted Horn's open-hands solver (src/bots/mutedHornSolver.ts) keeps its own
// copy of the orders' rules, on bit masks, so that it is fast enough to prove a
// deal impossible. These tests hold that copy to the engine's:
//   - every clearing line the solver finds is replayed on the engine's reducer
//     and must clear the lot there;
//   - on endings small enough to search exhaustively with the engine itself
//     (three cards a hand), the solver's verdict must be the engine's;
//   - the blind deal with a lie low gives it to a courier with no Horn whenever
//     one sits at the table, and never to the Postmaster.
// The lots are picked by what they ask, not by number: one for every kind of
// order, so a new kind is in both checks as soon as a lot uses it.
import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { mutedHornStart, mutedHornWith } from '../src/games/mutedHorn.js';
import { ordersPolicies } from '../src/bots/mutedHornBot.js';
import { OutOfBudget, solveDeal, solvePlay } from '../src/bots/mutedHornSolver.js';
import { LOTS } from '../src/games/mutedHornLots.js';
import type { GameDef, HandState, SeatCount } from '../src/core/types.js';
import { budget } from './fixtures.js';

const deal = (def: GameDef, lot: number, seed: number): HandState =>
  dealHand(def, makeMatch(def, { targetScore: 1, aux: mutedHornStart(lot), houseRules: {} }), mulberry32(seed * 7907 + lot));

/** The first lot that uses each kind of order, each postmark, the whistle and a blind deal, and the last lot. */
const ONE_OF_EACH: readonly number[] = (() => {
  const seen = new Set<string>();
  const lots = new Set<number>([1, LOTS.length]);
  for (const l of LOTS) {
    const asks = [...(l.extras ?? []), ...(l.marks ?? []).map((m) => `mark:${typeof m === 'number' ? 'n' : m}`), ...(l.whistle !== undefined ? ['whistle'] : []), ...(l.blind ? ['blind'] : [])];
    if (asks.some((a) => !seen.has(a))) lots.add(l.lot);
    asks.forEach((a) => seen.add(a));
  }
  return [...lots].sort((a, b) => a - b);
})();

/** Any line that clears, by the engine alone: no memo, no folding of cards. */
function engineClears(def: GameDef, s: HandState): boolean {
  if (s.phase.kind === 'scoring') return s.coop?.result === 'won';
  if (s.phase.kind !== 'playing') throw new Error('engineClears: a playing position');
  const seat = s.phase.currentPlayer;
  return def.legalMoves(s, seat).some((card) => engineClears(def, applyMove(def, s, { kind: 'play', seat, card })));
}

/** Play the orders' rules in every chair until each hand is down to `cards`, or the hand ends. */
function playDownTo(def: GameDef, start: HandState, cards: number): HandState {
  const policies = ordersPolicies(def);
  let s = start;
  for (;;) {
    if (s.phase.kind === 'scoring') return s;
    if (s.phase.kind === 'briefing') {
      const seat = s.phase.toAct;
      s = s.phase.step === 'signal' ? applyMove(def, s, { kind: 'signal', seat, card: null }) : applyMove(def, s, { kind: 'claim', seat, ...policies.claim!(s, seat)! });
      continue;
    }
    if (s.phase.kind !== 'playing') throw new Error(`playDownTo: phase ${s.phase.kind}`);
    if (s.phase.trick.plays.length === 0 && Math.max(...s.hands.map((h) => h.length)) <= cards) return s;
    const seat = s.phase.currentPlayer;
    s = applyMove(def, s, { kind: 'play', seat, card: policies.play(s, seat) });
  }
}

describe('The Muted Horn: the open-hands solver agrees with the engine', () => {
  it('finds lines that clear the lot when replayed on the engine', () => {
    let cleared = 0;
    for (const seats of [3, 4, 5] as SeatCount[]) {
      const def = mutedHornWith(seats);
      for (const lot of ONE_OF_EACH) {
        for (let seed = 1; seed <= 2; seed++) {
          const start = deal(def, lot, seed);
          let solved;
          try {
            solved = solveDeal(def, start, 300_000, 6, 100_000);
          } catch (e) {
            if (e instanceof OutOfBudget) continue;
            throw e;
          }
          if (!solved.clears) continue;
          let s = start;
          for (const move of solved.moves) {
            while (s.phase.kind === 'briefing' && s.phase.step === 'signal') s = applyMove(def, s, { kind: 'signal', seat: s.phase.toAct, card: null });
            s = applyMove(def, s, move);
          }
          expect(s.phase.kind, `lot ${lot} at ${seats}, seed ${seed}`).toBe('scoring');
          expect(s.coop?.result, `lot ${lot} at ${seats}, seed ${seed}`).toBe('won');
          cleared++;
        }
      }
    }
    expect(cleared).toBeGreaterThan(40);
  }, budget(60_000));

  it('gives the engine’s verdict on every three-card ending tried', () => {
    let endings = 0;
    const verdicts = { clears: 0, lost: 0 };
    for (const seats of [3, 4, 5] as SeatCount[]) {
      const def = mutedHornWith(seats);
      // Every lot past the plain letters and postmarks: their orders keep a hand going to its last cards.
      for (const lot of LOTS.filter((l) => l.extras !== undefined || l.whistle !== undefined).map((l) => l.lot)) {
        for (let seed = 1; seed <= 4; seed++) {
          const ending = playDownTo(def, deal(def, lot, seed), 3);
          if (ending.phase.kind !== 'playing') continue;
          const want = engineClears(def, ending);
          expect(solvePlay(ending, 1_000_000).clears, `lot ${lot} at ${seats}, seed ${seed}`).toBe(want);
          endings++;
          verdicts[want ? 'clears' : 'lost']++;
        }
      }
    }
    expect(endings).toBeGreaterThan(40);
    expect(verdicts.clears).toBeGreaterThan(5);
    expect(verdicts.lost).toBeGreaterThan(5);
  });
});

describe('The Muted Horn: letters dealt blind beside a lie low', () => {
  it('deal the lie low to a courier with no Horn when there is one, and never to the Postmaster', () => {
    const lot = LOTS.find((l) => l.blind && l.extras?.includes('lieLow'))!.lot;
    for (const seats of [3, 4, 5] as SeatCount[]) {
      const def = mutedHornWith(seats);
      for (let seed = 1; seed <= 60; seed++) {
        const start = deal(def, lot, seed);
        const low = start.coop!.tasks.find((t) => t.kind === 'lieLow')!;
        const horns = (s: number): number => start.hands[s]!.filter((c) => c.suit === 'horn').length;
        const couriers = start.hands.map((h, s) => (h.length > 0 ? s : -1)).filter((s) => s >= 0);
        expect(low.owner, `${seats} players, seed ${seed}`).not.toBeNull();
        expect(start.hands[low.owner!]!.some((c) => c.id === 'horn-4'), `${seats} players, seed ${seed}`).toBe(false);
        if (couriers.some((s) => horns(s) === 0)) expect(horns(low.owner!), `${seats} players, seed ${seed}`).toBe(0);
        expect(start.coop!.tasks.some((t) => t.kind === 'letter' && t.owner === low.owner)).toBe(false);
      }
    }
  });
});
