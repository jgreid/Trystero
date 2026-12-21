// Shared modal chrome: backdrop, dialog frame, optional close button.

import type { ReactNode } from 'react';
import { useDialog } from '../../hooks/useDialog.js';
import { useFit } from '../../hooks/useFit.js';

export function Modal({
  children,
  onClose,
  ariaLabel,
  maxWidth = 540,
  fit = false,
}: {
  readonly children: ReactNode;
  readonly onClose?: () => void;
  readonly ariaLabel: string;
  readonly maxWidth?: number;
  /** Set the contents a step smaller, to four fifths at most, while the window is too short for them (hooks/useFit.ts). */
  readonly fit?: boolean;
}) {
  const trapRef = useDialog<HTMLDivElement>(onClose);
  const fitRef = useFit<HTMLDivElement>(0, fit);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className="relative my-auto w-full rounded-lg p-4 outline-hidden sm:p-7"
        style={{
          maxWidth,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 80px var(--t-border-strong), 0 0 30px var(--t-border-mid)',
        }}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="t-hover-text absolute right-2 top-2 flex min-h-11 min-w-11 items-center justify-center rounded-sm p-1 transition-colors"
            style={{ color: 'var(--t-text-muted)' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="6" y1="18" x2="18" y2="6" />
            </svg>
          </button>
        )}
        <div ref={fitRef}>{children}</div>
      </div>
    </div>
  );
}
