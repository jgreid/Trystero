// Card face renderer. Port of the Stage 1 artifact.
//
// Standard cards get a cream face, red suits get burgundy, black suits get
// near-black. Wizards get a deep purple field with gold star; jesters get a
// pale cream field with slate diamond. Face-down cards show the muted post
// horn. A playable card (`onClick && !disabled`) always shows a gold edge and
// glow — the cue must not depend on hovering, which a phone cannot do (E8);
// the hover lift is extra, and Tailwind 4 only applies it where a pointer can
// hover.

import type { Card } from '../../core/types.js';
import { ROOK_INK, cardInk, SUIT_NAME, SUIT_SYM, packFace, rankLabel } from '../data/cardLabels.js';
import { PostHorn } from './PostHorn.js';

/**
 * `table` is the responsive size used by the hand fan and the trick area: its
 * dimensions are the `--t-card-*` CSS variables (theme.css), which shrink the
 * cards below 768 px and 480 px instead of letting a hand wrap to four rows.
 */
export type CardSize = 'sm' | 'md' | 'lg' | 'xl' | 'table';

type Dim = number | string;

const DIMS: Readonly<
  Record<CardSize, { w: Dim; h: Dim; rank: Dim; symBig: Dim; corner: Dim; cornerX: Dim; horn: number }>
> = {
  sm: { w: 36, h: 50, rank: 14, symBig: 18, corner: 3, cornerX: 5, horn: 16 },
  md: { w: 60, h: 84, rank: 24, symBig: 32, corner: 4, cornerX: 6, horn: 27 },
  lg: { w: 72, h: 100, rank: 32, symBig: 42, corner: 5, cornerX: 7, horn: 32 },
  xl: { w: 88, h: 122, rank: 38, symBig: 52, corner: 6, cornerX: 8, horn: 39 },
  table: {
    w: 'var(--t-card-w)',
    h: 'var(--t-card-h)',
    rank: 'var(--t-card-rank)',
    symBig: 'var(--t-card-sym)',
    corner: 'var(--t-card-corner)',
    cornerX: 'calc(var(--t-card-corner) + 2px)',
    horn: 24,
  },
};

/** The post horn on a Horn's face: half as large again as a suit glyph of the same card. */
const hornSize = (sym: Dim): Dim => (typeof sym === 'number' ? Math.round(sym * 1.5) : `calc(${sym} * 1.5)`);

export interface PlayingCardProps {
  readonly card: Card;
  readonly faceDown?: boolean;
  readonly onClick?: (card: Card) => void;
  readonly disabled?: boolean;
  readonly highlighted?: boolean;
  /** A picker's chosen card (the pass, a bid by discard): lifted clear of the row and ruled thick, so the choice reads at a glance. */
  readonly picked?: boolean;
  /** Tap-then-confirm (3.1 redesign): this card is raised, and the next tap plays it. */
  readonly pressed?: boolean;
  /** The guided hand: the card the coach would play. Ruled thick and raised a little, short of a picked card. */
  readonly suggested?: boolean;
  readonly dimmed?: boolean;
  /** A card of the player's own that the others cannot see (Under the Rose): a band across its foot says so. */
  readonly secret?: boolean;
  readonly size?: CardSize;
  /**
   * What a tap does, for the accessible name ("Play 7♣"). A picker that only
   * chooses cards says so ("Pass 7♣", "Bid with 7♣") rather than "Play".
   */
  readonly verb?: string;
}

