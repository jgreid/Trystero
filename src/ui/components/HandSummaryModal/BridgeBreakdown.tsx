// Bridge hand-summary breakdown: a single contract-result line (the contract,
// the declarer, made/down, and tricks taken). Reads the per-seat breakdown blob
// written by bridgeScoring. Passed-out boards show a dedicated note.

import type { HandScoreResult } from '../../../core/types.js';
import { SEATS } from './primitives.js';

interface BridgeBreakdownProps {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

export function BridgeBreakdown({ result, playerNames }: BridgeBreakdownProps) {
  const declarerSeat = SEATS.find(
    (s) => (result.breakdown[s] as { role?: string } | undefined)?.role === 'declarer',
  );

  let text: string;
  if (declarerSeat === undefined) {
    text = 'Passed out — no contract.';
  } else {
    const bd = result.breakdown[declarerSeat] as {
      contract?: string;
      made?: boolean;
      declarerTricks?: number;
      contractTricks?: number;
      overtricks?: number;
      undertricks?: number;
    };
    const contract = bd.contract ?? '—';
    const made = bd.made === true;
    const resultText = made
      ? bd.overtricks && bd.overtricks > 0
        ? `made +${bd.overtricks}`
        : 'made'
      : `down ${bd.undertricks ?? 0}`;
    text = `${contract} by ${playerNames[declarerSeat]} — ${resultText} · took ${bd.declarerTricks ?? 0} of ${bd.contractTricks ?? 0}`;
  }

  return (
    <div
      className="mb-3 text-center text-sm"
      style={{ color: 'var(--t-gold-mid)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}
    >
      {text}
    </div>
  );
}
