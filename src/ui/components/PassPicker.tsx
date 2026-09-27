// Hearts passing-phase picker. Seat 0 toggles cards in/out of a 3-card
// selection; the "commit" button submits a passSelect move. Bots commit
// independently via useMatch; gating to 4-of-4 is enforced by the engine.

import { useEffect, useMemo, useState } from 'react';
import type {
  Card,
  GameDef,
  HandState,
  PassDirection,
  SeatIndex,
} from '../../core/types.js';
import { sortHandForDisplay } from '../data/cardLabels.js';
import { passReceiver } from '../data/seatPosition.js';
import { PlayingCard } from './PlayingCard.js';

interface PassPickerProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly onCommit: (cards: readonly Card[]) => void;
  readonly receiverName: string;
  readonly viewerSeat?: SeatIndex;
}

export function PassPicker({ def, state, onCommit, receiverName, viewerSeat = 0 }: PassPickerProps) {
  const hand = state.hands[viewerSeat];
  const sorted = useMemo(() => sortHandForDisplay(hand), [hand]);
  const passSize = def.passing?.passSize ?? 3;
  const direction: PassDirection =
    state.phase.kind === 'passing' ? state.phase.pass.direction : 'none';

  const [selected, setSelected] = useState<readonly string[]>([]);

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

  const commit = () => {
    if (selected.length !== passSize) return;
    const cards = selected
      .map((id) => sorted.find((c) => c.id === id))
      .filter((c): c is Card => c !== undefined);
    onCommit(cards);
    setSelected([]);
  };

  return (
    <div
      role="group"
      aria-label={`Pass ${passSize} cards`}
      className="flex flex-col items-center gap-3 rounded-xl border px-4 py-3"
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.2em',
        }}
      >
        pass {passSize} {direction === 'none' ? '(hold this hand)' : `→ ${directionLabel(direction)} (${receiverName})`}
      </div>
      <div className="flex flex-wrap items-end justify-center gap-1.5">
        {sorted.map((card) => {
          const isSelected = selected.includes(card.id);
          if (seat0Committed) {
            return <PlayingCard key={card.id} card={card} size="md" dimmed />;
          }
          return (
            <PlayingCard
              key={card.id}
              card={card}
              size="md"
              highlighted={isSelected}
              onClick={toggle}
            />
          );
        })}
      </div>
      <div className="flex items-center gap-3 text-[12px]" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <span style={{ color: 'var(--t-text-fade)' }}>
          {selected.length} of {passSize} chosen
        </span>
        <button
          type="button"
          onClick={commit}
          disabled={selected.length !== passSize || seat0Committed}
          className="min-h-11 rounded-md border px-3 py-1 text-sm font-semibold uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-30"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          {seat0Committed ? 'waiting…' : 'commit'}
        </button>
      </div>
    </div>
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
  }
}

export { passReceiver };