export function PlayingCard({
  card,
  faceDown = false,
  onClick,
  disabled = false,
  highlighted = false,
  picked,
  pressed,
  suggested = false,
  dimmed = false,
  secret = false,
  size = 'md',
  verb = 'Play',
}: PlayingCardProps) {
  const dims = DIMS[size];

  if (faceDown) {
    return (
      <div
        className="rounded-md border shrink-0"
        style={{
          width: dims.w,
          height: dims.h,
          background: 'linear-gradient(135deg, #131a2e 0%, #0a0e1a 100%)',
          borderColor: '#2a3550',
          boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
        }}
      >
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ color: 'var(--t-gold)', opacity: 0.5 }}
        >
          <PostHorn size={dims.horn} />
        </div>
      </div>
    );
  }

  const interactive = !!onClick && !disabled;

  const isWizard = card.suit === 'wizard';
  const isJester = card.suit === 'jester';
  // The Muted Horn's trumps: the post horn in gold on the night blue of the card backs, numbered I to IV.
  const isHorn = card.suit === 'horn';
  let background: string;
  let color: string;
  let borderColor: string;
  let cornerLabel: string;
  let centerSym: string;
  let centerColor: string;
  // A face that is not a glyph and a letter (Rook) supplies its own.
  let center: React.ReactNode = null;
  let corner: React.ReactNode = null;
  let name: string | null = null;
  let mirrored = true;

  if (isWizard) {
    background = 'linear-gradient(135deg, #2d1b4e 0%, #1a0f30 100%)';
    color = '#e9d27a';
    borderColor = highlighted ? 'var(--t-gold)' : '#5a3f8c';
    cornerLabel = 'D';
    centerSym = '★';
    centerColor = '#e9d27a';
  } else if (isHorn) {
    background = 'linear-gradient(135deg, #1b2440 0%, #0c1122 100%)';
    color = '#e9d27a';
    borderColor = highlighted ? 'var(--t-gold)' : '#8a6f2f';
    cornerLabel = rankLabel(card);
    centerSym = ' Horn';
    centerColor = '#e9d27a';
  } else if (isJester) {
    background = 'linear-gradient(135deg, #efe7d4 0%, #ddd3bc 100%)';
    color = '#5e6275';
    borderColor = highlighted ? 'var(--t-gold)' : '#bcb29b';
    cornerLabel = 'J';
    centerSym = '✦';
    centerColor = '#7a7f96';
  } else if (packFace() === 'rook') {
    // A Rook card: its number in its colour, as printed, and the colour's
    // initial under the corner number so that hue is never the only cue.
    background = '#f4ede0';
    color = ROOK_INK[card.suit];
    borderColor = highlighted ? 'var(--t-gold)' : '#d8cfb8';
    cornerLabel = rankLabel(card);
    centerSym = '';
    centerColor = color;
    const bird = card.suit === 'joker';
    name = bird ? 'Rook' : `${SUIT_NAME[card.suit]} ${card.rank}`;
    mirrored = false;
    corner = bird ? <span style={{ fontSize: '0.5em', letterSpacing: '0.04em' }}>ROOK</span> : cornerLabel;
    center = bird ? (
      <RookBird size={dims.symBig} />
    ) : (
      // The colour as a band along the foot of the card, lettered, where it shows even in a fanned hand.
      <span
        className="absolute flex items-center"
        style={{
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: '0 0 2px 2px',
          height: '34%',
          paddingLeft: dims.cornerX,
          background: color,
          color: card.suit === 'diamonds' ? '#111' : '#f4ede0',
          fontFamily: 'Outfit, sans-serif',
          fontWeight: 700,
          fontSize: `calc(${typeof dims.rank === 'number' ? `${dims.rank}px` : dims.rank} * 0.62)`,
          lineHeight: 1,
        }}
      >
        {SUIT_SYM[card.suit]}
      </span>
    );
  } else {
    background = '#f4ede0';
    // Of two jokers the little one is the black one.
    color = card.suit === 'joker' ? (card.rank === 16 ? '#111' : '#c8102e') : cardInk(card.suit);
    borderColor = highlighted ? 'var(--t-gold)' : '#d8cfb8';
    cornerLabel = rankLabel(card);
    centerSym = SUIT_SYM[card.suit];
    centerColor = color;
  }

  const cornerStyle: React.CSSProperties = {
    color,
    fontFamily: 'Outfit, sans-serif',
    fontSize: dims.rank,
    fontWeight: 700,
    lineHeight: 1,
    letterSpacing: '-0.02em',
  };

  // The playable cue: gold edge + soft glow, visible without a hover.
  if (interactive && !highlighted) borderColor = 'var(--t-gold)';
  const playableGlow = '0 0 0 1px var(--t-gold), 0 0 12px rgba(201,169,97,0.45)';

  const handleClick = interactive ? () => onClick!(card) : undefined;
  const handleKey = interactive
    ? (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick!(card);
        }
      }
    : undefined;

  return (
    <div
      data-card={card.id}
      // A card that may not be played is set back; on a light table (New York, Paris by day) a stylesheet greys its face
      // and keeps the ink (looks.css, parlor.css), since at this strength it vanished into the paper.
      data-dimmed={dimmed || undefined}
      data-secret={secret || undefined}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? (isHorn ? `${verb} Horn ${cornerLabel}` : `${verb} ${name ?? `${cornerLabel}${centerSym}`}${secret ? ', face down to the others' : ''}`) : undefined}
      aria-disabled={disabled || undefined}
      aria-pressed={interactive && (pressed ?? picked) !== undefined ? (pressed ?? picked) : undefined}
      onClick={handleClick}
      onKeyDown={handleKey}
      className={[
        'relative shrink-0 select-none rounded-md border-2 transition-all duration-200',
        // A visible focus ring is essential for keyboard play: it is the single
        // source of truth for which card Enter/Space will play.
        interactive
          ? 'cursor-pointer hover:-translate-y-3 hover:shadow-2xl outline-hidden focus-visible:ring-2 focus-visible:ring-(--t-gold) focus-visible:ring-offset-2 focus-visible:ring-offset-(--t-bg)'
          : '',
        highlighted ? 'ring-2' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        width: dims.w,
        height: dims.h,
        background,
        borderColor,
        boxShadow: isWizard
          ? '0 2px 10px rgba(90,63,140,0.5), 0 0 18px rgba(233,210,122,0.18)'
          : picked || suggested
            ? '0 0 0 4px var(--t-gold-bright), 0 10px 18px rgba(0,0,0,0.45)'
          : interactive
            ? `${playableGlow}, 0 2px 6px rgba(0,0,0,0.35)`
            : '0 2px 6px rgba(0,0,0,0.35)',
        opacity: dimmed ? 0.35 : 1,
        transform: picked ? 'translateY(-24%)' : pressed ? 'translateY(-14px)' : suggested ? 'translateY(-10px)' : highlighted ? 'translateY(-6px)' : 'translateY(0)',
      }}
    >
      {/* big centered suit/special glyph */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {isHorn ? (
          <PostHorn size={64} style={{ color: centerColor, width: hornSize(dims.symBig), height: hornSize(dims.symBig) }} />
        ) : (
          (center ?? <span style={{ fontSize: dims.symBig, color: centerColor, lineHeight: 1 }}>{centerSym}</span>)
        )}
      </div>
      {/* top-left corner */}
      <div className="absolute" style={{ top: dims.corner, left: dims.cornerX, ...cornerStyle }}>
        {corner ?? cornerLabel}
      </div>
      {/* bottom-right corner, rotated 180 */}
      {mirrored && (
        <div className="absolute rotate-180" style={{ bottom: dims.corner, right: dims.cornerX, ...cornerStyle }}>
          {corner ?? cornerLabel}
        </div>
      )}
    </div>
  );
}

/**
 * The bird on the Rook card: a plain black rook on a perch, drawn here (not
 * the publisher's artwork). Sized like a suit glyph.
 */
export function RookBird({ size }: { readonly size: Dim }) {
  return (
    <svg viewBox="0 0 48 48" style={{ width: `calc(${typeof size === 'number' ? `${size}px` : size} * 1.25)`, height: 'auto' }} aria-hidden>
      <path
        fill="#111"
        d="M8 17l8-3c2-5 7-8 12-7 5 1 8 5 8 10 0 3-1 5-2 7l8 12-7-3-3 5-5-7c-2 1-5 1-7 0l-2 7h6v3H12v-3h5l2-9c-3-2-5-5-5-9z"
      />
      <circle cx="26" cy="14" r="1.6" fill="#f4ede0" />
    </svg>
  );
}
