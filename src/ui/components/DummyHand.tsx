// The exposed dummy, rendered face-up below the felt once the opening lead is
// made. Public to every viewer (a labeled, read-only fan); interactive only for
// the declarer when it is the dummy's turn (gated by `enabled`, which HandFan
// further restricts to currentPlayer === dummy). Reuses HandFan for card art,
// legal-move gating, and keyboard nav.
//
// The sub-label names whose dummy this is (the declarer) so a defender never
// mistakes the declaring side's exposed hand for their own partner's — the only
// partner hand you ever see is the dummy, and only when YOU are the declarer.

import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { HandFan } from './HandFan.js';

interface DummyHandProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly dummySeat: SeatIndex;
  readonly dummyName: string;
  readonly enabled: boolean;
  /** Name of the declarer (whose partner the dummy is); shown for provenance. */
  readonly declarerName?: string;
  /** True when the viewer is the declarer — the dummy is then their partner. */
  readonly viewerIsDeclarer?: boolean;
  readonly onPlay?: (card: Card) => void;
}

export function DummyHand({
  def,
  state,
  dummySeat,
  dummyName,
  enabled,
  declarerName,
  viewerIsDeclarer = false,
  onPlay,
}: DummyHandProps) {
  if (state.hands[dummySeat].length === 0) return null;
  const subLabel = viewerIsDeclarer
    ? 'your partner — you play this hand'
    : declarerName !== undefined
      ? `declaring side · declarer ${declarerName}`
      : 'declaring side';
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="text-[11px] font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
      >
        Dummy · {dummyName}
      </div>
      <div
        className="text-[10px] uppercase tracking-widest"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.14em' }}
      >
        {subLabel}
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
