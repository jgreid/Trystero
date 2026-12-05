// What the viewer acts with, the same in both apps (E10): the bid / call
// pickers, and the dock under the felt — the Hearts pass picker, Bridge's
// dummy (and, for a human dummy, the bot declarer's cards), the hand fan.
// Below 768 px the dock sticks to the bottom of the viewport (`t-fan-dock`,
// theme.css), so the cards are always in reach.

import type { ReactNode } from 'react';
import type { BiddingAgreements, Call, Card, GameDef, HandState, SeatIndex, TrumpCall } from '../../core/types.js';
import { handCountsBySeat, passReceiverName } from '../data/tableCounts.js';
import { AuctionBox } from './AuctionBox.js';
import { BidPicker } from './BidPicker.js';
import { DeclarerPeek } from './DeclarerPeek.js';
import { DummyHand } from './DummyHand.js';
import { HandFan } from './HandFan.js';
import { PassPicker } from './PassPicker.js';
import { TrumpPicker } from './TrumpPicker.js';

type Names = readonly [string, string, string, string];

/** "your bid" for the one human, "P2 bids" in hot-seat. */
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
  readonly onBid: (bid: number) => void;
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
          label={actionLabel(playerNames, viewerSeat, 'your call', 'calls')}
        />
      )}
      {calling && (
        <AuctionBox
          def={def}
          state={hand}
          seat={viewerSeat}
          onCall={onCall}
          label={actionLabel(playerNames, viewerSeat, 'your call', 'calls')}
          {...(agreements ? { agreements } : {})}
        />
      )}
      {bidding && hand.phase.kind === 'bidding' && def.bidding && (
        <BidPicker
          maxBid={def.bidding.maxBid(handCountsBySeat(hand)[viewerSeat])}
          hookForbidden={hand.phase.hookForbidden}
          onPick={onBid}
          label={actionLabel(playerNames, viewerSeat, 'your bid', 'bids')}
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
  readonly onPass: (cards: readonly Card[]) => void;
  /** Cards may be played now (the viewer's turn, nothing holding the table). */
  readonly canPlay: boolean;
  /** The dummy's cards may be played now — by the declarer, when it is the dummy's turn. */
  readonly canPlayDummy: boolean;
  readonly onPlay: (card: Card) => void;
  /** The declarer is a bot: a human dummy follows the play on the declarer's cards. */
  readonly declarerIsBot?: boolean;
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
  canPlayDummy,
  onPlay,
  declarerIsBot = false,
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
      {/* Bridge: the exposed dummy, face-up to all once the opening lead is
          made; interactive only for the declarer (HandFan further restricts
          to the dummy's turn). When the VIEWER is the dummy this would repeat
          their own hand (the fan below), so it is left out. */}
      {dummySeat !== null && dummySeat !== viewerSeat && (
        <DummyHand
          def={def}
          state={hand}
          dummySeat={dummySeat}
          dummyName={playerNames[dummySeat]}
          enabled={viewerIsDeclarer && canPlayDummy}
          viewerIsDeclarer={viewerIsDeclarer}
          {...(contract ? { declarerName: playerNames[contract.declarer] } : {})}
          {...(viewerIsDeclarer ? { onPlay } : {})}
        />
      )}
      {/* Bridge: a human dummy watches their bot partner play; show the
          declarer's cards face-up (read-only). Only for a bot declarer: a
          human declarer's cards are theirs alone. */}
      {dummySeat !== null && dummySeat === viewerSeat && contract && !viewerIsDeclarer && declarerIsBot && (
        <DeclarerPeek def={def} state={hand} declarerSeat={contract.declarer} declarerName={playerNames[contract.declarer]} />
      )}
      {(hand.phase.kind === 'playing' || hand.phase.kind === 'bidding' || hand.phase.kind === 'auction' || hand.phase.kind === 'trumpSelection') && (
        <HandFan def={def} state={hand} enabled={canPlay} onPlay={onPlay} viewerSeat={viewerSeat} />
      )}
    </div>
  );
}
