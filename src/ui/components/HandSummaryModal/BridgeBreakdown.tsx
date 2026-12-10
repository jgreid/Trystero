// Bridge hand-summary breakdown. The result is the thing players look for first,
// so it leads with a big MADE / DOWN badge (green / red) beside the contract —
// the strain glyph four-colored so ♠/♣ read at a glance — with the tricks taken
// and any IMP swing on a quieter line below. Reads the per-seat breakdown blob
// written by bridgeScoring. Passed-out boards show a dedicated note.

import type { ReactNode } from 'react';
import type { HandScoreResult } from '../../../core/types.js';
import { SEATS } from './primitives.js';
import { formatScore } from '../../data/formatScore.js';
import { groupFieldResults } from '../../data/fieldResults.js';
import { SUIT_COLOR } from '../../data/cardLabels.js';

interface BridgeBreakdownProps {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}

// Color the suit glyph inside a pre-formatted contract label (e.g. "4♠", "3NT X")
// without re-parsing it: walk the characters and wrap any suit glyph in its hue.
const GLYPH_COLOR: Readonly<Record<string, string>> = {
  '♣': SUIT_COLOR.clubs,
  '♦': SUIT_COLOR.diamonds,
  '♥': SUIT_COLOR.hearts,
  '♠': SUIT_COLOR.spades,
};
function colorizeContract(contract: string): ReactNode[] {
  return [...contract].map((ch, i) => {
    const color = GLYPH_COLOR[ch];
    return color !== undefined ? (
      <span key={i} style={{ color }}>
        {ch}
      </span>
    ) : (
      <span key={i}>{ch}</span>
    );
  });
}


interface TeamsFields {
  readonly comparedWith?: 'table' | 'field' | 'zero';
  readonly fieldResults?: readonly { readonly label: string; readonly result: number }[];
  readonly imps?: number;
  readonly tableResult?: number;
  readonly otherTableResult?: number;
  readonly otherTable?: string;
}

/**
 * Duplicate Bridge (IMPs): the other table's result and the IMPs the board swung, from
 * the viewer-independent N-S side (seat 0's breakdown). Null for a raw-point
 * board, and for a board scored against zero because the other table was not
 * played (then a short note says so).
 */
function TeamsLine({ result }: { readonly result: HandScoreResult }) {
  const ns = result.breakdown[0] as TeamsFields | undefined;
  if (ns?.comparedWith === 'zero') {
    return (
      <div className="text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
        The other table did not play this board, so it is scored against zero.
      </div>
    );
  }
  if (ns?.comparedWith === 'field') return <FieldLine result={result} />;
  if (ns?.comparedWith !== 'table') return null;
  const ew = result.breakdown[1] as TeamsFields | undefined;
  const nsImps = ns.imps ?? 0;
  const ewImps = ew?.imps ?? 0;
  const swing =
    nsImps > 0 ? `${formatScore(nsImps)} IMP${nsImps === 1 ? '' : 's'} to N-S` : ewImps > 0 ? `${formatScore(ewImps)} IMP${ewImps === 1 ? '' : 's'} to E-W` : 'a flat board, no IMPs';
  return (
    <div
      className="flex flex-col items-center gap-0.5 text-xs"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}
    >
      <span>
        other table: <span style={{ color: 'var(--t-text-2)' }}>{colorizeContract(ns.otherTable ?? '—')}</span>
      </span>
      <span style={{ color: 'var(--t-gold-mid)' }}>{swing}</span>
    </div>
  );
}

/**
 * Duplicate Bridge (IMPs) against a field: each other table's contract and result
 * (grouped), and the board's IMPs, cross-IMPed against all of them.
 */
