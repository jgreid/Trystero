// House rules (balance pass, 2026-12-05): the per-match rule switches a game
// declares in `GameDef.houseRules`. Covers how `makeMatch` resolves them
// (defaults, unknown ids, junk values), that they reach the deal and outlive
// every hand of the match, that a game without any carries no field, the
// headless helpers the Lab and Arena use (`withHouseRules`, `--rule=` args),
// and the public match view. The rules themselves are tested with their
// game (tests/euchre.test.ts).

import { describe, expect, it } from 'vitest';
import { dealHand, finalizeHand, makeMatch, resolveHouseRules } from '../src/core/engine.js';
import type { GameDef } from '../src/core/types.js';
import { cutthroatWhist, euchre } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { tacticianBot } from '../src/bots/index.js';
import { houseRuleArgs, playMatch, withHouseRules } from '../src/sim/runner.js';
import { projectMatch } from '../src/wire/view.js';
import { parseServerMessage } from '../src/wire/schema.js';

describe('house rules: resolution', () => {
  it('fills every declared rule from its default, and takes a boolean choice over it', () => {
    expect(resolveHouseRules(euchre)).toEqual({ dealersPartnerPasses: false });
    expect(resolveHouseRules(euchre, { dealersPartnerPasses: true })).toEqual({ dealersPartnerPasses: true });
    // A rule that is on by default stays on unless chosen off.
    const onByDefault = withHouseRules(euchre, { dealersPartnerPasses: true });
    expect(resolveHouseRules(onByDefault, {})).toEqual({ dealersPartnerPasses: true });
    expect(resolveHouseRules(onByDefault, { dealersPartnerPasses: false })).toEqual({ dealersPartnerPasses: false });
  });

  it('drops ids the game does not declare and ignores non-boolean values', () => {
    expect(resolveHouseRules(euchre, { dealersPartnerPasses: 'yes', madeUp: true, toString: true })).toEqual({
      dealersPartnerPasses: false,
    });
  });

  it('adds no field to a game that declares none', () => {
    expect(makeMatch(cutthroatWhist, { houseRules: { anything: true } }).houseRules).toBeUndefined();
    expect('houseRules' in makeMatch(cutthroatWhist)).toBe(false);
  });

  it('keeps the match’s rules for every hand: a whole match plays under them', () => {
    const def = withHouseRules(euchre, { dealersPartnerPasses: true });
    const run = playMatch(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], 3, { keepHands: true });
    expect(run.match.houseRules).toEqual({ dealersPartnerPasses: true });
    for (const hand of run.handStates) {
      // The partner never made trump in round one (the turned card's suit, picked up).
      if (hand.maker === (hand.dealer + 2) % 4) expect(hand.trump.flippedCardHolder).toBeUndefined();
    }
    let m = makeMatch(euchre, { houseRules: { dealersPartnerPasses: true } });
    const s = dealHand(euchre, m, mulberry32(1));
    expect(s.phase.kind === 'trumpSelection' && s.phase.partnerPasses).toBe(true);
    m = { ...m, handNumber: 1 };
    expect(dealHand(euchre, m, mulberry32(2)).phase).toMatchObject({ partnerPasses: true });
  });

  it('finalizeHand carries the rules forward', () => {
    const m = makeMatch(euchre, { houseRules: { dealersPartnerPasses: true } });
    const run = playMatch(euchre, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], 11, { keepHands: true });
    expect(run.match.houseRules).toEqual({ dealersPartnerPasses: false });
    expect(finalizeHand(euchre, run.handStates[0]!, m).houseRules).toEqual({ dealersPartnerPasses: true });
  });
});

describe('house rules: headless helpers', () => {
  it('withHouseRules switches defaults and refuses an unknown id', () => {
    const def: GameDef = withHouseRules(euchre, { dealersPartnerPasses: true });
    expect(makeMatch(def).houseRules).toEqual({ dealersPartnerPasses: true });
    expect(withHouseRules(euchre, {})).toBe(euchre);
    expect(() => withHouseRules(cutthroatWhist, { dealersPartnerPasses: true })).toThrow(/no house rule/);
  });

  it('parses --rule=id (on) and --rule=id=off', () => {
    expect(houseRuleArgs(['euchre', '--rule=dealersPartnerPasses', '--rule=other=off', '--quick'])).toEqual({
      dealersPartnerPasses: true,
      other: false,
    });
  });
});

describe('house rules: the wire', () => {
  it('projects the rules on the public match view, and the schema keeps them', () => {
    const view = projectMatch(makeMatch(euchre, { houseRules: { dealersPartnerPasses: true } }));
    expect(view.houseRules).toEqual({ dealersPartnerPasses: true });
    expect('houseRules' in projectMatch(makeMatch(cutthroatWhist))).toBe(false);
    const parsed = parseServerMessage({ kind: 'state', stateVersion: 1, match: view, view: null });
    expect(parsed.ok && parsed.value.kind === 'state' && parsed.value.match.houseRules).toEqual({ dealersPartnerPasses: true });
  });
});
