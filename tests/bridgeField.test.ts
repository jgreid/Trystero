// Bridge against a field (2026-12-05): `crossImps` (cross-IMPs averaged, in
// tenths), the field's bidding styles (bots/fieldStyles.ts), the field seeds
// and player (core/reference.ts), bridgeTeamsScoring against a field, the sim
// runner playing every table, the field's display grouping
// (ui/data/fieldResults.ts) and the daily board's field scoring and share line
// (ui/data/dailyBoard.ts); and that the field is played without a wall-clock
// search budget, so it is the same on every machine.

import { describe, expect, it, vi } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { fieldResult, fieldSeed, fieldSizeOf, referenceSeed } from '../src/core/reference.js';
import type { HandState, ReferenceResult, ReferenceTableResult } from '../src/core/types.js';
import { bridge, bridgeImps, BRIDGE_FIELD_SIZE } from '../src/games/bridge.js';
import { mulberry32 } from '../src/modules/prng.js';
import { crossImps, impsFromDiff } from '../src/modules/scoring.js';
import { strategistBot, tacticianBot } from '../src/bots/index.js';
import { prepareBots, type BotStrategy } from '../src/bots/types.js';
import { FIELD_STYLES, fieldLineup } from '../src/bots/fieldStyles.js';
import { botMove, otherTableResult, standardRngPool } from '../src/sim/runner.js';
import { groupFieldResults } from '../src/ui/data/fieldResults.js';
import { impsVsField, shareLine, verdict, type DailyResult } from '../src/ui/data/dailyBoard.js';

const BOTS = [tacticianBot, tacticianBot, tacticianBot, tacticianBot] as const;
const deal = (seed: number): HandState => dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(seed));

/** A raw-Bridge table result worth `ns` net to N-S. */
const table = (ns: number, label = `${ns}`): ReferenceTableResult => ({
  handScores: [Math.max(ns, 0), Math.max(-ns, 0), Math.max(ns, 0), Math.max(-ns, 0)],
  label,
});

describe('crossImps', () => {
  it('is the whole-IMP swing against a field of one', () => {
    expect(crossImps(620, [170])).toBe(impsFromDiff(450));
    expect(crossImps(170, [620])).toBe(-impsFromDiff(450));
    expect(crossImps(420, [420])).toBe(0);
  });

  it('averages the IMPs against every table, to one decimal', () => {
    // +620 against four tables in 4♠ (+620) and five in 2♠ (+170): 0 × 4 and +10 × 5.
    expect(crossImps(620, [620, 620, 620, 620, 170, 170, 170, 170, 170])).toBe(5.6);
    // One wild table moves it by at most 24 / N.
    const calm = crossImps(140, [140, 140, 140, 140, 140, 140, 140, 140, 140]);
    const wild = crossImps(140, [140, 140, 140, 140, 140, 140, 140, 140, -1100]);
    expect(calm).toBe(0);
    expect(wild).toBeCloseTo(impsFromDiff(1240) / 9, 1);
  });

  it('is zero for an empty field and never negative zero', () => {
    expect(crossImps(500, [])).toBe(0);
    expect(Object.is(crossImps(10, [0, 20]), 0)).toBe(true);
  });
});