function FieldLine({ result }: { readonly result: HandScoreResult }) {
  const ns = result.breakdown[0] as TeamsFields | undefined;
  const ew = result.breakdown[1] as TeamsFields | undefined;
  const rows = ns?.fieldResults ?? [];
  const nsImps = ns?.imps ?? 0;
  const ewImps = ew?.imps ?? 0;
  const swing =
    nsImps > 0
      ? `${formatScore(nsImps)} IMP${nsImps === 1 ? '' : 's'} to N-S against the field`
      : ewImps > 0
        ? `${formatScore(ewImps)} IMP${ewImps === 1 ? '' : 's'} to E-W against the field`
        : 'level with the field, no IMPs';
  return (
    <div
      className="flex flex-col items-center gap-0.5 text-xs"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}
    >
      <span>the field, {rows.length} tables:</span>
      {groupFieldResults(rows).map((g) => (
        <span key={g.label} className="whitespace-nowrap" style={{ color: 'var(--t-text-2)' }}>
          {colorizeContract(g.label)}
          {g.count > 1 ? <span style={{ color: 'var(--t-text-muted)' }}> ×{g.count}</span> : null}
        </span>
      ))}
      <span style={{ color: 'var(--t-gold-mid)' }}>{swing}</span>
    </div>
  );
}

export function BridgeBreakdown({ result, playerNames }: BridgeBreakdownProps) {
  const declarerSeat = SEATS.find(
    (s) => (result.breakdown[s] as { role?: string } | undefined)?.role === 'declarer',
  );

  if (declarerSeat === undefined) {
    // Passed out. The IMP variant scores it against an estimated par, so a
    // makeable game left unbid still swings IMPs; show that when it happened.
    const passoutImps = Math.max(
      0,
      ...SEATS.map((s) => (result.breakdown[s] as { imps?: number } | undefined)?.imps ?? 0),
    );
    return (
      <div
        className="mb-3 text-center text-sm"
        style={{ color: 'var(--t-gold-mid)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}
      >
        {['table', 'field'].includes((result.breakdown[0] as TeamsFields | undefined)?.comparedWith ?? '')
          ? 'Passed out here.'
          : passoutImps > 0
            ? `Passed out — a makeable game left unbid · ${formatScore(passoutImps)} IMP${passoutImps === 1 ? '' : 's'} to the opponents.`
            : 'Passed out — no contract.'}
        <div className="mt-1 not-italic">
          <TeamsLine result={result} />
        </div>
      </div>
    );
  }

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
  const overtricks = bd.overtricks ?? 0;
  const undertricks = bd.undertricks ?? 0;
  const declarerTricks = bd.declarerTricks ?? 0;
  const contractTricks = bd.contractTricks ?? 0;

  const badgeText = made ? (overtricks > 0 ? `MADE +${overtricks}` : 'MADE') : `DOWN ${undertricks}`;
  const badgeColor = made ? '#4fae6d' : '#d46a6a';

  // IMP-scored boards (bridgeImps) carry an `imps` key; show the board's IMP
  // value (the winning side's award) so the swing-to-IMP result is visible.
  const isImpBoard = typeof bd.imps === 'number';
  const isTeamsBoard = (result.breakdown[0] as TeamsFields | undefined)?.comparedWith === 'table';
  const boardImps = isImpBoard
    ? Math.max(...SEATS.map((s) => (result.breakdown[s] as { imps?: number } | undefined)?.imps ?? 0))
    : 0;

  return (
    <div
      className="mb-2 flex flex-col items-center gap-1 rounded-lg px-3 py-2"
      style={{ background: 'var(--t-panel-soft)', border: '1px solid var(--t-border-soft)' }}
    >
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span
          className="tabular-nums"
          style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.6rem', fontWeight: 700, color: 'var(--t-text)' }}
        >
          {colorizeContract(contract)}
        </span>
        <span
          className="text-sm"
          style={{ color: 'var(--t-text-3)', fontFamily: 'Outfit, sans-serif' }}
        >
          by {playerNames[declarerSeat]}
        </span>
        <span
          className="rounded-md px-2.5 py-1 text-sm font-bold uppercase tracking-wider"
          style={{
            color: '#0a0e1a',
            background: badgeColor,
            fontFamily: 'Outfit, sans-serif',
            boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
          }}
        >
          {badgeText}
        </span>
      </div>

      <div
        className="text-xs"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}
      >
        took <span style={{ color: 'var(--t-text-2)' }}>{declarerTricks}</span> of {contractTricks} tricks
        {isImpBoard && !isTeamsBoard && (
          <>
            {' · '}
            <span style={{ color: 'var(--t-gold-mid)' }}>
              {formatScore(boardImps)} IMP{boardImps === 1 ? '' : 's'}
            </span>
            {made ? '' : ' to defenders'}
          </>
        )}
      </div>
      <TeamsLine result={result} />
    </div>
  );
}
