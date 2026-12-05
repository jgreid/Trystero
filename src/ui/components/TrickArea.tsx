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

import type { ActiveTrick, BreakStatus, CompletedTrick, SeatIndex, Suit } from '../../core/types.js';
import type { GameId } from '../data/gameCatalog.js';
import { IS_RED, SUIT_SYM } from '../data/cardLabels.js';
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
}

export function TrickArea({
  trick,
  trumpSuit,
  ineligibleSuit = null,
  breakStatus,
  lastTrick,
  resolved = null,
  currentPlayer = null,
  isHumanTurn = false,
  currentPlayerAway = false,
  gameId,
  playerNames,
  viewerSeat = 0,
  players = 4,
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
      />
      <TrumpStrip
        {...(gameId !== undefined ? { gameId } : {})}
        trumpSuit={trumpSuit}
        ineligibleSuit={ineligibleSuit}
        {...(breakStatus !== undefined ? { breakStatus } : {})}
      />
      {plays.map((play) => {
        const pos = seatPositionOf(play.seat, viewerSeat, players);
        const isLead = play.seat === leadSeat;
        const isTrumpCard = trumpSuit !== null && play.card.suit === trumpSuit;
        return (
          <div
            key={play.seat}
            data-testid="trick-card"
            className="absolute transition-all duration-500"
            style={POSITION_STYLE[pos]}
          >
            <PlayingCard card={play.card} size="table" />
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
  players,
}: {
  readonly resolved: CompletedTrick;
  readonly trumpSuit: Suit | null;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  readonly players: 3 | 4;
}) {
  const leadSeat = resolved.plays.length > 0 ? resolved.plays[0]!.seat : null;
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
            <PlayingCard card={play.card} size="table" highlighted={isWinner} />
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
}: {
  readonly currentPlayer: SeatIndex | null;
  readonly playerNames: readonly [string, string, string, string];
  readonly isHumanTurn: boolean;
  readonly away: boolean;
  readonly trickPlayCount: number;
}) {
  if (currentPlayer === null) return null;
  const name = playerNames[currentPlayer];
  let text: string;
  let active = false;
  if (isHumanTurn) {
    text = '— your turn —';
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
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      style={{
        fontFamily: active ? 'JetBrains Mono, monospace' : 'Cormorant Garamond, serif',
        fontStyle: active ? 'normal' : 'italic',
        fontSize: active ? '1.05rem' : '0.95rem',
        fontWeight: active ? 600 : 400,
        color: active ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
        letterSpacing: active ? '0.05em' : '0.01em',
        whiteSpace: 'nowrap',
        opacity: 0.85,
      }}
    >
      {text}
    </div>
  );
}

// ─── Trump / hearts-broken / SS-ineligible strip (artifact:6976-7026) ───────

function TrumpStrip({
  gameId,
  trumpSuit,
  ineligibleSuit,
  breakStatus,
}: {
  readonly gameId?: GameId;
  readonly trumpSuit: Suit | null;
  readonly ineligibleSuit: Suit | null;
  readonly breakStatus?: BreakStatus;
}) {
  if (!gameId) return null;
  const content = trumpStripContent(gameId, trumpSuit, ineligibleSuit, breakStatus);
  if (content === null) return null;
  return (
    <div
      className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2"
      style={{ fontFamily: 'Outfit, sans-serif' }}
    >
      {content}
    </div>
  );
}

function trumpStripContent(
  gameId: GameId,
  trumpSuit: Suit | null,
  ineligibleSuit: Suit | null,
  breakStatus: BreakStatus | undefined,
): React.ReactNode {
  if (gameId === 'hearts') {
    if (breakStatus?.heartsBroken) {
      return (
        <>
          <Label text="hearts broken" />
          <SuitGlyph suit="hearts" tone="gold" />
        </>
      );
    }
    return <Label text="hearts not yet broken" tone="fade" />;
  }
  if (gameId === 'sloppySeconds') {
    if (trumpSuit) {
      return (
        <>
          <Label text="trump" />
          <SuitGlyph suit={trumpSuit} tone="gold" />
        </>
      );
    }
    if (ineligibleSuit) {
      return (
        <>
          <Label text="ineligible" tone="dim" />
          <SuitGlyph suit={ineligibleSuit} tone="dim" />
        </>
      );
    }
    return <Label text="no breaks yet" tone="fade" />;
  }
  // Whist / Oh Hell / Wizard / Diminishing Whist — trump is fixed at deal.
  if (trumpSuit) {
    return (
      <>
        <Label text="trump" />
        <SuitGlyph suit={trumpSuit} tone="gold" />
      </>
    );
  }
  if (gameId === 'wizard') return <Label text="no trump" tone="fade" />;
  return null;
}

function Label({ text, tone = 'gold' }: { text: string; tone?: 'gold' | 'dim' | 'fade' }) {
  const color =
    tone === 'gold' ? 'var(--t-gold)' : tone === 'dim' ? 'var(--t-text-dim)' : 'var(--t-text-fade)';
  return (
    <span
      className="text-[10px] uppercase tracking-widest"
      style={{ color, letterSpacing: '0.18em' }}
    >
      {text}
    </span>
  );
}

function SuitGlyph({ suit, tone }: { suit: Suit; tone: 'gold' | 'dim' }) {
  const isRed = IS_RED[suit];
  const color = isRed ? 'var(--t-red)' : tone === 'gold' ? 'var(--t-gold)' : 'var(--t-text-fade)';
  return (
    <span style={{ fontSize: '1.2rem', color, lineHeight: 1 }}>{SUIT_SYM[suit]}</span>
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
