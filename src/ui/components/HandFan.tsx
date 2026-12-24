// Seat 0 (south, viewer) hand fan with legal-move gating and keyboard nav.
//
// Reads `def.legalMoves(state, viewerSeat)` for the canonical legal-move set
// and gates clicks on it, so the affordance is always consistent with what
// applyMove will accept.
//
// Keyboard: each legal card is a native focusable button, so Tab moves through
// the legal cards and Enter / Space plays the focused one. DOM focus is the
// single source of truth — the focus ring shows exactly which card will play,
// so the visual highlight can never drift out of sync with keyboard focus (the
// bug when a container-level roving highlight was tracked separately).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { jacksApart, sortHandForDisplay, tenHigh } from '../data/cardLabels.js';
import { EASE, still } from '../data/motion.js';
import { PlayingCard } from './PlayingCard.js';

interface HandFanProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly onPlay?: (card: Card) => void;
  readonly enabled: boolean;
  readonly viewerSeat?: SeatIndex;
  /** Accessible label for the fan; defaults to "Your hand". Used to label the dummy. */
  readonly ariaLabel?: string;
  /**
   * Tap-then-confirm (3.1 redesign card-play setting): the first tap raises a card,
   * a second tap on it plays it, a tap on another card raises that one.
   */
  readonly confirm?: boolean;
  /** The guided hand: the card the coach would play, marked while it may be played. */
  readonly suggest?: string | null;
}

const NO_CARDS: readonly Card[] = [];

/**
 * A hand longer than thirteen (Black Maria's seventeen) still fits one row on
 * a wide screen: theme.css divides the row by `--t-fan-n`. One card over the
 * count, for the extra gaps and the pass picker's frame.
 */
export const fanCount = (n: number): CSSProperties => ({ '--t-fan-k': n, ...(n > 13 ? { '--t-fan-n': n + 1 } : {}) }) as CSSProperties;
/** Where a hand in two rows breaks so the rows are even (a hand too long for two rows wraps as it will). */
export const rowBreakAt = (n: number): number => (n > 7 && n <= 14 ? Math.ceil(n / 2) : -1);

export function HandFan({ def, state, onPlay, enabled, viewerSeat = 0, ariaLabel, confirm = false, suggest = null }: HandFanProps) {
  // A blind bid still on offer (Spades' blind nil): the viewer has not looked,
  // so the cards stay face down here too (a remote seat is not even sent them).
  const unseen = state.blind?.open[viewerSeat] === true;
  const hand = unseen ? NO_CARDS : state.hands[viewerSeat];
  const sorted = useMemo(() => sortHandForDisplay(hand, tenHigh(def, state), jacksApart(def, state), state.trump.suit), [hand, def, state]);

  const legalIds = useMemo(() => {
    if (!enabled) return null;
    if (state.phase.kind !== 'playing') return null;
    if (state.phase.currentPlayer !== viewerSeat) return null;
    return new Set(def.legalMoves(state, viewerSeat).map((c) => c.id));
  }, [def, state, enabled, viewerSeat]);

  // The raised card (confirm mode). Dropped whenever the playable set changes:
  // a card raised on one turn never plays on the next.
  const [raised, setRaised] = useState<string | null>(null);
  useEffect(() => setRaised(null), [legalIds]);
  const tap = (card: Card): void => {
    if (!onPlay) return;
    if (confirm && raised !== card.id) {
      setRaised(card.id);
      return;
    }
    setRaised(null);
    onPlay(card);
  };

  // The hand closes the gap a played card leaves: each card that stays slides
  // from where it was to where it is now, so the eye keeps its place in the
  // hand (first, last, invert, play). Not on a first deal, and not across a
  // resize, whose old places mean nothing.
  const fan = useRef<HTMLDivElement>(null);
  const places = useRef<{ readonly w: number; readonly at: ReadonlyMap<string, readonly [number, number]> }>({ w: 0, at: new Map() });
  useLayoutEffect(() => {
    const was = places.current;
    const at = new Map<string, readonly [number, number]>();
    const move = was.w === window.innerWidth && !still();
    for (const el of fan.current?.querySelectorAll<HTMLElement>('[data-card]') ?? []) {
      const id = el.dataset.card ?? '';
      const now = [el.offsetLeft, el.offsetTop] as const;
      at.set(id, now);
      const from = was.at.get(id);
      if (move && from && (from[0] !== now[0] || from[1] !== now[1]) && typeof el.animate === 'function') {
        el.animate([{ translate: `${from[0] - now[0]}px ${from[1] - now[1]}px` }, { translate: '0 0' }], { duration: 220, easing: EASE });
      }
    }
    places.current = { w: window.innerWidth, at };
  }, [sorted]);

  const hasLegal = useMemo(
    () => (legalIds === null ? false : sorted.some((c) => legalIds.has(c.id))),
    [sorted, legalIds],
  );

  if (hand.length === 0) {
    return (
      <div
        className="text-center text-xs"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        {unseen ? 'Your cards are face down until you decide' : 'Hand played out'}
      </div>
    );
  }

  return (
    <div
      ref={fan}
      role="group"
      aria-label={ariaLabel ?? `Your hand: ${hand.length} cards`}
      className="t-fan flex flex-wrap items-end justify-center gap-1.5 rounded-md px-3 py-2"
      // Ledger draws the hand's top rule as a dimension line and letters this count on it (looks.css).
      data-n={hand.length}
      // V3 parity: hand bar gets a gold border + soft
      // glow when it's the user's turn to play, so the eye is drawn down
      // from the felt to the cards.
      style={{
        ...fanCount(hand.length),
        background: 'var(--t-hand-bar)',
        border: `1px solid ${hasLegal ? 'var(--t-gold)' : 'var(--t-border-soft)'}`,
        boxShadow: hasLegal
          ? '0 0 28px rgba(201,169,97,0.28), 0 4px 12px rgba(0,0,0,0.3)'
          : '0 4px 12px rgba(0,0,0,0.2)',
      }}
    >
      {confirm && raised !== null && (
        // On a phone it takes the line over the hand where the hint stands (play.css `.t-fan > p`), so arming a card moves nothing.
        <p className="m-0 w-full text-center text-sm" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          Tap it again to play
        </p>
      )}
      {sorted.flatMap((card, i) => {
        const legal = legalIds === null ? false : legalIds.has(card.id);
        const dimmed = legalIds !== null && !legal;
        return [
          // A suit is a group: one more gap where the suit changes, so a
          // holding reads as a block and its length at a glance.
          ...(i > 0 && sorted[i - 1]!.suit !== card.suit ? [<span key={`gap-${card.id}`} className="t-suit-gap" aria-hidden="true" />] : []),
          // Two rows are two even rows (a phone, an upright tablet): never seven cards and one left over.
          ...(rowBreakAt(sorted.length) === i ? [<span key="row" className="t-row-break" aria-hidden="true" />] : []),
          <PlayingCard
            key={card.id}
            card={card}
            size="table"
            dimmed={dimmed}
            suggested={legal && suggest === card.id}
            {...(state.faceDown?.[viewerSeat] === card.id ? { secret: true } : {})}
            {...(legal && onPlay ? { onClick: tap, ...(confirm ? { pressed: raised === card.id } : {}) } : { disabled: true })}
          />,
        ];
      })}
    </div>
  );
}
