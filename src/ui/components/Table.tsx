// The four-compass card table.
//
// Compass-positions are computed from `viewerSeat` so the active human is
// always at south during hot-seat play. The TrickArea sits at center; bot
// panels (with their speech bubbles + per-seat bid badges) ring the felt.
//
// Layout lives in theme.css (`.t-felt`, grid areas): three columns at ≥ 768 px,
// a stacked felt below it (North, West + East side by side, a full-width
// trick area, the South strip).
//
// All inputs are server-state-shaped: HandState, scores, trick counts,
// bids, etc. This keeps the component reusable by RemoteApp (driven by
// useRemoteMatch's reconstructed HandState) without coupling to local-mode
// useMatch internals.

import type { ReactNode } from 'react';
import type { GameId } from '../data/gameCatalog.js';
import type { SeatPosition } from '../data/seatPosition.js';
import { STRATEGY_META } from '../data/strategyMeta.js';
import { sortHandForDisplay } from '../data/cardLabels.js';
import { controllerOf } from '../../core/types.js';
import type { Card, CompletedTrick, GameDef, HandState, Premium, SeatIndex, SeatTuple } from '../../core/types.js';
import { GAMES } from '../../games/index.js';
import type { SeatPresence } from '../../wire/types.js';
import { BidBadge } from './BidBadge.js';
import { BotPanel, PresenceChip } from './BotPanel.js';
import { DummyHand } from './DummyHand.js';
import { MiniCard } from './MiniCard.js';
import type { Speech } from './SpeechBubble.js';
import { TrickArea } from './TrickArea.js';

const STRAIN_GLYPH = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' } as const;

const SEAT_LABEL: Record<SeatPosition, string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
};

export interface TableProps {
  readonly hand: HandState;
  readonly gameId: GameId;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly lastTrick: CompletedTrick | null;
  /** When set, the trick-area renders this trick as held-resolved (V3 1.4s beat). */
  readonly resolvedTrick: CompletedTrick | null;
  /** True while the held-resolved trick is on screen — affects trick-counter math. */
  readonly trickHoldActive: boolean;
  readonly dealer: SeatIndex;
  readonly bids: readonly (number | null)[];
  readonly viewerSeat: SeatIndex;
  readonly seats: readonly [string, string, string, string];
  readonly showAllHands: boolean;
  readonly seatSpeech: readonly (Speech | null)[];
  /** Remote mode: who is behind each seat (see wire `SeatPresence`). Absent locally. */
  readonly presence?: SeatTuple<SeatPresence>;
  /** Bridge: lets the exposed dummy, drawn in its own seat, be played by a declaring viewer. */
  readonly dummyPlay?: DummyPlay;
  /**
   * Bridge: each seat's bid card. `label` is the short system name shown on the
   * seat ("SA"); null hides the button for that seat. `open` shows the card.
   */
  readonly bidCards?: { readonly label: (seat: SeatIndex) => string | null; readonly open: (seat: SeatIndex) => void };
}

/** What the felt needs to make the dummy playable: the declarer plays it on the dummy's turn. */
export interface DummyPlay {
  readonly def: GameDef;
  /** The table is free for a move (no summary, no held trick, no move in flight). */
  readonly enabled: boolean;
  readonly onPlay: (card: Card) => void;
}

