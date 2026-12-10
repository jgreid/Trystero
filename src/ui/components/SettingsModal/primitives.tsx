// Shared label + control row + toggle used by every tab.

import type { ReactNode } from 'react';

export function Row({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  return (
    // The label and its control share a row; the hint runs under both at full width
    // (in the label's narrow column it wrapped to a dozen lines beside empty space).
    <div className="grid items-center gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-text-muted)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.08em',
        }}
      >
        {label}
      </div>
      <div>{children}</div>
      {hint && (
        <div
          className="col-span-full text-xs italic leading-snug"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          {hint}
        </div>
      )}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: boolean;
  readonly onChange: (v: boolean) => void;
}) {
  return (
    <Row label={label} {...(hint !== undefined ? { hint } : {})}>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className="flex items-center gap-2 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
        style={{
          background: value ? 'var(--t-border-soft)' : 'transparent',
          color: value ? 'var(--t-gold-bright)' : 'var(--t-text-3)',
          borderColor: value ? 'var(--t-gold)' : 'var(--t-border-mid)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.08em',
        }}
      >
        <span
          aria-hidden
          className="inline-block h-3 w-3 rounded-full"
          style={{ background: value ? 'var(--t-gold-bright)' : 'var(--t-text-muted)' }}
        />
        {value ? 'on' : 'off'}
      </button>
    </Row>
  );
}

export const selectStyle: React.CSSProperties = {
  background: 'var(--t-panel)',
  color: 'var(--t-text)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
};
