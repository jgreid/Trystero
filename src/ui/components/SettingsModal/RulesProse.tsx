// The Rules page's prose: one game's rules text. Its own chunk, with
// games/rulesText.ts (every game's rules, a few KB), so the text loads when
// the Rules page is first opened rather than with the Settings dialog or
// the table.

import type { GameDef } from '../../../core/types.js';
import { rulesText } from '../../../games/rulesText.js';

export function RulesProse({ def }: { readonly def: GameDef }) {
  return (
    <p className="text-sm leading-snug" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
      {rulesText(def)}
    </p>
  );
}
