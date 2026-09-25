// 22×30 card chip used in pass-summaries and bot-hand peeks. Port of
// artifact/trystero.jsx:3353-3388.

import type { Card } from '../../core/types.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';

interface MiniCardProps {
  readonly card: Card;
  readonly faded?: boolean;
}

export function MiniCard({ card, faded = false }: MiniCardProps) {
  const isWizard = card.suit === 'wizard';
  const isJester = card.suit === 'jester';

  let background: string;
  let color: string;
  let border: string;
  if (isWizard) {
    background = 'linear-gradient(135deg, #2d1b4e 0%, #1a0f30 100%)';
    color = '#e9d27a';
    border = '1px solid #5a3f8c';
  } else if (isJester) {
    background = 'linear-gradient(135deg, #efe7d4 0%, #ddd3bc 100%)';
    color = '#5e6275';
    border = '1px solid #bcb29b';
  } else {
    background = '#f4ede0';
    color = IS_RED[card.suit] ? '#8b1a1a' : '#1a1a1a';
    border = '1px solid #d8cfb8';
  }

  return (
    <div
      className="relative shrink-0 rounded-sm"
      style={{
        width: 22,
        height: 30,
        background,
        border,
        boxShadow: '0 1px 2px rgba(0,0,0,0.4)',
        opacity: faded ? 0.45 : 1,
        marginLeft: -8,
      }}
    >
      <div
        className="absolute inset-0 flex flex-col items-center justify-center leading-none"
        style={{ color, fontFamily: 'Outfit, sans-serif' }}
      >
        <span style={{ fontSize: 11, fontWeight: 600 }}>{rankLabel(card)}</span>
        <span style={{ fontSize: 11, marginTop: -1 }}>{SUIT_SYM[card.suit]}</span>
      </div>
    </div>
  );
}
