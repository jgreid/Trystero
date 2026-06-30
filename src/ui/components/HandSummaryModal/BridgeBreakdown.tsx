// Bridge hand-summary breakdown: a single contract-result line (the contract,
// the declarer, made/down, and tricks taken). Reads the per-seat breakdown blob
// written by bridgeScoring. Passed-out boards show a dedicated note.

import type { HandScoreResult } from '../../../core/types.js';
import { SEATS } from './primitives.js';
import { formatScore } from '../../data/formatScore.js';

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
    // Passed out. The IMP variant scores it against an estimated par, so a
    // makeable game left unbid still swings IMPs; show that when it happened.
    const passoutImps = Math.max(
      0,
      ...SEATS.map((s) => (result.breakdown[s] as { imps?: number } | undefined)?.imps ?? 0),
    );
    text = passoutImps > 0
      ? `Passed out — a makeable game left unbid · ${formatScore(passoutImps)} IMP${passoutImps === 1 ? '' : 's'} to the opponents.`
      : 'Passed out — no contract.';
  } else {
    const bd = result.breakdown[declarerSeat] as {
      contract?: string;
      made?: boolean;
      declarerTricks?: number;
      contractTricks?: number;
      overtricks?: number;
      undertricks?: number;
      imps?: number;
    };
    const contract = bd.contract ?? '—';
    const made = bd.made === true;
    const resultText = made
      ? bd.overtricks && bd.overtricks > 0
        ? `made +${bd.overtricks}`
        : 'made'
      : `down ${bd.undertricks ?? 0}`;
    // IMP-scored boards (bridgeImps) carry an `imps` key; show the board's IMP
    // value (the winning side's award) so the swing-to-IMP result is visible.
    const isImpBoard = typeof bd.imps === 'number';
    const boardImps = isImpBoard
      ? Math.max(...SEATS.map((s) => (result.breakdown[s] as { imps?: number } | undefined)?.imps ?? 0))
      : 0;
    const impLine = isImpBoard
      ? ` · ${formatScore(boardImps)} IMP${boardImps === 1 ? '' : 's'}${made ? '' : ' to defenders'}`
      : '';
    text = `${contract} by ${playerNames[declarerSeat]} — ${resultText} · took ${bd.declarerTricks ?? 0} of ${bd.contractTricks ?? 0}${impLine}`;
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
