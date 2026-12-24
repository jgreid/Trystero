// Passing-phase picker. Hearts: seat 0 toggles cards in/out of a 3-card
// selection; the "commit" button submits a passSelect move. Bots commit
// independently via useMatch; gating to 4-of-4 is enforced by the engine.
//
// Ninety-Nine's bid-by-discard uses the same picker: the chosen cards are the
// bid, so it shows the bid they make as you pick (♦ 0, ♠ 1, ♥ 2, ♣ 3 each),
// and — where the game allows premiums — offers "bid", "declare" and "reveal"
// as the commit.

import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type {
  Card,
  GameDef,
  HandState,
  PassDirection,
  Premium,
  SeatIndex,
} from '../../core/types.js';
import { SUIT_SYM, rankLabel } from '../data/cardLabels.js';
import { sortHandForDisplay, tenHigh } from '../data/cardLabels.js';
import { passReceiver } from '../data/seatPosition.js';
import { fanCount, rowBreakAt } from './HandFan.js';
import { PlayingCard } from './PlayingCard.js';
import { WIDE_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';

interface PassPickerProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly onCommit: (cards: readonly Card[], premium?: Premium) => void;
  readonly receiverName: string;
  readonly viewerSeat?: SeatIndex;
}

export function PassPicker({ def, state, onCommit, receiverName, viewerSeat = 0 }: PassPickerProps) {
  const hand = state.hands[viewerSeat];
  const sorted = useMemo(() => sortHandForDisplay(hand, tenHigh(def)), [hand, def]);
  const passSize = def.passing?.passSize ?? 3;
  const direction: PassDirection =
    state.phase.kind === 'passing' ? state.phase.pass.direction : 'none';

  // A pass that answers one (Pinochle: the bidder, after their partner's four): what came.
  const received = useMemo(
    () => (state.passLog ?? []).flatMap((sent) => (sent && sent.to === viewerSeat ? sent.cards : [])),
    [state.passLog, viewerSeat],
  );

  const [selected, setSelected] = useState<readonly string[]>([]);
  // Where the window has the room (a desktop, an upright tablet), the cards chosen are laid out above the hand,
  // larger, on the side they travel to, as a trick is laid on the felt: the band over the picker stood empty.
  const laid = useMediaQuery(LAID_QUERY);
  // On a wide table they stand on the felt itself, where the trick will be (seats, cards on the table, you, your
  // hand: the order of play), and the tray is the hand alone. The felt's slot is the table's, found once mounted;
  // without one (a tablet closes that row, a test renders the picker alone) the row stays in the tray.
  const wide = useMediaQuery(WIDE_QUERY);
  const [felt, setFelt] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setFelt(laid && wide ? document.querySelector('.t-felt-trick') : null);
  }, [laid, wide]);
  // In the tray a long hand (Black Maria's seventeen) takes two rows of big cards on a wide screen, not one of
  // small; with the pass on the felt it is one row, as it is in play.
  const twoRows = wide && felt === null && sorted.length > 13;
  const breakAt = twoRows ? Math.ceil(sorted.length / 2) : rowBreakAt(sorted.length);

  // Drop any in-progress selection when the hand or viewer changes underneath
  // us (a new deal, or a pass-and-play seat handoff). Otherwise stale card ids
  // can survive: the commit guard checks the raw `selected.length` while the
  // resolved card array filters out ids no longer in hand, so the button stays
  // enabled but commits fewer than `passSize` cards — a silent no-op.
  useEffect(() => {
    setSelected([]);
  }, [viewerSeat, state.handNumber]);

  const seat0Committed =
    state.phase.kind === 'passing' && state.phase.pass.selections[viewerSeat] !== null;

  const toggle = (card: Card) => {
    setSelected((prev) => {
      if (prev.includes(card.id)) return prev.filter((id) => id !== card.id);
      if (prev.length >= passSize) return prev;
      return [...prev, card.id];
    });
  };

  const chosen = selected
    .map((id) => sorted.find((c) => c.id === id))
    .filter((c): c is Card => c !== undefined);
  const commit = (premium?: Premium) => {
    if (selected.length !== passSize) return;
    if (premium) onCommit(chosen, premium);
    else onCommit(chosen);
    setSelected([]);
  };
  const discarding = direction === 'discard' && def.passing?.bidOf !== undefined;
  // Under the Rose: the card stays in the hand, face down to the others.
  const hiding = direction === 'hide';
  const bid = discarding ? def.passing!.bidOf!(chosen) : null;
  const trump = state.trump.suit;

  const top = (
    <>
      {laid && (
        <div className="t-pass-laid" data-d={direction} aria-hidden="true">
          {Array.from({ length: passSize }, (_, i) => {
            const card = chosen[i];
            return (
              <div key={i} className="t-pass-slot" data-filled={card !== undefined || undefined}>
                {card !== undefined && <PlayingCard card={card} size="table" />}
              </div>
            );
          })}
        </div>
      )}
      <div
        className="t-pass-h text-xs font-semibold"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.08em',
        }}
      >
        {hiding
          ? `Turn one card face down · ${trump ? `${SUIT_SYM[trump]} trump` : 'no trump'}`
          : discarding
          ? `Bid: lay ${passSize} aside · ${trump ? `${SUIT_SYM[trump]} trump` : 'no trump'}`
          : <>{/* Ledger's north arrow: the needle points at the seat the cards go to (looks.css). */}<span className="t-north hidden" data-d={direction} aria-hidden="true" />Pass {passSize} {direction === 'none' ? '(hold this hand)' : `→ ${directionLabel(direction)} (${receiverName})`}</>}
      </div>
    </>
  );
  const go = (
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <span className="max-sm:w-full max-sm:text-center text-sm" style={{ color: 'var(--t-text-2)' }}>
          {/* Laid out, the cards and the empty places are the count. */}
          {!laid && <>{selected.length} of {passSize} chosen</>}{chosen.length > 0 && !laid && <strong style={{ color: 'var(--t-text)' }}>: {chosen.map((c) => `${rankLabel(c)}${SUIT_SYM[c.suit]}`).join(' ')}</strong>}
          {bid !== null && selected.length > 0 && (
            <span style={{ color: 'var(--t-gold-bright)' }}>
              {laid ? 'bid ' : ' · bid '}{bid}
              {selected.length < passSize ? '…' : ` trick${bid === 1 ? '' : 's'}`}
            </span>
          )}
        </span>
        {discarding && def.passing?.premiums && (
          <>
            <PremiumButton label="Declare" title="Show your bid-cards: +30 if you make it, else each opponent scores 30" disabled={selected.length !== passSize || seat0Committed} onClick={() => commit('declare')} />
            <PremiumButton label="Reveal" title="Show your bid-cards and play with your hand face up: +60 if you make it, else each opponent scores 60" disabled={selected.length !== passSize || seat0Committed} onClick={() => commit('reveal')} />
          </>
        )}
        <button
          type="button"
          onClick={() => commit()}
          disabled={selected.length !== passSize || seat0Committed}
          className="min-h-11 rounded-md border px-3 py-1 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-30"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          {seat0Committed ? 'Waiting…' : hiding ? 'Turn it down' : discarding ? 'Bid' : 'Commit'}
        </button>
      </div>
  );
  return (
    <div
      role="group"
      aria-label={hiding ? 'Turn one card face down' : discarding ? `Bid with ${passSize} cards` : `Pass ${passSize} cards`}
      data-laid={(laid && felt === null) || undefined}
      data-staged={felt !== null || undefined}
      className="t-pass flex flex-col items-center gap-3 rounded-xl border px-1 py-3 sm:px-4"
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {felt === null && top}
      {received.length > 0 && (
        <div className="text-xs" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          {receiverName} sent you{' '}
          <span style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
            {received.map((c) => `${rankLabel(c)}${SUIT_SYM[c.suit]}`).join(' ')}
          </span>
          : pass any {passSize} back.
        </div>
      )}
      {discarding && (
        <div className="text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
          each card bids by suit: ♦ 0 · ♠ 1 · ♥ 2 · ♣ 3
        </div>
      )}
      {/* Sized as the hand is (`t-fan`), one card over the row's count for this frame's own padding. The top padding is the room a chosen card rises into. */}
      <div
        className="t-fan flex flex-wrap items-end justify-center gap-1.5"
        style={{ ...fanCount(sorted.length), '--t-fan-n': twoRows ? breakAt + 1 : Math.max(14, sorted.length + 1), paddingTop: 'calc(var(--t-card-w, 60px) * 0.34)', rowGap: twoRows ? 'calc(var(--t-card-w, 60px) * 0.2)' : undefined } as CSSProperties}
      >
        {sorted.flatMap((card, i) => {
          const isSelected = selected.includes(card.id);
          return [
            // Two rows are two even rows, as in the hand (HandFan).
            ...(breakAt === i ? [<span key="row" className="t-row-break" aria-hidden="true" {...(twoRows ? { style: { display: 'block', flexBasis: '100%', height: 0 } } : {})} />] : []),
            seat0Committed ? (
              <PlayingCard key={card.id} card={card} size="table" dimmed />
            ) : (
              <PlayingCard
                key={card.id}
                card={card}
                size="table"
                picked={isSelected}
                // The choice made, the rest stand back: which three go is plain at a glance.
                dimmed={!laid && !isSelected && selected.length === passSize}
                verb={hiding ? 'Turn down' : discarding ? 'Bid with' : 'Pass'}
                onClick={toggle}
              />
            ),
          ];
        })}
      </div>
      {felt === null && go}
      {felt !== null && createPortal(<div role="group" aria-label={hiding ? 'The card you turn down' : discarding ? 'Cards you bid with' : 'Cards to pass'} data-laid className="t-pass t-pass-stage">{top}{go}</div>, felt)}
    </div>
  );
}

function PremiumButton({ label, title, disabled, onClick }: { readonly label: string; readonly title: string; readonly disabled: boolean; readonly onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="min-h-11 rounded-md border px-3 py-1 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-30"
      style={{
        background: 'transparent',
        color: 'var(--t-text-muted)',
        borderColor: 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.08em',
      }}
    >
      {label}
    </button>
  );
}

function directionLabel(d: PassDirection): string {
  switch (d) {
    case 'left':
      return 'left';
    case 'right':
      return 'right';
    case 'across':
      return 'across';
    case 'none':
      return 'hold';
    case 'discard':
      return 'bid';
    case 'hide':
      return 'face down';
  }
}

/** Room for the chosen cards above the hand: a wide table of 600 px and up (on the felt), an upright tablet (in the tray); not a phone. */
const LAID_QUERY = '(min-width: 1024px) and (min-height: 600px), (min-width: 768px) and (min-height: 760px)';

export { passReceiver };