export function Table({
  hand,
  gameId,
  playerNames,
  scores,
  tricksWon,
  handCounts,
  lastTrick,
  resolvedTrick,
  trickHoldActive,
  dealer,
  bids,
  viewerSeat,
  seats,
  showAllHands,
  seatSpeech,
  presence,
  dummyPlay,
  bidCards,
}: TableProps) {
  const activeSeat = activeSeatOf(hand);
  // Knockout Whist: a seat dealt no cards this hand is out.
  const isOut = (s: SeatIndex): boolean => hand.seatsInPlay !== undefined && !hand.seatsInPlay[s];
  const presenceAt = (seat: SeatIndex) => (presence ? { presence: presence[seat] } : {});
  const hasBidding = gameId === 'ohHell' || gameId === 'wizard' || gameId === 'spades' || gameId === 'ninetyNine';
  // Ninety-Nine: three players. The next two seats in turn sit left and
  // right, and north is the empty chair (not drawn).
  const players = GAMES[gameId].seatCount === 3 ? 3 : 4;

  // Compute the seat at each compass position from viewer's perspective.
  const seatAt: Record<SeatPosition, SeatIndex> =
    players === 3
      ? {
          south: viewerSeat,
          west: ((viewerSeat + 1) % 3) as SeatIndex,
          north: 3,
          east: ((viewerSeat + 2) % 3) as SeatIndex,
        }
      : {
          south: viewerSeat,
          west: ((viewerSeat + 1) % 4) as SeatIndex,
          north: ((viewerSeat + 2) % 4) as SeatIndex,
          east: ((viewerSeat + 3) % 4) as SeatIndex,
        };
  // Secret bids (Ninety-Nine): shown as hidden rather than "bidding…", and a
  // declared or revealed bid carries its premium.
  // A local hand holds every real bid: mask the secret ones here, as the wire
  // projection does for a remote table (the viewer's own is always shown, and
  // "show all hands" shows everything).
  const secret = (s: SeatIndex) => hand.hiddenBids?.[s] === true && s !== viewerSeat && !showAllHands;
  const bidFlags = (s: SeatIndex) => ({
    ...(secret(s) ? { hidden: true } : {}),
    ...(hand.premium?.seat === s ? { premium: hand.premium.kind } : {}),
  });
  const shownBids = hand.hiddenBids ? bids.map((b, s) => (secret(s as SeatIndex) ? null : b)) : bids;

  // Bridge: the exposed dummy sits face-up in its own seat once the opening
  // lead is made. A viewer who IS the dummy already has these cards in the fan.
  const dummySeat = hand.phase.kind === 'playing' ? (hand.exposedSeat ?? null) : null;

  // "Show all hands" (local observation/debug aid): reveal the three OPPONENT
  // seats' cards face-up (the viewer's own hand is already the fan below the
  // felt). Only ever true in local mode, where `hand.hands` holds real cards;
  // RemoteApp hard-codes it false and its opponent hands are placeholders.
  //
  // Caveat: in multi-human HOT-SEAT play this defeats handoff concealment —
  // opponent seats stay face-up between turns instead of being hidden until the
  // HandoffOverlay is accepted, so the next human sees everyone's cards. It's an
  // observation aid meant for solo-vs-bots watching; SettingsModal's toggle warns
  // when it's enabled alongside more than one human seat.
  const revealFor = (seat: SeatIndex): readonly Card[] | null =>
    showAllHands && seat !== viewerSeat && seat !== dummySeat ? hand.hands[seat] : null;

  const cardButton = (seat: SeatIndex): ReactNode => {
    const l = bidCards?.label(seat) ?? null;
    if (!bidCards || l === null) return null;
    return (
      <button
        type="button"
        onClick={() => bidCards.open(seat)}
        aria-label={`${playerNames[seat] === 'You' ? 'Your' : `${playerNames[seat]}'s`} bid card: ${l}`}
        title="Bid card: what this seat's bids mean"
        className="t-hover-fill rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-widest"
        style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
      >
        {l} card
      </button>
    );
  };

  const contract = hand.contract ?? null;
  const viewerIsDeclarer = contract !== null && contract.declarer === viewerSeat;
  const dummyAt = (seat: SeatIndex) =>
    dummySeat === seat && seat !== viewerSeat && dummyPlay !== undefined ? (
      <DummyHand
        def={dummyPlay.def}
        state={hand}
        dummySeat={seat}
        dummyName={playerNames[seat]}
        enabled={viewerIsDeclarer && dummyPlay.enabled}
        viewerIsDeclarer={viewerIsDeclarer}
        {...(contract ? { declarerName: playerNames[contract.declarer] } : {})}
        {...(viewerIsDeclarer ? { onPlay: dummyPlay.onPlay } : {})}
      />
    ) : null;

  // "Trick N / total" — V3 parity (artifact:6798-6804). During the hold, show
  // the trick that's still on screen (don't preview the next one); during
  // play, show the in-progress trick number. Max across seats, not seat 0's
  // count: the engine removes a card from the hand the moment it's played, so
  // once seat 0 has played into the OPEN trick its count is one short and the
  // denominator would flicker (worst case "trick 12 / 12" on the final trick of
  // a 13-trick hand). A seat that hasn't played to the open trick still holds
  // one card per remaining trick, open trick included.
  const trickCounter = ((): string | null => {
    if (hand.phase.kind !== 'playing' && hand.phase.kind !== 'scoring') return null;
    const total = Math.max(...handCounts) + hand.completedTricks.length;
    if (total === 0) return null;
    const shown =
      trickHoldActive || hand.phase.kind === 'scoring'
        ? hand.completedTricks.length
        : Math.min(hand.completedTricks.length + 1, total);
    return `trick ${shown} / ${total}`;
  })();

  return (
    <section
      className="t-felt relative"
      style={{
        background:
          'radial-gradient(circle at 50% 35%, var(--t-felt-1), var(--t-felt-2) 60%, var(--t-felt-3) 100%)',
        border: '1px solid var(--t-felt-border)',
        borderRadius: 16,
        boxShadow: 'inset 0 0 60px var(--t-felt-shadow)',
      }}
    >
      <div className="t-felt-north min-w-0">
        {players === 4 && <SeatSlot
          seat={seatAt.north}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.north]}
          position="north"
          bids={shownBids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.north] ?? null}
          revealCards={revealFor(seatAt.north)}
          {...presenceAt(seatAt.north)}
          out={isOut(seatAt.north)}
          exposed={dummyAt(seatAt.north)}
          bidFlags={bidFlags(seatAt.north)}
          cardButton={cardButton(seatAt.north)}
        />}
      </div>

      <div className="t-felt-west flex min-h-0 min-w-0 flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.west}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.west]}
          position="west"
          bids={shownBids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.west] ?? null}
          revealCards={revealFor(seatAt.west)}
          {...presenceAt(seatAt.west)}
          out={isOut(seatAt.west)}
          exposed={dummyAt(seatAt.west)}
          bidFlags={bidFlags(seatAt.west)}
          cardButton={cardButton(seatAt.west)}
        />
      </div>

      <div className="t-felt-trick min-w-0">
        <TrickArea
          trick={hand.phase.kind === 'playing' ? hand.phase.trick : { leadSuit: null, plays: [] }}
          trumpSuit={hand.trump.suit}
          ineligibleSuit={hand.trump.ineligible}
          breakStatus={hand.breakStatus}
          lastTrick={lastTrick}
          resolved={resolvedTrick}
          currentPlayer={
            hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null
          }
          isHumanTurn={
            hand.phase.kind === 'playing' &&
            // Bridge: the declarer controls the dummy's turns, so "the viewer
            // must act" is a controller question, not a currentPlayer one. A
            // human dummy on the dummy's turn has no move (their bot/partner
            // declarer plays it); a human declarer DOES act on the dummy's
            // turn. controllerOf is the identity for every other game.
            controllerOf(hand, hand.phase.currentPlayer) === viewerSeat &&
            seats[viewerSeat] === 'human'
          }
          currentPlayerAway={
            // The controller, not the seat on turn: a Bridge dummy's turn is
            // the declarer's to play, so it is the declarer's absence that
            // stalls the table.
            presence !== undefined &&
            hand.phase.kind === 'playing' &&
            presence[controllerOf(hand, hand.phase.currentPlayer)] === 'away'
          }
          gameId={gameId}
          playerNames={playerNames}
          viewerSeat={viewerSeat}
          players={players}
        />
      </div>

      <div className="t-felt-east flex min-h-0 min-w-0 flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.east}
          playerNames={playerNames}
          scores={scores}
          handCounts={handCounts}
          tricksWon={tricksWon}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.east]}
          position="east"
          bids={shownBids}
          hasBidding={hasBidding}
          speech={seatSpeech[seatAt.east] ?? null}
          revealCards={revealFor(seatAt.east)}
          {...presenceAt(seatAt.east)}
          out={isOut(seatAt.east)}
          exposed={dummyAt(seatAt.east)}
          bidFlags={bidFlags(seatAt.east)}
          cardButton={cardButton(seatAt.east)}
        />
      </div>

      <div className="t-felt-south flex flex-wrap items-baseline justify-center gap-2">
        <span
          className="text-[11px] font-semibold uppercase leading-none"
          style={{
            color: 'var(--t-gold-bright)',
            background: 'var(--t-border-soft)',
            border: '1px solid rgba(201,169,97,0.45)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
            padding: '2px 5px',
          }}
        >
          {SEAT_LABEL.south}
        </span>
        <span
          className="text-xl italic"
          style={{
            color: activeSeat === seatAt.south ? 'var(--t-gold-bright)' : 'var(--t-text)',
            fontFamily: 'Cormorant Garamond, serif',
          }}
        >
          {playerNames[seatAt.south]}
        </span>
        {dealer === seatAt.south && (
          <span
            className="text-[11px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--t-text-dim)' }}
          >
            D
          </span>
        )}
        {cardButton(seatAt.south)}
        {/* A spectator's south seat is somebody else's: show its presence too. */}
        {presence !== undefined && <PresenceChip presence={presence[seatAt.south]} />}
        {activeSeat === seatAt.south && (
          <span
            className="ml-2 animate-pulse text-[11px] uppercase tracking-widest"
            style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}
          >
            {hand.phase.kind === 'bidding'
              ? 'your bid'
              : hand.phase.kind === 'passing'
                ? hand.phase.pass.direction === 'discard'
                  ? 'bid with 3'
                  : 'choose 3'
                : 'your turn'}
          </span>
        )}
        <span
          className="ml-3 text-[11px] uppercase tracking-widest"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
        >
          {tricksWon[seatAt.south]} trick{tricksWon[seatAt.south] === 1 ? '' : 's'}
        </span>
        {hasBidding && (
          <span className="ml-2">
            <BidBadge bid={shownBids[seatAt.south] ?? null} tricks={tricksWon[seatAt.south]} variant="wide" {...bidFlags(seatAt.south)} />
          </span>
        )}
        {/* Bridge: the contract stays in view on the felt (a phone's score
            column is far below). */}
        {contract !== null && (
          <span
            className="ml-2 text-[11px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
          >
            {contract.level}
            {STRAIN_GLYPH[contract.strain]}
            {contract.doubling === 'doubled' ? 'X' : contract.doubling === 'redoubled' ? 'XX' : ''} by {playerNames[contract.declarer]} · needs {6 + contract.level}
          </span>
        )}
        {/* `.t-trick-counter`: pinned to the felt's top-left corner at ≥ 768 px;
            inline here on a phone, where that corner is North's panel. */}
        {trickCounter !== null && (
          <span
            className="t-trick-counter pointer-events-none text-xs uppercase tracking-widest"
            style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}
          >
            {trickCounter}
          </span>
        )}
      </div>
    </section>
  );
}

