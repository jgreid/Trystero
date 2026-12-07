// What the viewer acts with, the same in both apps (E10): the bid / call
// pickers, and the dock under the felt — the Hearts pass picker, for a human
// Bridge dummy the bot declarer's cards, the hand fan. (The dummy itself is
// drawn in its own seat on the felt: Table.)
// Below 768 px the dock sticks to the bottom of the viewport (`t-fan-dock`,
// theme.css), so the cards are always in reach.

import type { ReactNode } from 'react';
import type { BiddingAgreements, Call, Card, GameDef, HandState, Premium, SeatIndex, TrumpCall } from '../../core/types.js';
import { handCountsBySeat, passReceiverName } from '../data/tableCounts.js';
import { AuctionBox } from './AuctionBox.js';
import { BidPicker, BlindOffer } from './BidPicker.js';
import { DeclarerPeek } from './DeclarerPeek.js';
import { HandFan } from './HandFan.js';
import { PassPicker } from './PassPicker.js';
import { TrumpPicker } from './TrumpPicker.js';

type Names = readonly [string, string, string, string];

/** "Your bid" for the one human, "P2 bids" in hot-seat. */
const actionLabel = (names: Names, seat: SeatIndex, own: string, verb: string): string =>
  names[seat] === 'You' ? own : `${names[seat]} ${verb}`;

interface PhasePickersProps {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: Names;
  /** The viewer is the bidder now. */
  readonly bidding: boolean;
  /** The viewer is to call in the auction now. */
  readonly calling: boolean;
  /** Euchre: the viewer is to order up / name / discard now. */
  readonly trumpCalling?: boolean;
  /** `blind`: the answer to a blind bid on offer (Spades' blind nil), in place of a number. */
  readonly onBid: (bid: number, blind?: 'declare' | 'look') => void;
  readonly onCall: (call: Call) => void;
  readonly onTrumpCall?: (call: TrumpCall) => void;
  /** Bridge: the partnerships' bidding systems, for the call picker's explanations. */
  readonly agreements?: BiddingAgreements;
}

/** The bid picker, the auction box or the trump picker, when it is the viewer's decision. */
export function PhasePickers({ def, hand, viewerSeat, playerNames, bidding, calling, trumpCalling = false, onBid, onCall, onTrumpCall, agreements }: PhasePickersProps) {
  return (
    <>
      {trumpCalling && onTrumpCall && (
        <TrumpPicker
          state={hand}
          seat={viewerSeat}
          onCall={onTrumpCall}
          label={actionLabel(playerNames, viewerSeat, 'Your call', 'calls')}
        />
      )}
      {calling && (
        <AuctionBox
          def={def}
          state={hand}
          seat={viewerSeat}
          onCall={onCall}
          label={actionLabel(playerNames, viewerSeat, 'Your call', 'calls')}
          {...(agreements ? { agreements } : {})}
        />
      )}
      {bidding && hand.phase.kind === 'bidding' && def.bidding?.blind && hand.blind?.open[viewerSeat] && (
        <BlindOffer
          behind={hand.blind.behind[viewerSeat]}
          onDeclare={() => onBid(def.bidding?.blind?.bid ?? 0, 'declare')}
          onLook={() => onBid(def.bidding?.blind?.bid ?? 0, 'look')}
        />
      )}
      {bidding && hand.phase.kind === 'bidding' && def.bidding && !hand.blind?.open[viewerSeat] && (
        <BidPicker
          maxBid={def.bidding.maxBid(handCountsBySeat(hand)[viewerSeat])}
          hookForbidden={hand.phase.hookForbidden}
          onPick={onBid}
          label={actionLabel(playerNames, viewerSeat, 'Your bid', 'bids')}
        />
      )}
    </>
  );
}

interface ActionDockProps {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: Names;
  /** First in the dock (remote: where an unconfirmed move stands). */
  readonly status?: ReactNode;
  /** Controls above the cards (remote: the pickers); dimmed and inert unless `live`. */
  readonly controls?: ReactNode;
  /** False while a reconnect is pending: the controls and the pass picker stay mounted but inert. */
  readonly live?: boolean;
  /** The viewer still has to choose their pass. */
  readonly passing: boolean;
  readonly onPass: (cards: readonly Card[], premium?: Premium) => void;
  /** Cards may be played now (the viewer's turn, nothing holding the table). */
  readonly canPlay: boolean;
  readonly onPlay: (card: Card) => void;
  /** The declarer is a bot: a human dummy follows the play on the declarer's cards. */
  readonly declarerIsBot?: boolean;
  /** 4.0 card-play setting: tap-then-confirm for the hand fan. */
  readonly confirm?: boolean;
  /** 4.0 decision tray: why some cards are dimmed ("Must follow ♥"); null for none. */
  readonly hint?: string | null;
}

export function ActionDock({
  def,
  hand,
  viewerSeat,
  playerNames,
  status,
  controls,
  live = true,
  passing,
  onPass,
  canPlay,
  onPlay,
  declarerIsBot = false,
  confirm = false,
  hint = null,
}: ActionDockProps) {
  const contract = hand.contract ?? null;
  const viewerIsDeclarer = contract != null && contract.declarer === viewerSeat;
  const dummySeat = hand.phase.kind === 'playing' ? (hand.exposedSeat ?? null) : null;
  const inertControls = (controls !== undefined && controls !== null) || passing;
  return (
    <div className="t-fan-dock mt-4 flex flex-col items-center gap-3">
      {status}
      {inertControls && (
        // Kept mounted while the socket is down so a half-made choice (a
        // Hearts pass selection) survives a blip; `inert` makes it
        // non-interactive for mouse and keyboard, and the dimming says why.
        <div inert={live ? undefined : true} aria-disabled={!live} className={live ? undefined : 'pointer-events-none opacity-60'}>
          {controls}
          {passing && (
            <PassPicker
              def={def}
              state={hand}
              viewerSeat={viewerSeat}
              onCommit={onPass}
              receiverName={passReceiverName(hand, playerNames, viewerSeat)}
            />
          )}
        </div>
      )}
      {/* Bridge: a human dummy watches their bot partner play; show the
          declarer's cards face-up (read-only). Only for a bot declarer: a
          human declarer's cards are theirs alone. */}
      {dummySeat !== null && dummySeat === viewerSeat && contract && !viewerIsDeclarer && declarerIsBot && (
        <DeclarerPeek def={def} state={hand} declarerSeat={contract.declarer} declarerName={playerNames[contract.declarer]} />
      )}
      {hint !== null && canPlay && (
        <p role="note" className="t-dim-reason m-0 text-center text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          {hint}
        </p>
      )}
      {(hand.phase.kind === 'playing' || hand.phase.kind === 'bidding' || hand.phase.kind === 'auction' || hand.phase.kind === 'trumpSelection') && (
        <HandFan def={def} state={hand} enabled={canPlay} onPlay={onPlay} viewerSeat={viewerSeat} confirm={confirm} />
      )}
    </div>
  );
}
