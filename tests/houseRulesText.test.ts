// A table's house rules as text: the short form a room's address carries
// (`encodeHouseRules` / `decodeHouseRules`) and the words a table shows
// (`houseRuleNames`). Only rules the game declares, only where they differ
// from its own, so an address typed by hand cannot invent a rule.

import { describe, expect, it } from 'vitest';
import { changedHouseRules, decodeHouseRules, encodeHouseRules, houseRuleNames, resolveHouseRules } from '../src/core/engine.js';
import { ALL_GAMES, mutedHorn, underTheRose, whist } from '../src/games/index.js';
import { ROSE_MADE_FIVE, ROSE_RIGHT_DOUBLE } from '../src/modules/underTheRose.js';
import type { GameDef } from '../src/core/types.js';

const withRules = (rules: GameDef['houseRules']): Pick<GameDef, 'houseRules'> => ({ ...(rules ? { houseRules: rules } : {}) });
const pair = withRules([
  { id: 'extra', label: 'An extra thing', description: '', default: false },
  { id: 'usual', label: 'The usual thing', description: '', default: true },
]);

describe('house rules in a room address', () => {
  it('writes only the rules that differ from the game, in the game\'s order', () => {
    expect(encodeHouseRules(underTheRose, {})).toBe('');
    expect(encodeHouseRules(underTheRose, undefined)).toBe('');
    expect(encodeHouseRules(underTheRose, { [ROSE_MADE_FIVE]: false, [ROSE_RIGHT_DOUBLE]: false })).toBe('');
    expect(encodeHouseRules(underTheRose, { [ROSE_MADE_FIVE]: true })).toBe(ROSE_MADE_FIVE);
    expect(encodeHouseRules(underTheRose, { [ROSE_MADE_FIVE]: true, [ROSE_RIGHT_DOUBLE]: true })).toBe(`${ROSE_RIGHT_DOUBLE},${ROSE_MADE_FIVE}`);
    expect(encodeHouseRules(whist, { anything: true })).toBe('');
  });

  it('a rule that is on by default is written with a minus when the table turns it off', () => {
    expect(encodeHouseRules(pair, { extra: true, usual: false })).toBe('extra,-usual');
    expect(decodeHouseRules(pair, 'extra,-usual')).toEqual({ extra: true, usual: false });
    expect(decodeHouseRules(pair, 'usual,-extra')).toBeUndefined();
    expect(houseRuleNames(pair, { extra: true, usual: false })).toEqual(['An extra thing', 'No the usual thing']);
  });

  it('reads back what it wrote, for every game and every single rule', () => {
    for (const def of ALL_GAMES) {
      for (const rule of def.houseRules ?? []) {
        const chosen = { [rule.id]: !rule.default };
        const text = encodeHouseRules(def, chosen);
        expect(text).not.toBe('');
        expect(resolveHouseRules(def, decodeHouseRules(def, text))).toEqual(resolveHouseRules(def, chosen));
      }
    }
  });

  it('drops what the game does not declare', () => {
    expect(decodeHouseRules(underTheRose, null)).toBeUndefined();
    expect(decodeHouseRules(underTheRose, '')).toBeUndefined();
    expect(decodeHouseRules(underTheRose, 'freeAces,__proto__,constructor')).toBeUndefined();
    expect(decodeHouseRules(underTheRose, `freeAces,${ROSE_MADE_FIVE}`)).toEqual({ [ROSE_MADE_FIVE]: true });
    expect(decodeHouseRules(whist, ROSE_MADE_FIVE)).toBeUndefined();
  });

  it('names the rules a table changed, and a game with levels by its level', () => {
    expect(houseRuleNames(underTheRose, {})).toEqual([]);
    expect(changedHouseRules(underTheRose, { [ROSE_MADE_FIVE]: true }).map((r) => r.id)).toEqual([ROSE_MADE_FIVE]);
    expect(houseRuleNames(underTheRose, { [ROSE_MADE_FIVE]: true })).toEqual(['A made bid is worth 5']);
    const level = mutedHorn.levels!.find((l) => encodeHouseRules(mutedHorn, l.rules) !== '')!;
    expect(houseRuleNames(mutedHorn, level.rules)).toEqual([`${level.name} level`]);
  });
});
