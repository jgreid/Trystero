// The four-card centerpiece. Port of artifact/trystero.jsx:3732-3816.
//
// Layout: cards positioned by the playing seat's compass position. The lead
// player gets a "led" badge; trump cards (after the lead-suit is fixed) get
// a "trump" badge; if the trick has just resolved, the winner gets a "wins"
// badge with a gold glow. When no trick is in progress, the previous trick
// is faded in as a mini-recap.
//
// Central status overlay (V3 parity, artifact:7056-7068) sits in the middle
// of the felt: "— your turn —", "{name} leads", "{name} is playing…".
// Bottom strip (V3 parity, artifact:6976-7026) shows trump / hearts-broken /
// SS ineligible badges depending on the game.

import type { CSSProperties } from 'react';
import type { ActiveTrick, BreakStatus, CompletedTrick, SeatIndex, Suit } from '../../core/types.js';
import type { GameId } from '../data/gameCatalog.js';
import { seatPositionOf, type SeatPosition } from '../data/seatPosition.js';
import { PlayingCard } from './PlayingCard.js';
import { PostHorn } from './PostHorn.js';

const POSITION_STYLE: Record<'south' | 'west' | 'north' | 'east', React.CSSProperties> = {
  south: { left: '50%', bottom: 12, transform: 'translateX(-50%)' },
  north: { left: '50%', top: 12, transform: 'translateX(-50%)' },
  // West and East sit within reach of the centre: on a wide felt the four cards
  // read as one trick, not as cards at opposite walls (12 px is the phone's edge).
  west: { left: 'max(12px, 50% - var(--t-reach, 200px))', top: '50%', transform: 'translateY(-50%)' },
  east: { right: 'max(12px, 50% - var(--t-reach, 200px))', top: '50%', transform: 'translateY(-50%)' },
};

interface TrickAreaProps {
  readonly trick: ActiveTrick;
  readonly trumpSuit: Suit | null;
  /** SS only — the locked-out (first-broken) suit before trump emerges. */
  readonly ineligibleSuit?: Suit | null;
  readonly breakStatus?: BreakStatus;
  readonly lastTrick: CompletedTrick | null;
  /**
   * When set, render this completed trick as if it were active (4 large cards
   * at compass positions, winner highlighted, "wins" badge). V4's engine
   * resolves tricks atomically; this prop is how the App holds the 4-card
   * tableau visible for ~1.4s after the 4th play so the user can see the
   * trick before it scoops.
   */
  readonly resolved?: CompletedTrick | null;
  /** Current seat to act, or null when not in a playing phase. */
  readonly currentPlayer?: SeatIndex | null;
  /** True when the current player is the viewer (human at south). */
  readonly isHumanTurn?: boolean;
  /** Remote mode: the current player's connection is down (the seat is waiting). */
  readonly currentPlayerAway?: boolean;
  /** Identifies game type for trump/break badge logic. */
  readonly gameId?: GameId;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat?: SeatIndex;
  /** Players at the table: 3 lays the trick out south / west / east (Ninety-Nine). */
  readonly players?: 3 | 4;
  /** Learn density (3.1 redesign): the seat whose card is winning the trick so far, marked "winning". */
  readonly winning?: SeatIndex | null;
}

