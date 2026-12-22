// Shared label + control row + toggle used by every tab.

import type { ReactNode } from 'react';

const labelStyle = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' } as const;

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
    // The label and its control share a row (on a phone, when both fit); the hint runs under both at full width
    // (in the label's narrow column it wrapped to a dozen lines beside empty space).
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
      <div
        className="max-w-full text-xs font-semibold uppercase tracking-widest sm:w-44 sm:shrink-0"
        style={labelStyle}
      >
        {label}
      </div>
      <div className="min-w-0 sm:flex-1">{children}</div>
      {hint && (
        <div
          className="w-full text-xs sm:text-sm leading-snug"
          style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
        >
          {hint}
        </div>
      )}
    </div>
  );
}

export function Toggle({
  label,
  name,
  hint,
  value,
  onChange,
}: {
  readonly label: string;
  /** What the switch is called unseen, where the short label alone ("Sound") says too little. */
  readonly name?: string;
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
        aria-label={name ?? label}
        onClick={() => onChange(!value)}
        className="flex items-center gap-2 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
        style={{ ...lit(value), letterSpacing: '0.08em' }}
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

/** A chosen button and one that is not: the same three colours wherever one of several is picked. */
export const lit = (on: boolean) => ({
  background: on ? 'var(--t-border-soft)' : 'transparent',
  color: on ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
  borderColor: on ? 'var(--t-gold)' : 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
});

/** Controls an ordinary player does not need, folded under one line; `collapsed` false shows them as they are. */
export function Advanced({ label, collapsed = true, open = false, children }: { readonly label: string; readonly collapsed?: boolean; readonly open?: boolean; readonly children: ReactNode }) {
  if (!collapsed) return <>{children}</>;
  return (
    <details className="space-y-4" open={open}>
      <summary className="cursor-pointer text-xs uppercase tracking-widest" style={labelStyle}>
        {label}
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}
