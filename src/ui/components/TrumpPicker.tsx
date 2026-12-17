// Human trump-selection UI for Euchre. Round 1: order the turned card up or
// pass; round 2: name a suit (the turned-down one is greyed) or pass (a stuck
// dealer has no pass); after an order-up the dealer picks one of six cards to
// discard. Five Hundred's declarer discards three after taking the kitty, one
// at a time. Every control is gated on the engine's legal set
// (modules/trumpSelection.legalTrumpCalls), so the widget offers exactly what
// applyMove accepts.

import { Suspense, lazy, useMemo, useState, type CSSProperties } from 'react';
import type { Card, HandState, SeatIndex, StandardSuit, TrumpCall } from '../../core/types.js';
import { STANDARD_SUITS } from '../../core/types.js';
import { legalTrumpCalls, sameTrumpCall } from '../../modules/trumpSelection.js';
import { PlayingCard } from './PlayingCard.js';
import { IS_RED, SUIT_COLOR, SUIT_NAME, SUIT_SYM, packFace, rankLabel, sortHandForDisplay } from '../data/cardLabels.js';

// Skat's game picker: only that game asks for it.
const SkatDeclare = lazy(() => import('./SkatDeclare.js'));

interface TrumpPickerProps {
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly onCall: (call: TrumpCall) => void;
  readonly label?: string | undefined;
  /** A line about the namer's own cards (Pinochle: their meld in each suit). */
  readonly note?: string | null;
}

const PANEL_STYLE = {
  background: 'var(--t-panel)',
  borderColor: 'var(--t-border-mid)',
  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
} as const;

/** The discard's cards: sized to half the window's width a row (the tray stands on the felt, which the column narrows), two rows past seven. */
const discardSize = (n: number): CSSProperties => {
  const w = `clamp(40px, calc(50vw / ${n > 7 ? Math.ceil(n / 2) : Math.max(n, 5)}), 110px)`;
  return { '--t-card-w': w, '--t-card-h': `calc(${w} * 1.39)`, '--t-card-rank': `calc(${w} * 0.44)`, '--t-card-sym': `calc(${w} * 0.58)`, '--t-card-corner': '4px' } as CSSProperties;
};

/** The turned card's size in the tray: a small card, in rem so it follows the type scale. */
const TURNED_SIZE = { '--t-card-w': '3.3rem', '--t-card-h': '4.6rem', '--t-card-rank': '1.45rem', '--t-card-sym': '1.9rem', '--t-card-corner': '4px' } as CSSProperties;

