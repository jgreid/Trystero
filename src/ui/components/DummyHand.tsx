// The exposed dummy, rendered face-up below the felt once the opening lead is
// made. Public to every viewer (a labeled, read-only fan); interactive only for
// the declarer when it is the dummy's turn (gated by `enabled`, which HandFan
// further restricts to currentPlayer === dummy). Reuses HandFan for card art,
// legal-move gating, and keyboard nav.

import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { HandFan } from './HandFan.js';

interface DummyHandProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly dummySeat: SeatIndex;
  readonly dummyName: string;
  readonly enabled: boolean;
  readonly onPlay?: (card: Card) => void;
}

export function DummyHand({ def, state, dummySeat, dummyName, enabled, onPlay }: DummyHandProps) {
  if (state.hands[dummySeat].length === 0) return null;
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="text-[11px] font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
      >
        Dummy · {dummyName}
      </div>
      <HandFan
        def={def}
        state={state}
        viewerSeat={dummySeat}
        enabled={enabled}
        {...(onPlay ? { onPlay } : {})}
        ariaLabel={`Dummy hand (${dummyName}): ${state.hands[dummySeat].length} cards`}
      />
    </div>
  );
}
