// Human auction UI for Bridge. A level×strain grid plus Pass / Double /
// Redouble, every control gated on the engine's legal-call set (via
// modules/auction.legalCalls) so the affordance matches what applyMove accepts.
// Shows the standing contract so the bidder knows what they're raising over.

import { useMemo } from 'react';
import type { Call, GameDef, HandState, SeatIndex, Strain } from '../../core/types.js';
import { teamOf } from '../../core/types.js';
import { legalCalls } from '../../modules/auction.js';

const STRAINS: readonly { readonly strain: Strain; readonly glyph: string; readonly red: boolean }[] = [
  { strain: 'clubs', glyph: '♣', red: false },
  { strain: 'diamonds', glyph: '♦', red: true },
  { strain: 'hearts', glyph: '♥', red: true },
  { strain: 'spades', glyph: '♠', red: false },
  { strain: 'notrump', glyph: 'NT', red: false },
];
const LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;
const STRAIN_WORD: Record<Strain, string> = {
  clubs: 'clubs', diamonds: 'diamonds', hearts: 'hearts', spades: 'spades', notrump: 'no-trump',
};

const callKey = (c: Call): string => (c.kind === 'bid' ? `bid-${c.level}-${c.strain}` : c.kind);
const glyphFor = (strain: Strain): string => STRAINS.find((s) => s.strain === strain)!.glyph;

interface AuctionBoxProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly onCall: (call: Call) => void;
  readonly label?: string;
}

export function AuctionBox({ def, state, seat, onCall, label }: AuctionBoxProps) {
  const phase = state.phase.kind === 'auction' ? state.phase : null;

  const legalKeys = useMemo(() => {
    if (!phase || !def.partnerships) return new Set<string>();
    const side = teamOf(def.partnerships, seat);
    return new Set(legalCalls(phase, side, def.partnerships).map(callKey));
  }, [phase, def, seat]);

  if (!phase) return null;
  const sb = phase.standingBid;
  const doublingTag = phase.doubling === 'doubled' ? ' X' : phase.doubling === 'redoubled' ? ' XX' : '';
  const contractLabel = sb ? `${sb.level}${glyphFor(sb.strain)}${doublingTag}` : '—';
  const isLegal = (c: Call) => legalKeys.has(callKey(c));

  const btn = (enabled: boolean) =>
    [
      'rounded-md border px-2 py-1.5 text-sm font-semibold transition-colors',
      enabled ? 'cursor-pointer hover:bg-[var(--t-gold)] hover:text-[#0a0e1a]' : 'cursor-not-allowed opacity-25',
    ].join(' ');

  return (
    <div
      role="group"
      aria-label="Auction call picker"
      className="flex flex-col items-center gap-2 rounded-xl border px-4 py-3"
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.2em' }}
      >
        {label ?? 'your call'}
      </div>
      <div className="text-[11px]" style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}>
        contract:{' '}
        <span style={{ color: 'var(--t-gold-mid)' }}>{contractLabel}</span>
      </div>

      <div className="flex flex-col gap-1">
        {LEVELS.map((level) => (
          <div key={level} className="flex items-center justify-center gap-1">
            {STRAINS.map(({ strain, glyph, red }) => {
              const call: Call = { kind: 'bid', level, strain };
              const enabled = isLegal(call);
              return (
                <button
                  key={strain}
                  type="button"
                  disabled={!enabled}
                  onClick={() => onCall(call)}
                  aria-label={`Bid ${level} ${STRAIN_WORD[strain]}${enabled ? '' : ' (not available)'}`}
                  className={btn(enabled)}
                  style={{
                    background: 'transparent',
                    color: enabled ? (red ? '#e06666' : 'var(--t-gold-bright)') : 'var(--t-text-fade)',
                    borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                    fontFamily: 'JetBrains Mono, monospace',
                    minWidth: 42,
                  }}
                >
                  {level}{glyph}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-1 flex items-center justify-center gap-2">
        {([
          { kind: 'pass', text: 'Pass' },
          { kind: 'double', text: 'Double' },
          { kind: 'redouble', text: 'Redouble' },
        ] as const).map(({ kind, text }) => {
          const call = { kind } as Call;
          const enabled = isLegal(call);
          return (
            <button
              key={kind}
              type="button"
              disabled={!enabled}
              onClick={() => onCall(call)}
              aria-label={`${text}${enabled ? '' : ' (not available)'}`}
              className={btn(enabled)}
              style={{
                background: 'transparent',
                color: enabled ? 'var(--t-gold-bright)' : 'var(--t-text-fade)',
                borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                fontFamily: 'Outfit, sans-serif',
                minWidth: 64,
              }}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