export function TrumpPicker({ state, seat, onCall, label, note = null }: TrumpPickerProps) {
  const phase = state.phase.kind === 'trumpSelection' ? state.phase : null;
  const legal = useMemo(() => legalTrumpCalls(state, seat), [state, seat]);
  // The cards just taken from the kitty are marked among the rest: the pick-up puts them last in the hand, and
  // nothing in the state says which they were once a discard is made, so they are noted before the first one.
  const [taken, setTaken] = useState<{ readonly hand: number; readonly ids: ReadonlySet<string> } | null>(null);
  if (phase?.awaitingDiscard && phase.discards !== undefined && (state.kitty ?? []).length === 0 && taken?.hand !== state.handNumber) {
    setTaken({ hand: state.handNumber, ids: new Set((state.hands[seat] ?? []).slice(-phase.discards).map((c) => c.id)) });
  }
  // Euchre's lone hand: said first, then the call carries it.
  const [alone, setAlone] = useState(false);
  if (!phase) return null;
  const lone = phase.loners === true && !phase.awaitingDiscard && alone;
  const isLegal = (call: TrumpCall) => legal.some((c) => sameTrumpCall(c, call));
  // Skat: the declarer takes the skat or names the game (the discard between the two is the tray below).
  if (phase.names === 'game' && !phase.awaitingDiscard) {
    return (
      <Suspense fallback={null}>
        <SkatDeclare state={state} seat={seat} onCall={onCall} />
      </Suspense>
    );
  }
  const turned = state.trump.flippedCard ?? null;

  // The decision gets the space (Jeff, 2026-12-11, reversing the short buttons of
  // 2026-12-05): big buttons, and a choice that is not on offer is struck out.
  const btn = (enabled: boolean) =>
    [
      'inline-flex h-10 items-center justify-center rounded-md border px-4 text-base leading-none font-semibold transition-colors',
      enabled ? 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]' : 'cursor-not-allowed',
    ].join(' ');
  const btnStyle = (enabled: boolean, color = 'var(--t-gold-bright)') => ({
    background: 'transparent',
    color: enabled ? color : 'var(--t-text-muted)',
    borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
    fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
    ...(enabled ? {} : { textDecoration: 'line-through', opacity: 0.4 }),
  });

  // Bid Whist: the bidder says what the bid left open.
  const naming = phase.namer !== undefined && !phase.awaitingDiscard;
  const direction = state.contract?.direction;
  const heading = naming && phase.names === 'direction'
    ? 'No trump: which way?'
    : naming && direction !== undefined
      ? `Name trump (${direction === 'down' ? 'downtown' : 'uptown'})`
      : phase.awaitingDiscard
    ? phase.discards !== undefined
      ? phase.names === 'game'
        ? `Lay away ${phase.discards} more: ${phase.discards === 1 ? 'its' : 'their'} points count for you`
        : `Discard ${phase.discards} more`
      : 'Discard one'
    : naming
      ? (label ?? 'Name trump')
    : phase.round === 1
      ? (label ?? 'Order it up?')
      : (label ?? 'Name trump');

  // Rook's colours are named in words: a lone initial is not a suit glyph.
  const rook = packFace() === 'rook';
  const cardText = (c: Card) => `${rankLabel(c)}${SUIT_SYM[c.suit]}`;
  const cardColor = (c: Card) => (IS_RED[c.suit] ? 'var(--t-red)' : SUIT_COLOR[c.suit]);

  return (
    <div
      role="group"
      aria-label="Trump picker"
      className="flex flex-col items-center gap-2 rounded-xl border px-3 py-3"
      style={PANEL_STYLE}
    >
      <div
        className="text-xs font-semibold"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
      >
        {heading}
      </div>
      {note && naming && (
        <div className="text-sm font-semibold" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
          {note}
        </div>
      )}
      {turned && !phase.awaitingDiscard && (
        // The turned card is the whole question, so it is shown as a card and
        // not as two characters of text (turned down, it is dimmed).
        <div className="flex items-center gap-3 text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          <span aria-hidden="true" style={TURNED_SIZE}>
            <PlayingCard card={turned} size="table" dimmed={phase.round !== 1} />
          </span>
          <span>
            {phase.round === 1 ? 'Turned up: ' : 'Turned down: '}
            <span style={{ color: cardColor(turned) }}>{cardText(turned)}</span>
          </span>
        </div>
      )}

      {phase.awaitingDiscard ? (
        // The cards themselves, big: a discard is chosen as a card is played, by taking hold of it.
        <div className="flex flex-wrap items-end justify-center gap-1.5" style={discardSize((state.hands[seat] ?? []).length)}>
          {sortHandForDisplay(state.hands[seat] ?? [], phase.names === 'game', phase.names === 'game').flatMap((card, i, all) => {
            const call: TrumpCall = { kind: 'discard', card };
            const enabled = isLegal(call);
            return [
              ...(all.length > 7 && i === Math.ceil(all.length / 2) ? [<span key="row" aria-hidden="true" style={{ flexBasis: '100%', height: 0 }} />] : []),
              <span key={card.id} className="relative">
                <PlayingCard card={card} size="table" verb="Discard" {...(enabled ? { onClick: () => onCall(call) } : { disabled: true, dimmed: true })} />
                {taken?.hand === state.handNumber && taken.ids.has(card.id) && <span className="t-taken">new</span>}
              </span>,
            ];
          })}
        </div>
      ) : naming && phase.names === 'direction' ? (
        <div className="flex items-center justify-center gap-2">
          {(['up', 'down'] as const).map((way) => {
            const call: TrumpCall = { kind: 'direction', direction: way };
            const enabled = isLegal(call);
            return (
              <button
                key={way}
                type="button"
                disabled={!enabled}
                onClick={() => onCall(call)}
                aria-label={way === 'up' ? 'Uptown: high cards win' : 'Downtown: low cards win'}
                className={btn(enabled)}
                style={btnStyle(enabled)}
              >
                {way === 'up' ? 'Uptown ↑' : 'Downtown ↓'}
              </button>
            );
          })}
        </div>
      ) : phase.round === 1 && !naming ? (
        <div className="flex items-center justify-center gap-2">
          {turned && (
            <button
              type="button"
              disabled={!isLegal({ kind: 'orderUp' })}
              onClick={() => onCall(lone ? { kind: 'orderUp', alone: true } : { kind: 'orderUp' })}
              aria-label={`Order up ${SUIT_NAME[turned.suit]}`}
              className={btn(isLegal({ kind: 'orderUp' }))}
              style={btnStyle(isLegal({ kind: 'orderUp' }), cardColor(turned))}
            >
              Order up {SUIT_SYM[turned.suit]}
            </button>
          )}
          <button
            type="button"
            disabled={!isLegal({ kind: 'pass' })}
            onClick={() => onCall({ kind: 'pass' })}
            aria-label="Pass"
            className={btn(isLegal({ kind: 'pass' }))}
            style={btnStyle(isLegal({ kind: 'pass' }))}
          >
            Pass
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          {/* Rook's colours are words: four of them in a row ran off both sides of a phone, so there they are two rows of two. */}
          <div className={rook ? 'grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-center' : 'flex items-center justify-center gap-2'}>
            {STANDARD_SUITS.map((suit: StandardSuit) => {
              const call: TrumpCall = { kind: 'name', suit };
              const enabled = isLegal(call);
              return (
                <button
                  key={suit}
                  type="button"
                  disabled={!enabled}
                  onClick={() => onCall(lone ? { ...call, alone: true } : call)}
                  aria-label={`Name ${SUIT_NAME[suit]}${enabled ? '' : ' (not available)'}`}
                  className={btn(enabled)}
                  style={{ ...btnStyle(enabled, IS_RED[suit] ? 'var(--t-red)' : SUIT_COLOR[suit]), ...(rook ? { fontSize: '1.4rem', minWidth: '6.5rem' } : { fontSize: '2.2rem', minWidth: '4rem' }), height: '4rem' }}
                >
                  {rook ? SUIT_NAME[suit] : SUIT_SYM[suit]}
                </button>
              );
            })}
          </div>
          {!naming && <button
            type="button"
            disabled={!isLegal({ kind: 'pass' })}
            onClick={() => onCall({ kind: 'pass' })}
            aria-label={isLegal({ kind: 'pass' }) ? 'Pass' : 'Pass (the dealer must name trump)'}
            className={btn(isLegal({ kind: 'pass' }))}
            style={btnStyle(isLegal({ kind: 'pass' }))}
          >
            {isLegal({ kind: 'pass' }) ? 'Pass' : 'Dealer must name'}
          </button>}
        </div>
      )}
      {phase.loners && !phase.awaitingDiscard && (
        <button
          type="button"
          aria-pressed={alone}
          onClick={() => setAlone(!alone)}
          className={btn(true)}
          style={{ ...btnStyle(true), ...(alone ? { background: 'var(--t-border-soft)' } : { color: 'var(--t-text-2)', borderColor: 'var(--t-border-mid)' }) }}
        >
          {alone ? 'Going alone: partner sits out' : 'Go alone?'}
        </button>
      )}
    </div>
  );
}
