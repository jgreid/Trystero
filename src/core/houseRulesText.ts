// A table's house rules as text: the words a table shows (`houseRuleNames`)
// and the short form a room's address carries, written by the client that
// creates a friends' table and read by the Worker's lobby and room (and the
// e2e room server). Kept apart from the engine: the first screen's bundle is
// at its budget and needs none of this.

import type { GameDef, HouseRule, HouseRules } from './types.js';

/** The rules a table plays other than as the game ships them, in the def's order. */
export function changedHouseRules(def: Pick<GameDef, 'houseRules'>, rules: Readonly<Record<string, unknown>> | undefined): readonly HouseRule[] {
  return (def.houseRules ?? []).filter((rule) => typeof rules?.[rule.id] === 'boolean' && rules[rule.id] !== rule.default);
}

/** The table's rules other than the game's own, in words for the table: each rule's label, a rule switched off as "no …". Empty for the game as shipped. */
export function houseRuleNames(def: Pick<GameDef, 'houseRules'>, rules: Readonly<Record<string, unknown>> | undefined): readonly string[] {
  return changedHouseRules(def, rules).map((rule) => (rule.default ? `No ${rule.label.charAt(0).toLowerCase()}${rule.label.slice(1)}` : rule.label));
}

/**
 * A table's house rules as the short text a room's address carries
 * (`rules=madeFive,-dogsLife`): only the rules that differ from the game's
 * own, a rule switched off written with a minus. Empty when none differs.
 */
export function encodeHouseRules(def: Pick<GameDef, 'houseRules'>, rules: Readonly<Record<string, unknown>> | undefined): string {
  return changedHouseRules(def, rules)
    .map((rule) => (rule.default ? `-${rule.id}` : rule.id))
    .join(',');
}

/**
 * Read `encodeHouseRules`' text back. Only rules the def declares, and only
 * where they differ from its own, so a typed address cannot invent a rule;
 * undefined when nothing is left.
 */
export function decodeHouseRules(def: Pick<GameDef, 'houseRules'>, raw: string | null | undefined): HouseRules | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const named = new Set(raw.split(','));
  const out: Record<string, boolean> = {};
  for (const rule of def.houseRules ?? []) {
    if (named.has(rule.default ? `-${rule.id}` : rule.id)) out[rule.id] = !rule.default;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
