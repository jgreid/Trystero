// "no ♦" beside a seat that has shown out of a suit: the inference every
// player makes at the table, kept in view (docs/DESIGN_ETHOS.md: a seat's
// facts stand at the seat). Lazy with the pack map: same data, same aid.

import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { SUIT_COLOR, SUIT_NAME, SUIT_SYM } from '../data/cardLabels.js';
import { knownVoids } from '../data/packMap.js';

export default function SeatVoids({ def, state, seat }: { readonly def: GameDef; readonly state: HandState; readonly seat: SeatIndex }) {
  const suits = knownVoids(def, state)[seat] ?? [];
  if (suits.length === 0) return null;
  return (
    <span className="t-voids whitespace-nowrap text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }} title="Showed out: did not follow this suit">
      no{' '}
      {suits.map((s) => (
        <span key={s} style={{ color: SUIT_COLOR[s] }}>
          <span aria-hidden="true">{SUIT_SYM[s]}</span>
          <span className="sr-only">{SUIT_NAME[s].toLowerCase()} </span>
        </span>
      ))}
    </span>
  );
}
