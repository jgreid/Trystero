// When the human sits as the dummy, their bot partner (the declarer) plays both
// hands and the human has no decisions to make — they'd otherwise just watch the
// felt. This reveals the declarer's hand face-up as a read-only kibitzer view so
// the human can follow their partner's line of play. It is shown ONLY to the
// dummy about their own declaring partner, so it never leaks a hand a defender
// (or a human declarer, who already sees their own cards) shouldn't see.
//
// This is a deliberate LOCAL-PLAY-ONLY convenience and is NON-CANONICAL: in real
// Bridge the dummy sees only their own (exposed) hand, never the declarer's. It's
// information-inert here — the dummy makes no decisions — and it has no wire
// equivalent (the server projection exposes only the dummy after the opening
// lead, never the declarer's hand to the dummy), so remote play never shows it.

import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { HandFan } from './HandFan.js';

interface DeclarerPeekProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly declarerSeat: SeatIndex;
  readonly declarerName: string;
}

export function DeclarerPeek({ def, state, declarerSeat, declarerName }: DeclarerPeekProps) {
  if (state.hands[declarerSeat].length === 0) return null;
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="text-[11px] font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
      >
        Declarer · {declarerName}
      </div>
      <div
        className="text-[10px] uppercase tracking-widest"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.14em' }}
      >
        your partner — playing this hand
      </div>
      <HandFan
        def={def}
        state={state}
        viewerSeat={declarerSeat}
        enabled={false}
        ariaLabel={`Declarer hand (${declarerName}): ${state.hands[declarerSeat].length} cards`}
      />
    </div>
  );
}
