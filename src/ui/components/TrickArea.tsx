// The four-card centerpiece. Port of the Stage 1 artifact.
//
// Layout: cards positioned by the playing seat's compass position. The lead
// player gets a "led" badge; trump cards (after the lead-suit is fixed) get
// a "trump" badge; if the trick has just resolved, the winner gets a "wins"
// badge with a gold glow. When no trick is in progress, the previous trick
// is faded in as a mini-recap.

import type { CSSProperties } from 'react';
import type { ActiveTrick, CompletedTrick, SeatIndex, Suit } from '../../core/types.js';
import { seatPositionOf, type SeatPosition } from '../data/seatPosition.js';
import { PlayingCard } from './PlayingCard.js';

const POSITION_STYLE: Record<SeatPosition, React.CSSProperties> = {
  south: { left: '50%', bottom: 12, transform: 'translateX(-50%)' },
  north: { left: '50%', top: 12, transform: 'translateX(-50%)' },
  // West and East sit within reach of the centre: on a wide felt the four cards
  // read as one trick, not as cards at opposite walls (12 px is the phone's edge).
  west: { left: 'max(12px, 50% - var(--t-reach, 200px))', top: '50%', transform: 'translateY(-50%)' },
  east: { right: 'max(12px, 50% - var(--t-reach, 200px))', top: '50%', transform: 'translateY(-50%)' },
  // A table of five or six: two more seats along the far side, either side of the middle.
  // A table of five or six: two more seats along the far side, a card's width either side of the middle.
  northwest: { left: 'calc(50% - var(--t-card-w) * 1.1)', top: 12, transform: 'translateX(-50%)' },
  northeast: { left: 'calc(50% + var(--t-card-w) * 1.1)', top: 12, transform: 'translateX(-50%)' },
};
/** At a table of five or six the side cards stand clear of the far row: no card of a trick covers another. */
const WIDE_STYLE: Record<SeatPosition, React.CSSProperties> = {
  ...POSITION_STYLE,
  west: { left: 'max(4px, 50% - var(--t-card-w) * 3)', top: '50%', transform: 'translateY(-50%)' },
  east: { right: 'max(4px, 50% - var(--t-card-w) * 3)', top: '50%', transform: 'translateY(-50%)' },
};

/**
 * Where a card just played comes from: its seat (play.css `.t-play-in`). The
 * viewer's own comes the furthest, up from the hand.
 */
const FROM: Readonly<Record<SeatPosition, CSSProperties>> = {
  south: { '--from-x': '0px', '--from-y': '120px' } as CSSProperties,
  north: { '--from-x': '0px', '--from-y': '-70px' } as CSSProperties,
  west: { '--from-x': '-90px', '--from-y': '0px' } as CSSProperties,
  east: { '--from-x': '90px', '--from-y': '0px' } as CSSProperties,
  northwest: { '--from-x': '-50px', '--from-y': '-70px' } as CSSProperties,
  northeast: { '--from-x': '50px', '--from-y': '-70px' } as CSSProperties,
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
  /** Players at the table: 3 lays the trick out south / west / east (Ninety-Nine). */
  readonly players?: 3 | 4 | 5 | 6;
  /** Learn density (3.1 redesign): the seat whose card is winning the trick so far, marked "winning". */
  readonly winning?: SeatIndex | null;
}

