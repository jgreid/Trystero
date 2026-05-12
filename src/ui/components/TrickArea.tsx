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
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat?: SeatIndex;
}

export function TrickArea({
  trick,
  trumpSuit,
  lastTrick,
  playerNames,
  viewerSeat = 0,
}: TrickAreaProps) {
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
