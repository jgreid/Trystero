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
    <div className="grid items-start gap-3 sm:grid-cols-[180px_1fr]">
      <div>
        <div
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          {label}
        </div>
        {hint && (
          <div
            className="mt-0.5 text-[11px] italic leading-snug"
            style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
          >
            {hint}
          </div>
        )}
      </div>
      <div>{children}</div>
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
          letterSpacing: '0.18em',
        }}
      >
        <span
          aria-hidden
          className="inline-block h-3 w-3 rounded-full"
          style={{ background: value ? 'var(--t-gold-bright)' : 'var(--t-text-fade)' }}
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
