// What the viewer acts with, the same in both apps (E10): the bid / call
// pickers, and the dock under the felt — the Hearts pass picker and the hand
// fan. (The dummy is drawn in its own seat on the felt, and so are a bot
// declarer's cards for a human dummy: Table.)
// Below 768 px the dock sticks to the bottom of the viewport (`t-fan-dock`,
// theme.css), so the cards are always in reach.

import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import type { BiddingAgreements, Call, Card, Claim, GameDef, HandState, Premium, SeatIndex, Suit, TrumpCall } from '../../core/types.js';
import { handCountsBySeat, passReceiverName } from '../data/tableCounts.js';
import { AuctionBox } from './AuctionBox.js';
import { BidPicker, BlindOffer } from './BidPicker.js';
import { HandFan } from './HandFan.js';

// Off the first-paint path: only games that name a trump or discard to a kitty show it.
// The pass, like the trump choice, is a few games' one moment: its picker loads when a hand first asks for it.
const PassPicker = lazy(() => import('./PassPicker.js').then((m) => ({ default: m.PassPicker })));
const TrumpPicker = lazy(() => import('./TrumpPicker.js').then((m) => ({ default: m.TrumpPicker })));

// Off the first-paint path: only a co-operative game has a briefing or a postcard.
const Briefing = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.Briefing })));
const PostcardInPlay = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.PostcardInPlay })));
// Off the first-paint path too: only a game whose sealed bids may be called shows it.
const CallPicker = lazy(() => import('./CallPicker.js').then((m) => ({ default: m.CallPicker })));
const SeatOrders = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.SeatOrders })));

type Names = readonly [string, string, string, string];

/** "P2 bids" on a shared screen; nothing for the one human, whose goal bar already says "Your bid" (each thing once). */
const actionLabel = (names: Names, seat: SeatIndex, verb: string): string | undefined =>
  names[seat] === 'You' ? undefined : `${names[seat]} ${verb}`;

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
  /** A co-operative game's briefing: shown to everyone while it lasts; `live` when the choice is the viewer's to make now. */
  readonly briefing?: { readonly live: boolean; readonly onClaim: (claim: Claim) => void; readonly onSignal: (card: Card | null) => void };
  /** Tap, then confirm (the card-play setting): an auction call is raised by the first tap and made by the second. */
  readonly confirm?: boolean;
  /** Sealed bids (Under the Rose): the viewer is about to lead and may call one first. */
  readonly challenge?: { readonly onChallenge: (target: SeatIndex, bid: number) => void };
}

