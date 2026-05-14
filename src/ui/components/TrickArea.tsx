// The four-card centerpiece. Port of artifact/trystero.jsx:3732-3816.
//
// Layout: cards positioned by the playing seat's compass position. The lead
// player gets a "led" badge; trump cards (after the lead-suit is fixed) get
// a "trump" badge; if the trick has just resolved, the winner gets a "wins"
// badge with a gold glow. When no trick is in progress, the previous trick
// is faded in as a mini-recap.

import type { ActiveTrick, CompletedTrick, SeatIndex, Suit } from '../../core/types.js';
import { seatPositionOf } from '../data/seatPosition.js';
import { PlayingCard } from './PlayingCard.js';
import { PostHorn } from './PostHorn.js';

const POSITION_STYLE: Record<'south' | 'west' | 'north' | 'east', React.CSSProperties> = {
  south: { left: '50%', bottom: 12, transform: 'translateX(-50%)' },
  north: { left: '50%', top: 12, transform: 'translateX(-50%)' },
  west: { left: 12, top: '50%', transform: 'translateY(-50%)' },
  east: { right: 12, top: '50%', transform: 'translateY(-50%)' },
};

interface TrickAreaProps {
  readonly trick: ActiveTrick;
  readonly trumpSuit: Suit | null;
  readonly lastTrick: CompletedTrick | null;
  /**
   * When set, render this completed trick as if it were active (4 large cards
   * at compass positions, winner highlighted, "wins" badge). V4's engine
   * resolves tricks atomically; this prop is how the App holds the 4-card
   * tableau visible for ~1.4s after the 4th play so the user can see the
   * trick before it scoops.
   */
  readonly resolved?: CompletedTrick | null;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat?: SeatIndex;
}

export function TrickArea({
  trick,
  trumpSuit,
  lastTrick,
  resolved = null,
  playerNames,
  viewerSeat = 0,
}: TrickAreaProps) {
  // While a resolved trick is held, render its 4 plays at compass positions
  // so the 4th card doesn't blink out of existence the instant it lands.
  if (resolved !== null && trick.plays.length === 0) {
    return (
      <ResolvedTrickView
        resolved={resolved}
        trumpSuit={trumpSuit}
        playerNames={playerNames}
        viewerSeat={viewerSeat}
      />
    );
  }

  const plays = trick.plays;
  const leadSeat = plays.length > 0 ? plays[0]!.seat : null;

  return (
    <div className="relative h-full w-full">
      {plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat);
        const isLead = play.seat === leadSeat;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        return (
          <div key={play.seat} className="absolute transition-all duration-500" style={POSITION_STYLE[pos]}>
            <PlayingCard card={play.card} size="lg" />
            <div className="mt-1.5 text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {isLead && (
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}
                >
                  led
                </div>
              )}
              {!isLead && isTrumpCard && (
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}
                >
                  trump
                </div>
              )}
            </div>
          </div>
        );
      })}

      {plays.length === 0 && lastTrick && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5">
          <div
            className="text-[11px] uppercase"
            style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.25em' }}
          >
            previous trick
          </div>
          <div className="flex items-end gap-2">
            {lastTrick.plays.map((p) => {
              const isWinner = p.seat === lastTrick.winner;
              return (
                <div
                  key={p.seat}
                  className="flex flex-col items-center gap-1"
                  style={{ opacity: isWinner ? 1 : 0.55 }}
                >
                  <PlayingCard card={p.card} size="sm" highlighted={isWinner} />
                  <div
                    className="text-[10px] uppercase tracking-wider"
                    style={{
                      color: isWinner ? 'var(--t-gold-bright)' : 'var(--t-text-fade)',
                      fontFamily: 'Outfit, sans-serif',
                      fontWeight: isWinner ? 700 : 500,
                    }}
                  >
                    {playerNames[p.seat].slice(0, 4)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {plays.length === 0 && !lastTrick && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <PostHorn size={180} style={{ color: 'var(--t-gold)', opacity: 0.07 }} />
        </div>
      )}
    </div>
  );
}

// ─── Resolved trick (held for ~1.4s after the 4th play) ─────────────────────
//
// Same compass-positioned layout as the in-progress trick, but with a glow on
// the winning card and a "wins" badge. The 4 cards stay onscreen so the
// player can see what just happened before the trick scoops.

function ResolvedTrickView({
  resolved,
  trumpSuit,
  playerNames,
  viewerSeat,
}: {
  readonly resolved: CompletedTrick;
  readonly trumpSuit: Suit | null;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
}) {
  const leadSeat = resolved.plays.length > 0 ? resolved.plays[0]!.seat : null;
  return (
    <div className="relative h-full w-full">
      {resolved.plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat);
        const isLead = play.seat === leadSeat;
        const isWinner = play.seat === resolved.winner;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        return (
          <div
            key={play.seat}
            className="absolute transition-all duration-500"
            style={{
              ...POSITION_STYLE[pos],
              filter: isWinner
                ? 'drop-shadow(0 0 14px rgba(244, 220, 142, 0.55))'
                : 'none',
              opacity: isWinner ? 1 : 0.78,
            }}
          >
            <PlayingCard card={play.card} size="lg" highlighted={isWinner} />
            <div className="mt-1.5 text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {isWinner && (
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}
                >
                  wins
                </div>
              )}
              {!isWinner && isLead && (
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--t-text-fade)', letterSpacing: '0.18em' }}
                >
                  led
                </div>
              )}
              {!isWinner && !isLead && isTrumpCard && (
                <div
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--t-text-fade)', letterSpacing: '0.18em' }}
                >
                  trump
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div
        className="pointer-events-none absolute left-1/2 top-2 flex -translate-x-1/2 items-baseline gap-2 whitespace-nowrap text-center"
      >
        <span
          className="italic"
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontSize: '1.05rem',
            color: 'var(--t-text-2)',
          }}
        >
          {playerNames[resolved.winner]}
        </span>
        <span
          style={{
            color: 'var(--t-text-dim)',
            fontSize: '0.85rem',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          takes the trick
        </span>
        <span
          className="uppercase tracking-widest"
          style={{
            fontSize: '0.65rem',
            color: explainTrickWinner(resolved, trumpSuit) === 'trump'
              ? 'var(--t-gold)'
              : 'var(--t-text-fade)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          · {explainTrickWinner(resolved, trumpSuit)}
        </span>
      </div>
    </div>
  );
}

/** Plain-English reason the winning card took the trick. */
function explainTrickWinner(t: CompletedTrick, trumpSuit: Suit | null): string {
  const winning = t.plays.find((p) => p.seat === t.winner);
  if (!winning) return '';
  const c = winning.card;
  if (c.suit === 'wizard') return 'wizard';
  if (trumpSuit !== null && c.suit === trumpSuit) return 'trump';
  if (c.suit === t.leadSuit) return 'highest of lead';
  return 'leader';
}
