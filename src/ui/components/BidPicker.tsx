// Human bid picker for Oh Hell / Wizard. Displays buttons 0..maxBid; disables
// the forbidden hook bid (Oh Hell dealer's last bid that would make the sum
// equal hand size). The engine guards against an illegal bid anyway via
// applyBid; this just keeps the affordance honest.

interface BidPickerProps {
  readonly maxBid: number;
  readonly hookForbidden: number | null;
  readonly onPick: (bid: number) => void;
  readonly label?: string;
}

export function BidPicker({ maxBid, hookForbidden, onPick, label }: BidPickerProps) {
  const values: number[] = [];
  for (let v = 0; v <= maxBid; v++) values.push(v);

  return (
    <div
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
        {label ?? 'your bid'}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {values.map((v) => {
          const disabled = hookForbidden !== null && v === hookForbidden;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onPick(v)}
              disabled={disabled}
              aria-label={`Bid ${v}${disabled ? ' (forbidden by hook rule)' : ''}`}
              className={[
                // About 40% shorter than they were (Jeff, 2026-12-05); 28 px on a touch screen.
                'inline-flex h-5 items-center justify-center rounded-md border px-3 text-sm leading-none font-semibold transition-colors pointer-coarse:h-7',
                disabled
                  ? 'cursor-not-allowed opacity-30'
                  : 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]',
              ].join(' ')}
              style={{
                background: 'transparent',
                color: disabled ? 'var(--t-text-fade)' : 'var(--t-gold-bright)',
                borderColor: disabled ? 'var(--t-border-soft)' : 'var(--t-gold)',
                fontFamily: 'JetBrains Mono, monospace',
                minWidth: 38,
              }}
            >
              {v}
            </button>
          );
        })}
      </div>
      {hookForbidden !== null && (
        <div
          className="text-[11px] italic"
          style={{
            color: 'var(--t-text-fade)',
            fontFamily: 'Cormorant Garamond, serif',
            letterSpacing: '0.02em',
          }}
        >
          hook rule: dealer may not bid <span style={{ color: 'var(--t-gold-mid)' }}>{hookForbidden}</span>
          {' '}(sum would equal hand size)
        </div>
      )}
    </div>
  );
}