function SeatSlot({
  seat,
  playerNames,
  scores,
  handCounts,
  tricksWon,
  activeSeat,
  dealer,
  strategyId,
  position,
  bids,
  hasBidding,
  speech,
  revealCards,
  presence,
  out,
  exposed,
  bidFlags,
  cardButton,
}: {
  readonly cardButton?: ReactNode;
  readonly out?: boolean;
  /** Ninety-Nine: the seat's bid is secret, or carries a declare / reveal premium. */
  readonly bidFlags?: { readonly hidden?: boolean; readonly premium?: Premium };
  /** Bridge: the face-up dummy, drawn inside this seat's panel. */
  readonly exposed?: ReactNode;
  readonly seat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly activeSeat: SeatIndex | null;
  readonly dealer: SeatIndex;
  readonly strategyId: string;
  readonly position: SeatPosition;
  readonly bids: readonly (number | null)[];
  readonly hasBidding: boolean;
  readonly speech: Speech | null;
  /** "Show all hands": this seat's cards to reveal face-up, or null when off. */
  readonly revealCards: readonly Card[] | null;
  readonly presence?: SeatPresence;
}) {
  const meta = STRATEGY_META[strategyId];
  return (
    <>
      <BotPanel
        name={playerNames[seat]}
        score={scores[seat]}
        handCount={handCounts[seat]}
        tricksWon={tricksWon[seat]}
        isActive={activeSeat === seat}
        isDealer={dealer === seat}
        seatLabel={SEAT_LABEL[position]}
        {...(meta ? { strategyShort: meta.short } : {})}
        position={position}
        speech={speech}
        {...(presence !== undefined ? { presence } : {})}
        {...(out ? { out } : {})}
        {...(exposed ? { exposed } : {})}
        {...(cardButton ? { cardButton } : {})}
      />
      {hasBidding && (
        <div
          className={position === 'west' || position === 'east' ? 'mt-1 flex justify-center' : 'mt-1 flex justify-end pr-2'}
        >
          <BidBadge
            bid={bids[seat] ?? null}
            tricks={tricksWon[seat]}
            variant={position === 'north' ? 'wide' : 'compact'}
            {...bidFlags}
          />
        </div>
      )}
      {revealCards !== null && revealCards.length > 0 && (
        <div
          className="mt-1 flex flex-wrap justify-center pl-2"
          role="group"
          aria-label={`${playerNames[seat]}'s hand (revealed): ${revealCards.length} cards`}
        >
          {sortHandForDisplay(revealCards).map((card) => (
            <MiniCard key={card.id} card={card} />
          ))}
        </div>
      )}
    </>
  );
}

/** Seat currently acting (bidder or playing-player), or null in non-active phases. */
function activeSeatOf(state: HandState): SeatIndex | null {
  if (state.phase.kind === 'bidding') return state.phase.bidder;
  if (state.phase.kind === 'auction') return state.phase.toCall;
  if (state.phase.kind === 'trumpSelection') return state.phase.toAct;
  if (state.phase.kind === 'playing') return state.phase.currentPlayer;
  return null;
}
