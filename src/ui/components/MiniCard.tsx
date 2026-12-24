// A small card chip for cards shown at a seat (meld, a declared bid) and on
// the seat card. Sized in rem so it follows the type scale: about 31×43 px
// on a laptop, large enough to read across the felt.

import { isCardBack, type Card } from '../../core/types.js';
import { ROOK_INK, cardInk, SUIT_SYM, packFace, rankLabel } from '../data/cardLabels.js';
import { PostHorn } from './PostHorn.js';

interface MiniCardProps {
  readonly card: Card;
  readonly faded?: boolean;
}

export function MiniCard({ card, faded = false }: MiniCardProps) {
  const isWizard = card.suit === 'wizard';
  const isJester = card.suit === 'jester';
  const back = isCardBack(card);

  let background: string;
  let color: string;
  let border: string;
  if (isWizard) {
    background = 'linear-gradient(135deg, #2d1b4e 0%, #1a0f30 100%)';
    color = '#e9d27a';
    border = '1px solid #5a3f8c';
  } else if (card.suit === 'horn') {
    background = 'linear-gradient(135deg, #1b2440 0%, #0c1122 100%)';
    color = '#e9d27a';
    border = '1px solid #8a6f2f';
  } else if (back) {
    // A card held face down (Under the Rose): the night blue of the card backs.
    background = 'linear-gradient(135deg, #131a2e 0%, #0a0e1a 100%)';
    color = '#c9a961';
    border = '1px solid #2a3550';
  } else if (isJester) {
    background = 'linear-gradient(135deg, #efe7d4 0%, #ddd3bc 100%)';
    color = '#5e6275';
    border = '1px solid #bcb29b';
  } else {
    background = '#f4ede0';
    color = packFace() === 'rook' ? ROOK_INK[card.suit] : cardInk(card.suit);
    border = '1px solid #d8cfb8';
  }

  return (
    <div
      className="t-mini relative shrink-0 rounded-sm"
      {...(back ? { role: 'img', 'aria-label': 'a card face down' } : {})}
      style={{
        width: '1.5rem',
        height: '2.05rem',
        background,
        border,
        boxShadow: '0 1px 2px rgba(0,0,0,0.4)',
        opacity: faded ? 0.45 : 1,
        marginLeft: '-0.3rem',
      }}
    >
      <div
        className="absolute inset-0 flex flex-col items-center justify-center leading-none"
        style={{ color, fontFamily: 'Outfit, sans-serif' }}
      >
        {back ? (
          <span style={{ fontSize: '1.2rem', fontWeight: 700 }}>?</span>
        ) : (
          <>
            <span style={{ fontSize: card.suit === 'joker' && packFace() === 'rook' ? '0.55rem' : '0.9rem', fontWeight: 700 }}>{rankLabel(card)}</span>
            {card.suit === 'horn' ? <PostHorn size={15} /> : <span style={{ fontSize: '0.9rem', marginTop: -1 }}>{SUIT_SYM[card.suit]}</span>}
          </>
        )}
      </div>
    </div>
  );
}
