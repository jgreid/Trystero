// Human trump-selection UI for Euchre. Round 1: order the turned card up or
// pass; round 2: name a suit (the turned-down one is greyed) or pass (a stuck
// dealer has no pass); after an order-up the dealer picks one of six cards to
// discard. Five Hundred's declarer discards three after taking the kitty, one
// at a time. Every control is gated on the engine's legal set
// (modules/trumpSelection.legalTrumpCalls), so the widget offers exactly what
// applyMove accepts.

import { useMemo } from 'react';
import type { Card, HandState, SeatIndex, StandardSuit, TrumpCall } from '../../core/types.js';
import { STANDARD_SUITS } from '../../core/types.js';
import { legalTrumpCalls, sameTrumpCall } from '../../modules/trumpSelection.js';
import { IS_RED, SUIT_COLOR, SUIT_NAME, SUIT_SYM, rankLabel, sortHandForDisplay } from '../data/cardLabels.js';

interface TrumpPickerProps {
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly onCall: (call: TrumpCall) => void;
  readonly label?: string;
}

const PANEL_STYLE = {
  background: 'var(--t-panel)',
  borderColor: 'var(--t-border-mid)',
  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
} as const;

export function TrumpPicker({ state, seat, onCall, label }: TrumpPickerProps) {
  const phase = state.phase.kind === 'trumpSelection' ? state.phase : null;
  const legal = useMemo(() => legalTrumpCalls(state, seat), [state, seat]);
  if (!phase) return null;
  const isLegal = (call: TrumpCall) => legal.some((c) => sameTrumpCall(c, call));
  const turned = state.trump.flippedCard ?? null;

  // About 40% shorter than they were (Jeff, 2026-12-05); on a touch screen they
  // keep 28 px, the smallest height that stays easy to tap.
  const btn = (enabled: boolean) =>
    [
      'inline-flex h-5 items-center justify-center rounded-md border px-3 text-sm leading-none font-semibold transition-colors pointer-coarse:h-7',
      enabled ? 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]' : 'cursor-not-allowed opacity-25',
    ].join(' ');
  const btnStyle = (enabled: boolean, color = 'var(--t-gold-bright)') => ({
    background: 'transparent',
    color: enabled ? color : 'var(--t-text-fade)',
    borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
    fontFamily: 'JetBrains Mono, monospace',
  });

  const heading = phase.awaitingDiscard
    ? phase.discards !== undefined
      ? `discard ${phase.discards} more`
      : 'discard one'
    : phase.round === 1
      ? (label ?? 'order it up?')
      : (label ?? 'name trump');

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
        className="text-xs font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.2em' }}
      >
        {heading}
      </div>
      {turned && !phase.awaitingDiscard && (
        <div className="text-[11px]" style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}>
          {phase.round === 1 ? 'turned up: ' : 'turned down: '}
          <span style={{ color: cardColor(turned) }}>{cardText(turned)}</span>
        </div>
      )}

      {phase.awaitingDiscard ? (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {sortHandForDisplay(state.hands[seat] ?? []).map((card) => {
            const call: TrumpCall = { kind: 'discard', card };
            const enabled = isLegal(call);
            return (
              <button
                key={card.id}
                type="button"
                disabled={!enabled}
                onClick={() => onCall(call)}
                aria-label={`Discard ${rankLabel(card)} of ${SUIT_NAME[card.suit]}`}
                className={btn(enabled)}
                style={{ ...btnStyle(enabled, cardColor(card)), fontSize: '1.05rem', minWidth: 46 }}
              >
                {cardText(card)}
              </button>
            );
          })}
        </div>
      ) : phase.round === 1 ? (
        <div className="flex items-center justify-center gap-2">
          {turned && (
            <button
              type="button"
              disabled={!isLegal({ kind: 'orderUp' })}
              onClick={() => onCall({ kind: 'orderUp' })}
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
          <div className="flex items-center justify-center gap-1">
            {STANDARD_SUITS.map((suit: StandardSuit) => {
              const call: TrumpCall = { kind: 'name', suit };
              const enabled = isLegal(call);
              return (
                <button
                  key={suit}
                  type="button"
                  disabled={!enabled}
                  onClick={() => onCall(call)}
                  aria-label={`Name ${SUIT_NAME[suit]}${enabled ? '' : ' (not available)'}`}
                  className={btn(enabled)}
                  style={{ ...btnStyle(enabled, IS_RED[suit] ? 'var(--t-red)' : SUIT_COLOR[suit]), fontSize: '1.2rem', minWidth: 46 }}
                >
                  {SUIT_SYM[suit]}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={!isLegal({ kind: 'pass' })}
            onClick={() => onCall({ kind: 'pass' })}
            aria-label={isLegal({ kind: 'pass' }) ? 'Pass' : 'Pass (the dealer must name trump)'}
            className={btn(isLegal({ kind: 'pass' }))}
            style={btnStyle(isLegal({ kind: 'pass' }))}
          >
            {isLegal({ kind: 'pass' }) ? 'Pass' : 'Dealer must name'}
          </button>
        </div>
      )}
    </div>
  );
}