export function TrickArea({
  trick,
  trumpSuit,
  lastTrick,
  resolved = null,
  playerNames,
  viewerSeat = 0,
  players = 4,
  winning = null,
}: TrickAreaProps) {
  // While a resolved trick is held, render its 4 plays at compass positions
  // so the 4th card doesn't blink out of existence the instant it lands.
  if (resolved !== null && trick.plays.length === 0) {
    return (
      <ResolvedTrickView
        resolved={resolved}
        trumpSuit={trumpSuit}
        viewerSeat={viewerSeat}
        players={players}
      />
    );
  }

  const plays = trick.plays;
  const leadSeat = plays.length > 0 ? plays[0]!.seat : null;

  return (
    <div className="relative h-full w-full">
      {/* Whose turn it is is the goal bar's to say, once; a seat that is away says so on its plate. */}
      {plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat, players);
        const isLead = play.seat === leadSeat;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        const isWinning = winning === play.seat && plays.length > 1;
        return (
          <div
            // Keyed by the card: each one mounts as it is played, so each one arrives.
            key={play.card.id}
            data-testid="trick-card"
            data-pos={pos}
            className="absolute transition-all duration-500"
            style={(players > 4 ? WIDE_STYLE : POSITION_STYLE)[pos]}
          >
            <div className="t-play-in mx-auto w-fit" style={FROM[pos]}>
              <PlayingCard card={play.card} size="table" highlighted={isWinning} />
            </div>
            <div className="mt-1.5 text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {isWinning && (
                <div className="text-xs font-semibold" style={{ color: 'var(--t-gold-bright)' }}>
                  winning
                </div>
              )}
              {!isWinning && isLead && (
                <div
                  className="text-xs font-semibold"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em' }}
                >
                  Led
                </div>
              )}
              {!isWinning && !isLead && isTrumpCard && (
                <div
                  className="text-xs font-semibold"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em' }}
                >
                  Trump
                </div>
              )}
            </div>
          </div>
        );
      })}

      {plays.length === 0 && lastTrick && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5">
          <div
            className="text-xs"
            style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
          >
            Previous trick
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
                    className="text-xs"
                    style={{
                      color: isWinner ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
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

    </div>
  );
}

// ─── Resolved trick (held for ~1.4s after the 4th play) ─────────────────────
//
// Same compass-positioned layout as the in-progress trick, but with a glow on
// the winning card and a "wins" badge. The 4 cards stay onscreen so the
// player can see what just happened before the trick scoops.

/** Which way the resolved trick slides: toward the winner's seat. */
const SCOOP: Readonly<Record<SeatPosition, { x: string; y: string }>> = {
  south: { x: '0px', y: '48px' },
  north: { x: '0px', y: '-48px' },
  west: { x: '-56px', y: '0px' },
  east: { x: '56px', y: '0px' },
  northwest: { x: '-40px', y: '-48px' },
  northeast: { x: '40px', y: '-48px' },
};

function ResolvedTrickView({
  resolved,
  trumpSuit,
  viewerSeat,
  players,
}: {
  readonly resolved: CompletedTrick;
  readonly trumpSuit: Suit | null;
  readonly viewerSeat: SeatIndex;
  readonly players: 3 | 4 | 5 | 6;
}) {
  const leadSeat = resolved.plays.length > 0 ? resolved.plays[0]!.seat : null;
  // 3.1 redesign "moments": the winning card lifts as the trick resolves, then near
  // the end of the hold every card slides toward the winner's seat (theme.css
  // .t-trick-win / .t-trick-scoop; reduced motion makes both instant).
  const winnerPos = seatPositionOf(resolved.winner, viewerSeat, players);
  const toward = SCOOP[winnerPos];
  const last = resolved.plays[resolved.plays.length - 1];
  // Who took the trick, and why, is said under the winning card. It used to be
  // a headline across the top of the felt, where the north card covered its
  // middle in every four-player game (smoke test 2026-12-08); the cards leave
  // no free band for a headline at any size, and the goal bar's turn pill
  // names the winner too, as the next to lead.
  return (
    <div className="relative h-full w-full" data-to={winnerPos}>
      {resolved.plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat, players);
        const isLead = play.seat === leadSeat;
        const isWinner = play.seat === resolved.winner;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        return (
          <div
            key={play.seat}
            data-testid="trick-card"
            data-pos={pos}
            className="absolute transition-all duration-500"
            style={{
              ...(players > 4 ? WIDE_STYLE : POSITION_STYLE)[pos],
              filter: isWinner
                ? 'drop-shadow(0 0 14px rgba(244, 220, 142, 0.55))'
                : 'none',
              opacity: isWinner ? 1 : 0.78,
            }}
          >
            {/* As wide as the card: a "Wins" label wider than it is centred under it, not hung to its right. */}
            <div className="t-trick-scoop mx-auto w-fit" style={{ '--scoop-x': toward.x, '--scoop-y': toward.y } as CSSProperties}>
              {/* The trick resolves as its last card lands (the engine does both at once): that card still arrives. */}
              <div className={play === last ? 't-play-in' : undefined} style={play === last ? FROM[pos] : undefined}>
                <div className={isWinner ? 't-trick-win' : undefined}>
                  <PlayingCard card={play.card} size="table" highlighted={isWinner} />
                </div>
              </div>
            </div>
            <div className="mt-1.5 text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {isWinner && (
                // Wider than the card, so it is centred on it and never wraps
                // (a second line would shift a west or east card).
                <div
                  data-testid="trick-result"
                  className="relative z-10 flex justify-center whitespace-nowrap text-xs font-semibold"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em' }}
                >
                  {/* On its own ground: under the north card it lies across the west and east cards. */}
                  <span className="rounded-sm px-1.5" style={{ background: 'var(--t-modal-bg)' }}>
                    Wins · {explainTrickWinner(resolved, trumpSuit)}
                  </span>
                </div>
              )}
              {!isWinner && isLead && (
                <div
                  className="text-xs font-semibold"
                  style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
                >
                  Led
                </div>
              )}
              {!isWinner && !isLead && isTrumpCard && (
                <div
                  className="text-xs font-semibold"
                  style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
                >
                  Trump
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Center status overlay ──────────────────
//
// Sits in the middle of the felt during active play. Three states:
//   - your turn        (monospace, gold-bright, when human is up)
//   - {name} leads     (when the trick is empty)
//   - {name} is playing… (when a bot is deliberating)
//   - {name} is away…    (remote: the seat's connection dropped; waiting)
// Hidden during the resolved-trick hold (the winner readout already says it).

/** Plain-English reason the winning card took the trick. */
function explainTrickWinner(t: CompletedTrick, trumpSuit: Suit | null): string {
  const winning = t.plays.find((p) => p.seat === t.winner);
  if (!winning) return '';
  const c = winning.card;
  if (c.suit === 'wizard') return 'wizard';
  if (trumpSuit !== null && c.suit === trumpSuit) return 'trump';
  if (c.suit === t.leadSuit) return 'high card';
  return 'led';
}
