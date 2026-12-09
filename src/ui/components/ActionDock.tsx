// What the viewer acts with, the same in both apps (E10): the bid / call
// pickers, and the dock under the felt — the Hearts pass picker, for a human
// Bridge dummy the bot declarer's cards, the hand fan. (The dummy itself is
// drawn in its own seat on the felt: Table.)
// Below 768 px the dock sticks to the bottom of the viewport (`t-fan-dock`,
// theme.css), so the cards are always in reach.

import { useEffect, useState, type ReactNode } from 'react';
import type { BiddingAgreements, Call, Card, GameDef, HandState, Premium, SeatIndex, Suit, TrumpCall } from '../../core/types.js';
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
          note={def.auction?.handNote?.(hand.hands[viewerSeat]) ?? null}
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
  /** The take-back slip (TakeBackButton, RemoteTakeBack): it hangs on the dock's top edge. */
  readonly slip?: ReactNode;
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
  /** `named`: the suit a lead names (Five Hundred's joker at no-trumps). */
  readonly onPlay: (card: Card, named?: Suit) => void;
  /** The declarer is a bot: a human dummy follows the play on the declarer's cards. */
  readonly declarerIsBot?: boolean;
  /** 3.1 redesign card-play setting: tap-then-confirm for the hand fan. */
  readonly confirm?: boolean;
  /** 3.1 redesign decision tray: why some cards are dimmed ("Must follow ♥"); null for none. */
  readonly hint?: string | null;
}

export function ActionDock({
  def,
  hand,
  viewerSeat,
  playerNames,
  slip,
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
  // A lead that names the suit to follow (Five Hundred's joker at no-trumps):
  // hold the card and ask which suit, unless there is only one to name.
  const [naming, setNaming] = useState<{ readonly card: Card; readonly suits: readonly Suit[] } | null>(null);
  useEffect(() => setNaming(null), [hand.completedTricks.length, hand.handNumber, canPlay]);
  const play = (card: Card): void => {
    const leading = hand.phase.kind === 'playing' && hand.phase.trick.plays.length === 0;
    const suits = leading ? (def.namedLead?.(hand, viewerSeat, card) ?? null) : null;
    if (suits !== null && suits.length > 1) setNaming({ card, suits });
    else onPlay(card);
  };
  return (
    <div className="t-fan-dock mt-4 flex flex-col items-center gap-3">
      {slip}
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
      {naming !== null && canPlay && (
        <NamedLeadPicker
          suits={naming.suits}
          onPick={(suit) => {
            const { card } = naming;
            setNaming(null);
            onPlay(card, suit);
          }}
          onCancel={() => setNaming(null)}
        />
      )}
      {hint !== null && canPlay && (
        <p role="note" className="t-dim-reason m-0 text-center text-base font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          {hint}
        </p>
      )}
      {(hand.phase.kind === 'playing' || hand.phase.kind === 'bidding' || hand.phase.kind === 'auction' || hand.phase.kind === 'trumpSelection') && (
        <HandFan def={def} state={hand} enabled={canPlay && naming === null} onPlay={play} viewerSeat={viewerSeat} confirm={confirm} />
      )}
    </div>
  );
}

const SUIT_GLYPH: Partial<Record<Suit, string>> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
const SUIT_WORD: Partial<Record<Suit, string>> = { spades: 'spades', hearts: 'hearts', diamonds: 'diamonds', clubs: 'clubs' };
const SUIT_ORDER: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

/** Leading the joker at no-trumps: which suit must the others follow? */
function NamedLeadPicker({
  suits,
  onPick,
  onCancel,
}: {
  readonly suits: readonly Suit[];
  readonly onPick: (suit: Suit) => void;
  readonly onCancel: () => void;
}) {
  const button =
    'inline-flex h-7 cursor-pointer items-center justify-center rounded-md border px-3 text-base leading-none font-semibold transition-colors hover:bg-(--t-gold) hover:text-[#0a0e1a] pointer-coarse:h-9';
  return (
    <div
      role="group"
      aria-label="Name a suit for the joker"
      className="flex flex-col items-center gap-2 rounded-xl border px-4 py-3"
      style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }}
    >
      <div className="text-xs font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}>
        Leading the joker: which suit must they follow?
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {SUIT_ORDER.filter((s) => suits.includes(s)).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            aria-label={`Name ${SUIT_WORD[s]}`}
            className={button}
            style={{
              background: 'transparent',
              color: s === 'hearts' || s === 'diamonds' ? '#e06666' : 'var(--t-text)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'JetBrains Mono, monospace',
              minWidth: 44,
            }}
          >
            {SUIT_GLYPH[s]}
          </button>
        ))}
        <button
          type="button"
          onClick={onCancel}
          className={button}
          style={{ background: 'transparent', color: 'var(--t-text-muted)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif', fontSize: '0.875rem' }}
        >
          Back
        </button>
      </div>
    </div>
  );
}