export function TrickArea({
  trick,
  trumpSuit,
  lastTrick,
  resolved = null,
  currentPlayer = null,
  isHumanTurn = false,
  currentPlayerAway = false,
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
      <CenterStatus
        currentPlayer={currentPlayer}
        playerNames={playerNames}
        isHumanTurn={isHumanTurn}
        away={currentPlayerAway}
        trickPlayCount={plays.length}
        viewerHasPlayed={plays.some((p) => seatPositionOf(p.seat, viewerSeat, players) === 'south')}
      />
      {plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat, players);
        const isLead = play.seat === leadSeat;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        const isWinning = winning === play.seat && plays.length > 1;
        return (
          <div
            key={play.seat}
            data-testid="trick-card"
            className="absolute transition-all duration-500"
            style={POSITION_STYLE[pos]}
          >
            <PlayingCard card={play.card} size="table" highlighted={isWinning} />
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

/** Which way the resolved trick slides: toward the winner's seat. */
const SCOOP: Readonly<Record<SeatPosition, { x: string; y: string }>> = {
  south: { x: '0px', y: '48px' },
  north: { x: '0px', y: '-48px' },
  west: { x: '-56px', y: '0px' },
  east: { x: '56px', y: '0px' },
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
  readonly players: 3 | 4;
}) {
  const leadSeat = resolved.plays.length > 0 ? resolved.plays[0]!.seat : null;
  // 3.1 redesign "moments": the winning card lifts as the trick resolves, then near
  // the end of the hold every card slides toward the winner's seat (theme.css
  // .t-trick-win / .t-trick-scoop; reduced motion makes both instant).
  const toward = SCOOP[seatPositionOf(resolved.winner, viewerSeat, players)];
  // Who took the trick, and why, is said under the winning card. It used to be
  // a headline across the top of the felt, where the north card covered its
  // middle in every four-player game (smoke test 2026-12-08); the cards leave
  // no free band for a headline at any size, and the goal bar's turn pill
  // names the winner too, as the next to lead.
  return (
    <div className="relative h-full w-full">
      {resolved.plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat, players);
        const isLead = play.seat === leadSeat;
        const isWinner = play.seat === resolved.winner;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        return (
          <div
            key={play.seat}
            data-testid="trick-card"
            className="absolute transition-all duration-500"
            style={{
              ...POSITION_STYLE[pos],
              filter: isWinner
                ? 'drop-shadow(0 0 14px rgba(244, 220, 142, 0.55))'
                : 'none',
              opacity: isWinner ? 1 : 0.78,
            }}
          >
            <div className="t-trick-scoop" style={{ '--scoop-x': toward.x, '--scoop-y': toward.y } as CSSProperties}>
              <div className={isWinner ? 't-trick-win' : undefined}>
                <PlayingCard card={play.card} size="table" highlighted={isWinner} />
              </div>
            </div>
            <div className="mt-1.5 text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {isWinner && (
                // Wider than the card, so it is centred on it and never wraps
                // (a second line would shift a west or east card).
                <div
                  data-testid="trick-result"
                  className="flex justify-center whitespace-nowrap text-xs font-semibold"
                  style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em' }}
                >
                  Wins · {explainTrickWinner(resolved, trumpSuit)}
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

// ─── Center status overlay (V3 parity, artifact:7056-7068) ──────────────────
//
// Sits in the middle of the felt during active play. Three states:
//   - your turn        (monospace, gold-bright, when human is up)
//   - {name} leads     (when the trick is empty)
//   - {name} is playing… (when a bot is deliberating)
//   - {name} is away…    (remote: the seat's connection dropped; waiting)
// Hidden during the resolved-trick hold (the winner readout already says it).

function CenterStatus({
  currentPlayer,
  playerNames,
  isHumanTurn,
  away,
  trickPlayCount,
  viewerHasPlayed,
}: {
  /** The viewer's own card is on the felt, in the south slot. */
  readonly viewerHasPlayed: boolean;
  readonly currentPlayer: SeatIndex | null;
  readonly playerNames: readonly [string, string, string, string];
  readonly isHumanTurn: boolean;
  readonly away: boolean;
  readonly trickPlayCount: number;
}) {
  if (currentPlayer === null) return null;
  // A human dummy's turn is played by the declarer: "You is playing…" read wrong.
  const name = playerNames[currentPlayer] === 'You' ? 'Your hand' : playerNames[currentPlayer];
  let text: string;
  let active = false;
  if (isHumanTurn) {
    text = 'Your turn';
    active = true;
  } else if (away) {
    text = `${name} is away…`;
  } else if (trickPlayCount === 0) {
    text = `${name} leads`;
  } else {
    text = `${name} is playing…`;
  }
  return (
    <div
      // From the tablet layout up the south card (100 px in a 280 px row)
      // covers this line, so it steps aside once that card is down: the goal
      // bar's turn pill and the lit seat still say who is to play.
      className={`t-turn pointer-events-none absolute left-1/2 top-[57%] -translate-x-1/2 -translate-y-1/2${viewerHasPlayed ? ' md:hidden' : ''}`}
      style={{
        fontFamily: active ? 'Outfit, sans-serif' : 'Cormorant Garamond, serif',
        fontStyle: active ? 'normal' : 'italic',
        fontSize: active ? '1.5rem' : '1.25rem',
        fontWeight: active ? 600 : 400,
        color: active ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </div>
  );
}

// The trump / hearts-broken / SS-ineligible strip moved to the goal bar (3.1 redesign step 2).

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