describe('the field (core/reference.ts, bots/fieldStyles.ts)', () => {
  it('Duplicate Bridge (IMPs) plays nine tables; plain Bridge plays none', () => {
    expect(BRIDGE_FIELD_SIZE).toBe(9);
    expect(fieldSizeOf(bridgeImps)).toBe(9);
    expect(fieldSizeOf(bridge)).toBe(1);
  });

  it('table 0 keeps the one-table seed; every table gets its own', () => {
    const d = deal(3);
    expect(fieldSeed(d, 0)).toBe(referenceSeed(d));
    const seeds = new Set(Array.from({ length: 9 }, (_, k) => fieldSeed(d, k)));
    expect(seeds.size).toBe(9);
  });

  it('the nine styles are every N-S style against every E-W style once', () => {
    expect(FIELD_STYLES).toHaveLength(9);
    const pairs = new Set(FIELD_STYLES.map(([ns, ew]) => `${ns.id}/${ew.id}`));
    expect(pairs.size).toBe(9);
    expect(FIELD_STYLES[0]!.map((p) => p.id)).toEqual(['standard', 'standard']);
  });

  it('table 0 is the lineup itself; a styled table changes only the auction', () => {
    expect(fieldLineup(BOTS, 0)).toBe(BOTS);
    const t1 = fieldLineup(BOTS, 1); // Dasher v Anchor
    expect(t1[0]!.id).toBe('tactician:dasher');
    expect(t1[1]!.id).toBe('tactician:anchor');
    expect(t1[0]!.chooseCard).toBe(tacticianBot.chooseCard);
    expect(t1[0]!.chooseCall).not.toBe(tacticianBot.chooseCall);
    // A bot with no auction policy plays every table unchanged.
    const { chooseCall: _none, ...noCall } = tacticianBot;
    expect(fieldLineup([noCall, noCall, noCall, noCall], 1)[0]).toBe(noCall);
  });

  it('fieldResult puts the first table on top and every table in `field`', () => {
    const one = fieldResult([table(100)]);
    expect(one.field).toBeUndefined();
    const three = fieldResult([table(100, 'a'), table(-50, 'b'), table(0, 'c')]);
    expect(three.label).toBe('a');
    expect(three.field?.map((t) => t.label)).toEqual(['a', 'b', 'c']);
    expect(() => fieldResult([])).toThrow();
  });

  it('the runner plays every table, the head exactly as the one-table runner did, the same way each time', () => {
    const d = deal(23);
    const ref = otherTableResult(bridgeImps, BOTS, d);
    expect(ref.field).toHaveLength(9);
    expect(otherTableResult(bridgeImps, BOTS, d)).toEqual(ref);
    // The head table: the one-table seed and the unstyled lineup.
    const rng = standardRngPool(referenceSeed(d));
    let s: HandState = d;
    while (s.phase.kind !== 'scoring') s = applyMove(bridge, s, botMove(bridge, BOTS, s, rng));
    expect(ref.field![0]!.handScores).toEqual(s.phase.kind === 'scoring' ? s.phase.result.handScores : null);
    expect(ref.label).toBe(ref.field![0]!.label);
  });

  it('the styles make the field bid differently on some deals', () => {
    // Over a handful of deals, some table of the field reaches another contract.
    let varied = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const ref = otherTableResult(bridgeImps, BOTS, deal(seed));
      if (new Set(ref.field!.map((t) => t.label.split(',')[0])).size > 1) varied++;
    }
    expect(varied).toBeGreaterThan(0);
  });
});

describe('bridgeTeamsScoring against a field', () => {
  const rng = standardRngPool(31);
  let scored = deal(31);
  while (scored.phase.kind !== 'scoring') scored = applyMove(bridgeImps, scored, botMove(bridgeImps, BOTS, scored, rng));

  const rescore = (reference: ReferenceResult): HandState => {
    const { reference: _drop, ...rest } = scored;
    const withRef: HandState = { ...rest, reference };
    return { ...withRef, phase: { kind: 'scoring', result: bridgeImps.scoring(withRef) } };
  };
  const here = (() => {
    const s = rescore(table(0));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    return (s.phase.result.breakdown[0] as { tableResult: number }).tableResult;
  })();

  it('cross-IMPs the board against every table and gives the average to the side that beat the field', () => {
    const results = [here, here, here + 620, here - 50, here + 300, here, here, here - 1100, here + 20];
    const s = rescore(fieldResult(results.map((r, k) => table(r, `t${k}`))));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    const imps = crossImps(here, results);
    const ns = Math.max(0, imps);
    const ew = Math.max(0, -imps);
    expect(s.phase.result.handScores).toEqual([ns, ew, ns, ew]);
    const bd = s.phase.result.breakdown[1] as {
      comparedWith?: string;
      fieldResults?: { label: string; result: number }[];
      tableResult?: number;
    };
    expect(bd.comparedWith).toBe('field');
    expect(bd.tableResult).toBe(-here);
    expect(bd.fieldResults).toHaveLength(9);
    expect(bd.fieldResults![2]).toEqual({ label: 't2', result: -(here + 620) });
  });

  it('a field that all scored the same is a flat board', () => {
    const s = rescore(fieldResult(Array.from({ length: 9 }, () => table(here))));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    expect(s.phase.result.handScores).toEqual([0, 0, 0, 0]);
  });

  it('a reference with no field (an old save) is still one other table', () => {
    const s = rescore(table(here + 620));
    if (s.phase.kind !== 'scoring') throw new Error('not scored');
    expect((s.phase.result.breakdown[0] as { comparedWith?: string }).comparedWith).toBe('table');
    expect(s.phase.result.handScores).toEqual([0, 12, 0, 12]);
  });
});

