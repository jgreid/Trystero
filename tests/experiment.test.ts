// The rule experiment (src/sim/experiment.ts): variants on the same deals,
// ratio counts and paired differences, the two-seed rule, the "did the bots
// notice" fingerprint, habits settling under a rule, verdicts against the
// hopes a spec states, and results that do not depend on how the work is cut.
import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { cutthroatWhist, euchre, spades } from '../src/games/index.js';
import { handCredit } from '../src/sim/lab.js';
import { withHouseRules } from '../src/sim/runner.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import type { HandState } from '../src/core/types.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';
import { findingOf, playFingerprint, renderExperiment, runExperiment, runJob, type ExperimentSpec, type JobRunner, type Probe } from '../src/sim/experiment.js';

const dealerSide: Probe = {
  id: 'dealerSide',
  label: 'Hands won by the dealer’s side',
  percent: true,
  measure: (def, state) => {
    const credit = handCredit(def, state);
    return credit[state.dealer]! + credit[(state.dealer + 2) % 4]!;
  },
};

const euchreSpec: ExperimentSpec = {
  id: 'euchre-test',
  game: euchre,
  hunch: 'test',
  variants: [
    { id: 'shipped', label: 'As shipped' },
    { id: 'same', label: 'The same game again', apply: (base) => ({ ...base }) },
    { id: 'partnerPasses', label: 'Dealer’s partner can’t order up', apply: (base) => withHouseRules(base, { dealersPartnerPasses: true }) },
  ],
  tables: [{ id: 'tacticians', label: 'Four Tacticians', field: () => tacticianBot }],
  probes: [dealerSide],
  hopes: [{ probe: 'dealerSide', want: 'down' }],
};

describe('runExperiment', () => {
  it('pairs variants on the same deals: an unchanged game differs by exactly nothing and is called unreacted-to', async () => {
    const r = await runExperiment(euchreSpec, { deals: 40, only: ['same'] });
    const cell = r.tables[0]!.probes[0]!.cells[1]!;
    expect(cell.diff).toEqual({ mean: 0, se: 0, n: 80 });
    expect(cell.finding).toBe('no difference seen');
    expect(r.tables[0]!.samePlay).toEqual([{ variant: 'same', share: 1 }]);
    expect(r.verdicts[0]!.verdict).toBe('ask people');
    expect(r.verdicts[0]!.reasons.join(' ')).toMatch(/did not react/);
    expect(renderExperiment(r)).toMatch(/The bots did not react/);
  });

  it('finds the dealing side’s edge trimmed by the house rule, on both seeds, and says the bots support the hunch', async () => {
    const r = await runExperiment(euchreSpec, { deals: 300, only: ['partnerPasses'] });
    const cell = r.tables[0]!.probes[0]!.cells[1]!;
    expect(cell.finding).toBe('down');
    expect(cell.bySeed!.every((d) => d < 0)).toBe(true);
    // The paired difference is tighter than either rate alone: the deals cancel.
    expect(cell.diff!.se).toBeLessThan(cell.value.se);
    expect(r.tables[0]!.samePlay[0]!.share).toBeLessThan(0.98);
    expect(r.verdicts).toEqual([expect.objectContaining({ variant: 'partnerPasses', verdict: 'supported' })]);
    expect(r.hands).toBe(2 * 2 * 300);
  });

  it('gives the same report however the work is cut, and from a job runner that answers out of order', async () => {
    const strip = <T extends { wallMs: number }>({ wallMs: _w, ...rest }: T) => rest;
    const a = await runExperiment(euchreSpec, { deals: 30, chunk: 30 });
    const b = await runExperiment(euchreSpec, { deals: 30, chunk: 7 }, async (jobs) => (await Promise.all([...jobs].reverse().map((j) => runJob(euchreSpec, j)))));
    expect({ ...strip(b), options: { ...b.options, chunk: 30 } }).toEqual(strip(a));
  });

  it('counts a rate as the ratio of the sums, not the mean of per-hand rates', async () => {
    const spec: ExperimentSpec = {
      ...euchreSpec,
      variants: [euchreSpec.variants[0]!],
      probes: [
        // "Of the tricks taken by the dealer's side, the share taken by the dealer": a numerator and a denominator a hand.
        {
          id: 'dealerShare',
          label: 'Dealer’s share of the side’s tricks',
          measure: (_def, state) => {
            const by = (s: number) => state.completedTricks.filter((t) => t.winner === s).length;
            return { num: by(state.dealer), den: by(state.dealer) + by((state.dealer + 2) % 4) };
          },
        },
      ],
      hopes: [],
    };
    const r = await runExperiment(spec, { deals: 60, seeds: 1 });
    const est = r.tables[0]!.probes[0]!.cells[0]!.value;
    expect(est.mean).toBeGreaterThan(0.3);
    expect(est.mean).toBeLessThan(0.7);
    expect(est.se).toBeGreaterThan(0);
    expect(r.verdicts).toEqual([]);
  });

  it('lets a table’s habit settle: a table of random players takes up the better habit and then stops', async () => {
    const spec: ExperimentSpec = {
      id: 'settle-test',
      game: cutthroatWhist,
      hunch: 'test',
      variants: [{ id: 'shipped', label: 'As shipped' }],
      tables: [{ id: 'random', label: 'Four random players', field: () => randomBot }],
      probes: [{ id: 'top', label: 'Most tricks a seat', measure: (_d, s) => (s.phase.kind === 'scoring' ? Math.max(...s.phase.result.handScores) : undefined) }],
      settle: {
        styles: [
          { id: 'random', label: 'random play', bot: () => randomBot },
          { id: 'tactician', label: 'the Tactician', bot: () => tacticianBot },
        ],
      },
    };
    const r = await runExperiment(spec, { deals: 60 });
    const s = r.settle![0]!;
    expect(s.rounds[0]).toMatchObject({ field: 'random', adopted: 'tactician' });
    expect(s.rounds[0]!.trials[0]!.gain.mean).toBeGreaterThan(0);
    expect(s).toMatchObject({ start: 'random', settled: 'tactician', stable: true });
    // Regret at rest: going back to random play gains nothing.
    expect(s.regret.mean).toBeLessThan(0);
    // The last round tried going back and found no gain in it.
    expect(s.rounds.at(-1)!.adopted).toBeUndefined();
    expect(r.tables.map((t) => t.table)).toEqual(['random', 'settled']);
    expect(renderExperiment(r, spec)).toMatch(/the table takes up the Tactician/);
  });

  it('starts the search from two habits when asked, shares their trials, and says whether they met', async () => {
    const spec: ExperimentSpec = {
      id: 'two-starts',
      game: cutthroatWhist,
      hunch: 'test',
      variants: [{ id: 'shipped', label: 'As shipped' }],
      tables: [],
      probes: [],
      settle: {
        styles: [
          { id: 'random', label: 'random play', bot: () => randomBot },
          { id: 'tactician', label: 'the Tactician', bot: () => tacticianBot },
        ],
        starts: ['random', 'tactician'],
      },
    };
    const r = await runExperiment(spec, { deals: 60 });
    expect(r.settle!.map((s) => [s.start, s.settled, s.stable])).toEqual([
      ['random', 'tactician', true],
      ['tactician', 'tactician', true],
    ]);
    // Round 1: random's table tries the Tactician (120 deals, twice each) and the Tactician's tries random. Round 2: one shared trial. Then the settled table.
    expect(r.hands).toBe(2 * 120 + 2 * 120 + 2 * 120 + 120);
  });

  it('refuses a variant the spec does not have', async () => {
    await expect(runExperiment(euchreSpec, { only: ['nope'] })).rejects.toThrow(/no variant "nope"/);
  });
});

