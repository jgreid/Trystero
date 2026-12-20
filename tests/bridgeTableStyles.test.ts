// Bidding styles at the player's own table (bots/tableStyles.ts,
// BiddingAgreements.styles): which seats get one, that a bot bids in the style
// the table states for its seat, and that the explanation of its call states
// that style's ranges (the audit in bridgeBiddingAudit.test.ts holds every
// call to its explanation; this file holds the seams).

import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import { describeCall } from '../src/bots/bridgeExplain.js';
import { personaAt, DASHER_PERSONA, STANDARD_PERSONA } from '../src/bots/bridgePersona.js';
import { styleOfName, tableStyles } from '../src/bots/tableStyles.js';
import { temperamentOf } from '../src/bots/temperament.js';
import { PYNCHON_NAMES } from '../src/bots/regulars.js';
import { CROSS_TABLE } from '../src/core/types.js';
import type { BiddingAgreements, BiddingStyleId, Call, SeatIndex } from '../src/core/types.js';

const named = (style: BiddingStyleId): string => {
  const n = PYNCHON_NAMES.find((x) => styleOfName(x) === style);
  if (n === undefined) throw new Error(`no regular bids ${style}`);
  return n;
};

describe('which seats bid in a style', () => {
  it('a regular’s style is its nerve: bold dashes, cautious anchors, even is Standard', () => {
    for (const name of PYNCHON_NAMES.slice(0, 200)) {
      const nerve = temperamentOf(name).nerve ?? 0;
      expect(styleOfName(name)).toBe(nerve > 0 ? 'dasher' : nerve < 0 ? 'anchor' : 'standard');
    }
    // All three styles sit among the regulars, none of them rare.
    const counts = { standard: 0, dasher: 0, anchor: 0 };
    for (const name of PYNCHON_NAMES) counts[styleOfName(name)]++;
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(PYNCHON_NAMES.length / 10);
  });

  it('a pair of bots bids in its names’ styles; a bot that partners a person stays Standard', () => {
    const names = ['You', named('dasher'), named('dasher'), named('anchor')];
    // One player South: partner North keeps Standard whatever its name; the opponents have their own.
    expect(tableStyles(names, (s) => s !== 0, CROSS_TABLE)).toEqual(['standard', 'dasher', 'standard', 'anchor']);
    // A person East as well: no pair of bots, so no styles at all.
    expect(tableStyles(names, (s) => s === 1 || s === 2, CROSS_TABLE)).toBeUndefined();
    // Four bots (watching a table): every seat by its name.
    expect(tableStyles([named('anchor'), ...names.slice(1)], () => true, CROSS_TABLE)).toEqual(['anchor', 'dasher', 'dasher', 'anchor']);
  });

  it('says nothing when there is nothing to say: no names, no partnerships, or an even-tempered pair', () => {
    expect(tableStyles(undefined, () => true, CROSS_TABLE)).toBeUndefined();
    expect(tableStyles(['a', 'b', 'c', 'd'], () => true, undefined)).toBeUndefined();
    expect(tableStyles(['You', named('standard'), null, named('standard')], (s) => s !== 0, CROSS_TABLE)).toBeUndefined();
    expect(tableStyles(['You', null, 'x', ''], (s) => s !== 0, CROSS_TABLE)).toBeUndefined();
  });

  it('a seat with no stated style is Standard', () => {
    expect(personaAt(undefined, 1)).toBe(STANDARD_PERSONA);
    expect(personaAt({ systems: ['sa', 'sa'] }, 1)).toBe(STANDARD_PERSONA);
    expect(personaAt({ systems: ['sa', 'sa'], styles: ['standard', 'dasher'] }, 1)).toBe(DASHER_PERSONA);
    expect(personaAt({ systems: ['sa', 'sa'], styles: ['standard', 'dasher'] }, 3)).toBe(STANDARD_PERSONA);
  });
});

