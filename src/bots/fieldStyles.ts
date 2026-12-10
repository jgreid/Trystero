// The field's bidding styles (GameDef.referenceTable.fieldSize > 1, Duplicate
// Bridge (IMPs) and the daily board). A field of identical bots on one deal mostly
// reaches one contract: the play varies with each table's random stream, but
// the auctions, which decide most IMPs, barely do. Real fields differ because
// players do: some open light and bid thin games, some wait for sound values.
// So each table of the field seats its pairs with one of the Bridge personas
// (bridgePersona.ts), every N-S style against every E-W style once:
//
//   table 0  Standard v Standard  (the head table: plays exactly as before)
//   table 1  Dasher   v Anchor        table 5  Anchor   v Standard
//   table 2  Anchor   v Dasher        table 6  Standard v Anchor
//   table 3  Dasher   v Standard      table 7  Dasher   v Dasher
//   table 4  Standard v Dasher        table 8  Anchor   v Anchor
//
// Nine tables cover the 3 × 3 grid exactly, so the field leans neither
// aggressive nor sound. Past nine the grid repeats. A persona only replaces a
// bot's `chooseCall`, which only an auction asks, so for any other game every
// table plays the lineup unchanged.

import type { BotStrategy } from './types.js';
import { lazyBridgeBidder } from './botKits.js';
import { ANCHOR_PERSONA, DASHER_PERSONA, STANDARD_PERSONA, type BridgePersona } from './bridgePersona.js';

/** [N-S style, E-W style] per table; see the table above. */
export const FIELD_STYLES: readonly (readonly [BridgePersona, BridgePersona])[] = [
  [STANDARD_PERSONA, STANDARD_PERSONA],
  [DASHER_PERSONA, ANCHOR_PERSONA],
  [ANCHOR_PERSONA, DASHER_PERSONA],
  [DASHER_PERSONA, STANDARD_PERSONA],
  [STANDARD_PERSONA, DASHER_PERSONA],
  [ANCHOR_PERSONA, STANDARD_PERSONA],
  [STANDARD_PERSONA, ANCHOR_PERSONA],
  [DASHER_PERSONA, DASHER_PERSONA],
  [ANCHOR_PERSONA, ANCHOR_PERSONA],
];

const bidders = new Map<string, NonNullable<BotStrategy['chooseCall']>>();
function bidderFor(persona: BridgePersona): NonNullable<BotStrategy['chooseCall']> {
  let b = bidders.get(persona.id);
  if (b === undefined) {
    b = lazyBridgeBidder(persona);
    bidders.set(persona.id, b);
  }
  return b;
}

function styled(bot: BotStrategy, persona: BridgePersona): BotStrategy {
  if (bot.chooseCall === undefined || persona === STANDARD_PERSONA) return bot;
  return { ...bot, id: `${bot.id}:${persona.id}`, chooseCall: bidderFor(persona) };
}

/**
 * The lineup for table `table` of the field: seats 0 and 2 (N-S) bid in that
 * table's N-S style, seats 1 and 3 in its E-W style. Table 0 is the lineup
 * itself.
 */
export function fieldLineup(lineup: readonly BotStrategy[], table: number): readonly BotStrategy[] {
  if (table === 0) return lineup;
  const [ns, ew] = FIELD_STYLES[table % FIELD_STYLES.length]!;
  return lineup.map((bot, seat) => styled(bot, seat % 2 === 0 ? ns : ew));
}
