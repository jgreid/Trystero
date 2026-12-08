// The Playtest Lab (src/sim/lab.ts): its statistics, hand credit, the noisy
// bot, a small end-to-end report, determinism and report comparison.
import { describe, expect, it } from 'vitest';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { hearts, ohHell, spades, cutthroatWhist } from '../src/games/index.js';
import {
  compareReports,
  estimate,
  handCredit,
  noisy,
  positionFromDealer,
  renderReport,
  runLab,
  type LabReport,
} from '../src/sim/lab.js';
import { scoringState } from './fixtures.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState, SeatTuple } from '../src/core/types.js';

const withScores = (scores: SeatTuple<number>): HandState => {
  const s = scoringState([[], [], [], []]);
  if (s.phase.kind !== 'scoring') throw new Error('unreachable');
  return { ...s, phase: { ...s.phase, result: { ...s.phase.result, handScores: scores } } };
};

const TINY = { matches: 4, skillHands: 16, luckDeals: 6, luckReplays: 3, seed: 5 } as const;

describe('estimate', () => {
  it('gives the mean, the standard error and n', () => {
    const e = estimate([0, 1, 0, 1]);
    expect(e.mean).toBe(0.5);
    expect(e.n).toBe(4);
    expect(e.se).toBeCloseTo(Math.sqrt(1 / 3 / 4), 10);
    expect(estimate([])).toEqual({ mean: 0, se: 0, n: 0 });
    expect(estimate([3])).toEqual({ mean: 3, se: 0, n: 1 });
  });
});

describe('handCredit', () => {
  it('splits a hand among the seats at the best score', () => {
    expect(handCredit(cutthroatWhist, withScores([3, 5, 5, 0]))).toEqual([0, 0.5, 0.5, 0]);
    expect(handCredit(hearts, withScores([0, 13, 4, 9]))).toEqual([1, 0, 0, 0]);
  });

  it('awards nobody an all-zero hand in a high-score game without negative scores', () => {
    expect(handCredit(ohHell, withScores([0, 0, 0, 0]))).toEqual([0, 0, 0, 0]);
  });

  it('credits both partners half of a partnership win', () => {
    expect(handCredit(spades, withScores([70, -40, 70, -40]))).toEqual([0.5, 0, 0.5, 0]);
  });
});

describe('positionFromDealer', () => {
  it("counts from the dealer's left round to the dealer", () => {
    expect([1, 2, 3, 0].map((s) => positionFromDealer(s as 0 | 1 | 2 | 3, 0))).toEqual([0, 1, 2, 3]);
    expect(positionFromDealer(2, 3)).toBe(2);
  });
});

describe('noisy', () => {
  it('plays a random legal card about epsilon of the time, the bot otherwise', () => {
    const state = dealHand(cutthroatWhist, makeMatch(cutthroatWhist), mulberry32(3));
    if (state.phase.kind !== 'playing') throw new Error('Whist deals into play');
    const seat = state.phase.currentPlayer;
    const legal = cutthroatWhist.legalMoves(state, seat).map((c) => c.id);
    const own = tacticianBot.chooseCard({ state, def: cutthroatWhist, seat, rng: mulberry32(1) }).id;
    const never = noisy(tacticianBot, 0);
    const always = noisy(tacticianBot, 1);
    expect(always.id).toBe('tactician~1');
    expect(never.chooseCard({ state, def: cutthroatWhist, seat, rng: mulberry32(9) }).id).toBe(own);
    const picks = new Set<string>();
    const rng = mulberry32(11);
    for (let i = 0; i < 200; i++) picks.add(always.chooseCard({ state, def: cutthroatWhist, seat, rng }).id);
    for (const p of picks) expect(legal).toContain(p);
    expect(picks.size).toBe(legal.length);
  });
});

describe('runLab', () => {
  const report = runLab(cutthroatWhist, { field: tacticianBot, ladder: [randomBot, tacticianBot] }, TINY);

  it('fills every section with the sample sizes asked for', () => {
    expect(report.schema).toBe('trystero-lab/1');
    expect(report.game).toBe('cutthroatWhist');
    expect(report.fairShare).toBe(0.25);
    expect(report.skill.map((s) => s.bot)).toEqual(['Random', 'Tactician']);
    for (const s of report.skill) expect(s.share.n).toBe(TINY.skillHands);
    expect(report.luck.sameWinner.n).toBe(TINY.luckDeals);
    expect(report.seat.byPosition).toHaveLength(4);
    expect(report.matchShape.hands.n).toBe(TINY.matches);
    expect(report.decisions.forced.n).toBeGreaterThan(0);
    expect(report.decisions.meanOptions).toBeGreaterThanOrEqual(1);
  });

  it('keeps every share and rate in [0, 1]', () => {
    const rates = [
      ...report.skill.map((s) => s.share.mean),
      report.luck.sameWinner.mean,
      report.luck.chance,
      ...report.seat.byPosition.map((e) => e.mean),
      report.decisions.forced.mean,
      report.decisions.consequential.mean,
      report.matchShape.decidedShare,
      report.matchShape.comebacks.mean,
      report.matchShape.wireToWire.mean,
    ];
    for (const r of rates) {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
    }
    // Seat shares at a four-seat table sum to the hands that had a winner: at most 1.
    expect(report.seat.byPosition.reduce((a, e) => a + e.mean, 0)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('is a pure function of its inputs', () => {
    const again = runLab(cutthroatWhist, { field: tacticianBot, ladder: [randomBot, tacticianBot] }, TINY);
    const { wallMs: _a, ...x } = report;
    const { wallMs: _b, ...y } = again;
    expect(y).toEqual(x);
  });

  it('seats a partnership hero with its partner (Spades fair share is a pair)', () => {
    const r = runLab(spades, { field: tacticianBot, ladder: [tacticianBot] }, { ...TINY, matches: 1, luckDeals: 2 });
    expect(r.fairShare).toBe(0.5);
    expect(r.skill[0]!.share.mean).toBeGreaterThan(0);
  });

  it('renders a Markdown table', () => {
    const md = renderReport(report);
    expect(md).toContain('### Cutthroat Whist');
    expect(md).toContain('| Forced plays |');
    expect(md).toContain('fair share 25.0%');
  });
});

describe('compareReports', () => {
  const base = runLab(cutthroatWhist, { field: tacticianBot, ladder: [tacticianBot] }, TINY);

  it('finds nothing between a report and itself', () => {
    expect(compareReports(base, base)).toEqual([]);
  });

  it('names a metric that moved by more than the limit', () => {
    const moved: LabReport = {
      ...base,
      decisions: { ...base.decisions, forced: { ...base.decisions.forced, mean: base.decisions.forced.mean + 0.5 } },
    };
    const deltas = compareReports(base, moved);
    expect(deltas.map((d) => d.metric)).toContain('decisions: forced');
  });

  it('a real rule change shows up: Random vs Tactician as the field', () => {
    const other = runLab(cutthroatWhist, { field: randomBot, ladder: [tacticianBot] }, TINY);
    expect(compareReports(base, other, 2).length).toBeGreaterThan(0);
  });
});