/** The bid picker, the auction box or the trump picker, when it is the viewer's decision. */
export function PhasePickers({ def, hand, viewerSeat, playerNames, bidding, calling, trumpCalling = false, onBid, onCall, onTrumpCall, agreements, briefing, confirm = false, challenge }: PhasePickersProps) {
  // The bids made so far, summed: shown with the picker unless some bid is secret (Ninety-Nine).
  const made = hand.bids.filter((b): b is number => b !== null);
  const spoken = made.length > 0 && !hand.hiddenBids?.some(Boolean) ? { sum: made.reduce((a, b) => a + b, 0), of: handCountsBySeat(hand)[viewerSeat] } : null;
  return (
    <>
      {challenge && (
        <Suspense fallback={null}>
          {/* Keyed by the trick: a picker left open does not stay open at the next lead. */}
          <CallPicker key={hand.completedTricks.length} def={def} hand={hand} viewerSeat={viewerSeat} playerNames={playerNames} onChallenge={challenge.onChallenge} />
        </Suspense>
      )}
      {briefing && hand.phase.kind === 'briefing' && (
        <Suspense fallback={null}>
          <Briefing def={def} hand={hand} viewerSeat={viewerSeat} playerNames={playerNames} live={briefing.live} onClaim={briefing.onClaim} onSignal={briefing.onSignal} />
        </Suspense>
      )}
      {trumpCalling && onTrumpCall && (
        <Suspense fallback={null}>
          <TrumpPicker
            state={hand}
            seat={viewerSeat}
            onCall={onTrumpCall}
            label={actionLabel(playerNames, viewerSeat, 'calls')}
            note={def.auction?.handNote?.(hand.hands[viewerSeat]) ?? null}
          />
        </Suspense>
      )}
      {calling && (
        <AuctionBox
          def={def}
          state={hand}
          seat={viewerSeat}
          onCall={onCall}
          label={actionLabel(playerNames, viewerSeat, 'calls')}
          {...(agreements ? { agreements } : {})}
          confirm={confirm}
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
          label={actionLabel(playerNames, viewerSeat, 'bids')}
          {...(spoken ? { spoken } : {})}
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
  /** 3.1 redesign card-play setting: tap-then-confirm for the hand fan. */
  readonly confirm?: boolean;
  /** 3.1 redesign decision tray: why some cards are dimmed ("Must follow ♥"); null for none. */
  readonly hint?: string | null;
  /** The viewer's decision tray is on the felt (a wide table), so a tray that draws the hand stands in for the fan here too. */
  readonly handInTray?: boolean;
  /** The guided hand's coach (4.0): it speaks just above the cards, in the hint's place. */
  readonly coach?: ReactNode;
  /** The card the coach would play: marked in the hand. */
  readonly suggest?: string | null;
  /** A co-operative game: send the postcard the viewer still holds, on their own turn in play. */
  readonly onSignal?: (card: Card) => void;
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
  confirm = false,
  hint = null,
  handInTray = false,
  coach,
  suggest = null,
  onSignal,
}: ActionDockProps) {
  const inertControls = (controls !== undefined && controls !== null) || passing;
  // A discard to the kitty is chosen from the hand itself, drawn in the tray: the fan under it would be the same cards twice.
  const discarding = hand.phase.kind === 'trumpSelection' && hand.phase.awaitingDiscard === true;
  // Only where the tray is on screen: in this dock, or on the felt of a wide table (`handInTray`).
  const canDiscardHere = inertControls || handInTray;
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
        <div inert={live ? undefined : true} aria-disabled={!live} data-pass={passing || discarding || undefined} className={`t-dock-tray${live ? '' : ' pointer-events-none opacity-60'}`}>
          {controls}
          {passing && (
            <Suspense fallback={null}>
              <PassPicker
                def={def}
                state={hand}
                viewerSeat={viewerSeat}
                onCommit={onPass}
                receiverName={passReceiverName(hand, playerNames, viewerSeat)}
              />
            </Suspense>
          )}
        </div>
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
      {onSignal && hand.coop && (
        <Suspense fallback={null}>
          <PostcardInPlay def={def} hand={hand} viewerSeat={viewerSeat} live={canPlay && live} onSignal={onSignal} />
        </Suspense>
      )}
      {/* A co-operative hand on an upright phone: the viewer's own orders ride on the hand, where the felt above can
          never push them out of sight (play.css draws this copy there and the felt's own everywhere else). */}
      {hand.coop && hand.phase.kind === 'playing' && (
        <Suspense fallback={null}>
          <div className="t-dock-orders">
            <SeatOrders hand={hand} seat={viewerSeat} tricks={0} own />
          </div>
        </Suspense>
      )}
      {coach}
      {hint !== null && canPlay && coach === undefined && (
        <p role="note" className="m-0 text-center text-base font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          {hint}
        </p>
      )}
      {(hand.phase.kind === 'playing' || hand.phase.kind === 'bidding' || hand.phase.kind === 'auction' || hand.phase.kind === 'trumpSelection' || hand.phase.kind === 'briefing') && !(discarding && canDiscardHere) && (
        <HandFan def={def} state={hand} enabled={canPlay && naming === null} onPlay={play} viewerSeat={viewerSeat} confirm={confirm} suggest={suggest} />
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
              fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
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
