// The call (Under the Rose): the player about to lead may first name another
// player's sealed bid. Closed, it is one button that says what a call stakes;
// open, a row a player with every number that has not already been called
// wrong. A number names the bid and makes the call: there is nothing else to
// choose. Leading a card instead simply passes the call by.
//
// Lazy: only a game with a challenge shows it.

import { useState } from 'react';
import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { challengeOpen, struckBid } from '../../core/types.js';

interface CallPickerProps {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly string[];
  readonly onChallenge: (target: SeatIndex, bid: number) => void;
}

const FONT = { fontFamily: 'Outfit, sans-serif' } as const;

export function CallPicker({ def, hand, viewerSeat, playerNames, onChallenge }: CallPickerProps) {
  const [open, setOpen] = useState(false);
  const offer = challengeOpen(def, hand, viewerSeat);
  if (!offer) return null;
  const { stake, wins, loses, targets } = offer;
  const most = def.bidding?.maxBid(hand.hands[viewerSeat].length + hand.completedTricks.length) ?? 0;
  const numbers = Array.from({ length: most + 1 }, (_, n) => n);
  if (!open) {
    return (
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="t-hover-fill cursor-pointer rounded-md border px-4 py-2 text-lg font-semibold leading-none"
          style={{ ...FONT, borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', background: 'var(--t-panel)' }}
        >
          Call a bid for {stake}
        </button>
        <div className="text-sm" style={{ ...FONT, color: 'var(--t-text-2)' }}>
          or lead a card
        </div>
      </div>
    );
  }
  return (
    <div
      className="t-call-picker flex flex-col items-stretch gap-1.5 rounded-xl border px-3 py-2"
      role="group"
      aria-label={`Call a bid for ${stake}`}
      style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }}
    >
      <div className="text-sm" style={{ ...FONT, color: 'var(--t-text-2)' }}>
        Right, they pay you <strong>{wins}</strong>. Wrong, you pay them {loses}.
      </div>
      {targets.map((target) => (
        <div key={target} className="t-call-row flex items-center">
          <span className="t-call-name truncate text-lg italic" style={{ fontFamily: 'Cormorant Garamond, serif', color: 'var(--t-text)' }}>
            {playerNames[target]}
          </span>
          {numbers.map((n) => {
            const struck = struckBid(hand, target, n);
            return (
              <button
                key={n}
                type="button"
                disabled={struck}
                onClick={() => onChallenge(target, n)}
                aria-label={`Call ${playerNames[target]}'s bid: ${n}${struck ? ' (already called, wrong)' : ''}`}
                className={`t-call-n inline-flex items-center justify-center rounded-md border text-lg leading-none font-semibold ${struck ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]'}`}
                style={{
                  ...FONT,
                  background: 'transparent',
                  color: struck ? 'var(--t-text-muted)' : 'var(--t-gold-bright)',
                  borderColor: struck ? 'var(--t-border-soft)' : 'var(--t-gold)',
                  fontVariantNumeric: 'tabular-nums',
                  ...(struck ? { textDecoration: 'line-through', opacity: 0.5 } : {}),
                }}
              >
                {n}
              </button>
            );
          })}
        </div>
      ))}
      <button type="button" onClick={() => setOpen(false)} className="cursor-pointer self-end text-sm underline" style={{ ...FONT, color: 'var(--t-text-2)', background: 'transparent' }}>
        Not now
      </button>
    </div>
  );
}