describe('a bot bids, and is explained, in the style the table states for its seat', () => {
  const plain: BiddingAgreements = { systems: ['sa', 'sa'] };
  const dashers: BiddingAgreements = { systems: ['sa', 'sa'], styles: ['dasher', 'dasher', 'dasher', 'dasher'] };
  const text = (call: Call): string => (call.kind === 'bid' ? `${call.level}${call.strain}` : call.kind);

  it('the dealer’s light opening: Standard passes, the Dasher opens, and each explanation states its own range', () => {
    let found = 0;
    for (let seed = 1; seed <= 400 && found < 5; seed++) {
      const state = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
      if (state.phase.kind !== 'auction') throw new Error('no auction');
      const seat: SeatIndex = state.phase.toCall;
      const std = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed), agreements: plain });
      const dash = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed), agreements: dashers });
      if (std.kind !== 'pass' || dash.kind !== 'bid' || dash.level !== 1) continue;
      found++;
      const hcp = highCardPoints(state.hands[seat]!);
      const opened = describeCall([{ seat, call: dash }], 0, dashers);
      expect(opened.text, `seed ${seed}: ${text(dash)}`).toMatch(/11–21 HCP \(or 9–10 by the Rule of 19\)/);
      expect(hcp).toBeGreaterThanOrEqual(opened.hcp![0]);
      expect(hcp).toBeLessThanOrEqual(opened.hcp![1]);
      // The same call from a Standard seat would have promised more than this hand holds, or the pass less.
      const passed = describeCall([{ seat, call: std }], 0, plain);
      expect(passed.text).toMatch(/under 12 HCP/);
      expect(hcp).toBeLessThanOrEqual(passed.hcp![1]);
    }
    expect(found).toBe(5);
  });

  it('only the styled seat changes: the same agreements leave a Standard seat bidding as before', () => {
    const oneDasher: BiddingAgreements = { systems: ['sa', 'sa'], styles: ['standard', 'dasher', 'standard', 'standard'] };
    for (let seed = 1; seed <= 150; seed++) {
      const state = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
      if (state.phase.kind !== 'auction') throw new Error('no auction');
      const seat: SeatIndex = state.phase.toCall;
      if (seat === 1) continue;
      const a = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed), agreements: plain });
      const b = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed), agreements: oneDasher });
      expect(text(b), `seed ${seed}`).toBe(text(a));
    }
  });

  it('explains a preempt and an overcall by the caller’s style', () => {
    const anchors: BiddingAgreements = { systems: ['sa', 'sa'], styles: ['anchor', 'anchor', 'anchor', 'anchor'] };
    const weakTwo = [{ seat: 0 as SeatIndex, call: { kind: 'bid', level: 2, strain: 'hearts' } as Call }];
    expect(describeCall(weakTwo, 0, plain).text).toBe('Weak two: 6 hearts, 5–10 HCP');
    expect(describeCall(weakTwo, 0, dashers).text).toBe('Weak two: 6 hearts, 4–11 HCP');
    expect(describeCall(weakTwo, 0, anchors).text).toBe('Weak two: 6 hearts, 5–10 HCP, two of the top three honours');
    const overcall = [
      { seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'diamonds' } as Call },
      { seat: 1 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'spades' } as Call },
    ];
    expect(describeCall(overcall, 1, plain).hcp![0]).toBe(8);
    expect(describeCall(overcall, 1, dashers).hcp![0]).toBe(7);
    expect(describeCall(overcall, 1, anchors).hcp![0]).toBe(9);
    // The opener's own call is explained by the opener's style, not the overcaller's.
    const mixed: BiddingAgreements = { systems: ['sa', 'sa'], styles: ['standard', 'dasher', 'standard', 'dasher'] };
    expect(describeCall(overcall, 0, mixed).text).toBe(describeCall(overcall, 0, plain).text);
    expect(describeCall(overcall, 1, mixed).text).toBe(describeCall(overcall, 1, dashers).text);
  });
});