describe('the field for display and the daily board', () => {
  const field = [
    { label: '4♠ by S, 10 tricks, +620 N-S', result: 620 },
    { label: '2♠ by S, 10 tricks, +170 N-S', result: 170 },
    { label: '4♠ by S, 10 tricks, +620 N-S', result: 620 },
    { label: '4♠ by S, 9 tricks, −100 N-S', result: -100 },
  ];

  it('groups the same result once, best for the viewer first', () => {
    expect(groupFieldResults(field)).toEqual([
      { label: '4♠ by S, 10 tricks, +620 N-S', result: 620, count: 2 },
      { label: '2♠ by S, 10 tricks, +170 N-S', result: 170, count: 1 },
      { label: '4♠ by S, 9 tricks, −100 N-S', result: -100, count: 1 },
    ]);
  });

  it('scores the day against the field and says so in the share line', () => {
    const imps = impsVsField(620, field);
    expect(imps).toBe(crossImps(620, [620, 170, 620, -100]));
    const r: DailyResult = {
      key: '2026-12-05',
      number: 1,
      contract: '4♠ by S',
      result: '=',
      nsScore: 620,
      parNs: 620,
      parContracts: ['4S-NS'],
      imps,
      scoredAgainst: 'field',
      parImps: 0,
      field,
    };
    const line = shareLine(r, 'https://example.test/?daily');
    expect(line).toContain(`+${imps} IMPs vs the field (${verdict(imps, 'field')})`);
    // Since 5.2 neither the player's contract nor any table's is in it: it would tell a friend what to bid.
    expect(line).not.toMatch(/♠|by S|620/);
  });

  it('a result saved before the field still reads against par', () => {
    const r: DailyResult = {
      key: '2026-12-05',
      number: 1,
      contract: '4♠ by S',
      result: '=',
      nsScore: 620,
      parNs: 170,
      parContracts: ['2S-NS+2'],
      imps: 10,
    };
    expect(shareLine(r, 'u')).toContain('+10 IMPs vs par (beat par)');
  });
});

// The field must be the same on every machine (smoke test 2026-12-08: two
// friends with the identical daily result were scored against different
// fields, because the Strategist's interactive 500 ms search budget cut the
// search short on the busier device).
describe('the field is played without a wall-clock budget', () => {
  it('otherTableResult asks every bot for a deterministic decision', () => {
    const flags = new Set<boolean | undefined>();
    const spy: BotStrategy = {
      ...tacticianBot,
      chooseCard: (ctx) => (flags.add(ctx.deterministic), tacticianBot.chooseCard(ctx)),
      chooseCall: (ctx) => (flags.add(ctx.deterministic), tacticianBot.chooseCall!(ctx)),
    };
    otherTableResult(bridgeImps, [spy, spy, spy, spy], deal(11));
    expect([...flags]).toEqual([true]);
  });

  it('a deterministic Strategist decision at Bridge never reads the clock; a live one does', async () => {
    await prepareBots([strategistBot], bridge);
    // Bid the hand out with Tacticians to reach the opening lead.
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(5));
    const rng = standardRngPool(5);
    for (let seed = 5; s.phase.kind !== 'playing'; ) {
      if (s.phase.kind === 'scoring') s = dealHand(bridge, makeMatch(bridge), mulberry32(++seed)); // passed out
      else s = applyMove(bridge, s, botMove(bridge, BOTS, s, rng));
    }
    const seat = s.phase.currentPlayer;
    const clock = vi.spyOn(Date, 'now');
    try {
      const fixed = strategistBot.chooseCard({ state: s, def: bridge, seat, rng: mulberry32(1), deterministic: true });
      expect(clock).not.toHaveBeenCalled();
      const again = strategistBot.chooseCard({ state: s, def: bridge, seat, rng: mulberry32(1), deterministic: true });
      expect(again.id).toBe(fixed.id);
      strategistBot.chooseCard({ state: s, def: bridge, seat, rng: mulberry32(1) });
      expect(clock).toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });
});
