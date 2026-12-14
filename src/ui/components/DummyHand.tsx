// The exposed Bridge dummy, face-up in the dummy's own seat on the felt once
// the opening lead is made, inside that seat's panel in place of its face-down
// stack (it used to sit above the viewer's hand, where it read as a second hand
// of your own). Laid out the way a bridge diagram is:
// one row per suit, spades first, high cards first, so it fits the narrow
// west/east columns as well as the north slot. That is a phone's dummy; on a
// desktop or a tablet play.css lays the same markup out as cards (`t-dummy`):
// four overlapping columns at a side seat, as a dummy lies on a table, and one
// row of four fans across the felt at the far seat. Public to every viewer;
// playable only by the declarer on the dummy's turn (`enabled` plus the
// legal-move check here, the same gate HandFan uses).
//
// The sub-label names whose dummy this is (the declarer) so a defender never
// mistakes the declaring side's exposed hand for their own partner's: the only
// partner hand you ever see is the dummy, and only when YOU are the declarer.

import { useMemo } from 'react';
import type { Card, GameDef, HandState, SeatIndex, Suit } from '../../core/types.js';
import { IS_RED, SUIT_COLOR, SUIT_NAME, SUIT_SYM, rankLabel } from '../data/cardLabels.js';

export interface DummyHandProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly dummySeat: SeatIndex;
  readonly dummyName: string;
  readonly enabled: boolean;
  /** True when the viewer is the declarer: the dummy is then their partner. */
  readonly viewerIsDeclarer?: boolean;
  readonly onPlay?: (card: Card) => void;
  /** The suits side by side, as at the top of a bridge diagram (the north seat); the side seats stack them. */
  readonly inline?: boolean;
  /** What the hand is called: "Dummy", or "Declarer" where a human dummy follows a bot partner's cards. */
  readonly title?: string;
  /** A line beside the title, in place of the declarer's "you play it". */
  readonly note?: string;
}

const ROW_ORDER: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function DummyHand({
  def,
  state,
  dummySeat,
  dummyName,
  enabled,
  viewerIsDeclarer = false,
  onPlay,
  inline = false,
  title = 'Dummy',
  note,
}: DummyHandProps) {
  const cards = state.hands[dummySeat];
  const legalIds = useMemo(() => {
    if (!enabled || state.phase.kind !== 'playing' || state.phase.currentPlayer !== dummySeat) return null;
    return new Set(def.legalMoves(state, dummySeat).map((c) => c.id));
  }, [def, state, enabled, dummySeat]);
  if (cards.length === 0) return null;
  const hasLegal = legalIds !== null && cards.some((c) => legalIds.has(c.id));
  // Who declares is the goal bar's to say; the label adds only what to do.
  const subLabel = note ?? (viewerIsDeclarer ? 'Your partner · you play it' : null);

  return (
    <div
      role="group"
      aria-label={`${title} hand (${dummyName}): ${cards.length} cards`}
      data-inline={inline || undefined}
      className={`t-dummy mt-1 flex rounded-md px-1.5 py-1 ${inline ? 'flex-wrap items-center gap-x-4 gap-y-1' : 'flex-col gap-0.5'}`}
      style={{
        background: 'var(--t-hand-bar)',
        border: `1px solid ${hasLegal ? 'var(--t-gold)' : 'var(--t-border-soft)'}`,
        ...(hasLegal ? { boxShadow: '0 0 18px rgba(201,169,97,0.28)' } : {}),
      }}
    >
      <div className={`flex flex-wrap items-baseline justify-between gap-x-2 leading-tight${inline ? ' w-full' : ''}`}>
        <span
          className="text-xs font-semibold"
          style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.06em' }}
        >
          {title}
          {/* The seat above it carries the name; a phone has no room to say it twice. */}
          <span className="t-hide-phone"> · {dummyName}</span>
        </span>
        {subLabel !== null && (
          <span className="text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.06em' }}>
            {subLabel}
          </span>
        )}
      </div>
      {ROW_ORDER.map((suit) => {
        const row = cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
        return (
          <div key={suit} role="group" className="t-dummy-suit flex flex-wrap items-center gap-0.5" aria-label={SUIT_NAME[suit]}>
            <span aria-hidden className="t-dummy-sym w-4 shrink-0 text-center text-base leading-none" style={{ color: SUIT_COLOR[suit] }}>
              {SUIT_SYM[suit]}
            </span>
            {row.length === 0 && (
              <span className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                —
              </span>
            )}
            {row.map((card) => {
              const legal = legalIds !== null && legalIds.has(card.id);
              const dimmed = legalIds !== null && !legal;
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={!legal || onPlay === undefined}
                  onClick={() => onPlay?.(card)}
                  aria-label={`${legal && onPlay ? 'Play ' : ''}${rankLabel(card)}${SUIT_SYM[suit]}`}
                  data-sym={SUIT_SYM[suit]}
                  className="t-dummy-card min-w-5 rounded-sm px-0.5 text-xs font-semibold leading-[22px] md:min-w-6 md:text-sm md:leading-[26px] lg:text-base"
                  style={{
                    background: '#f4ede0',
                    color: IS_RED[suit] ? '#c8102e' : '#111',
                    border: `1px solid ${legal ? 'var(--t-gold)' : '#d8cfb8'}`,
                    boxShadow: legal ? '0 0 6px rgba(201,169,97,0.6)' : '0 1px 2px rgba(0,0,0,0.35)',
                    opacity: dimmed ? 0.4 : 1,
                    cursor: legal ? 'pointer' : 'default',
                    fontFamily: 'Outfit, sans-serif',
                  }}
                >
                  {rankLabel(card)}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