describe('playFingerprint', () => {
  it('is made of what the players chose, not of what the rule paid: the same calls at another stake leave it alone', () => {
    const hand = playOut(cutthroatWhist, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], dealHand(cutthroatWhist, makeMatch(cutthroatWhist), mulberry32(5)), standardRngPool(5));
    const call = { by: 0, target: 1, bid: 3, trick: 2, right: true, stake: 5 };
    const withCall = (stake: number, bid = 3): HandState => ({ ...hand, challenges: [{ ...call, stake, bid }] }) as HandState;
    expect(playFingerprint(withCall(10))).toBe(playFingerprint(withCall(5)));
    expect(playFingerprint(withCall(5, 4))).not.toBe(playFingerprint(withCall(5)));
    expect(playFingerprint(withCall(5))).not.toBe(playFingerprint(hand));
  });
});

describe('findingOf', () => {
  it('wants the pooled interval clear of zero and every seed pointing the same way', () => {
    expect(findingOf({ mean: 1, se: 0.2, n: 100 }, [0.9, 1.1], 3)).toBe('up');
    expect(findingOf({ mean: -1, se: 0.2, n: 100 }, [-0.9, -1.1], 3)).toBe('down');
    expect(findingOf({ mean: 0.5, se: 0.2, n: 100 }, [0.4, 0.6], 3)).toBe('no difference seen');
    // The 2026-12-24 lesson: a big number on one seed and nothing (or the reverse) on the next is not a finding.
    expect(findingOf({ mean: 0.62, se: 0.2, n: 100 }, [1.25, -0.01], 3)).toBe('not repeated');
  });
});

describe('bids apart from play', () => {
  // Hand-made rows (probe pair, bid fingerprint, play fingerprint): under the
  // variant every deal is bid as under the baseline and played differently,
  // which is what Spades without the sandbag penalty did on 2026-12-25.
  const exec: JobRunner = (jobs) =>
    Promise.resolve(
      jobs.map((job) => ({
        job,
        rows: Array.from({ length: job.to - job.from }, (_, i) => [1, 1, 100 + job.from + i, job.variant === 'shipped' ? job.from + i : 1000 + job.from + i]),
      })),
    );
  const spec = (movesBids: boolean): ExperimentSpec => ({
    id: 'bids',
    game: spades,
    hunch: 'test',
    variants: [{ id: 'shipped', label: 'As shipped' }, { id: 'rule', label: 'A rule', ...(movesBids ? { movesBids } : {}) }],
    tables: [{ id: 't', label: 'A table', field: () => tacticianBot }],
    probes: [{ id: 'one', label: 'One', measure: () => 1 }],
    hopes: [{ probe: 'one', want: 'unchanged' }],
  });

  it('reports the share of deals bid as before beside the share played as before', async () => {
    const r = await runExperiment(spec(false), { deals: 50 }, exec);
    expect(r.tables[0]!.samePlay).toEqual([{ variant: 'rule', share: 0, bids: 1 }]);
    expect(renderExperiment(r)).toMatch(/The bots bid as before under "A rule"/);
    // A rule not meant to move the bidding is judged on its counts as usual.
    expect(r.verdicts[0]!.verdict).toBe('supported');
  });

  it('will not judge a rule meant to move the bidding when the bids did not move', async () => {
    const r = await runExperiment(spec(true), { deals: 50 }, exec);
    expect(r.verdicts[0]!.verdict).toBe('cannot judge');
    expect(r.verdicts[0]!.reasons.join(' ')).toMatch(/has not been tested/);
    expect(renderExperiment(r)).toMatch(/cannot judge yet/);
  });
});
