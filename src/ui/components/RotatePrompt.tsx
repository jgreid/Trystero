// "Turn your phone upright" (the 3.1 redesign, step 3). The table is laid out for
// a phone held upright; Jeff chose portrait first, with landscape built out
// only if playtesters ask for it. A touch screen held sideways and too short
// for the felt, the hand and the decision tray gets this card over the table.
// It can be dismissed: the sideways phone layout still works, and the choice
// lasts for the browser session.

import { useState } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery.js';

/** Touch screens only: a short desktop window is not a phone on its side. */
export const SIDEWAYS_PHONE_QUERY = '(orientation: landscape) and (max-height: 519.98px) and (pointer: coarse)';
const DISMISS_KEY = 'trystero:rotate-dismissed';

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function RotatePrompt() {
  const sideways = useMediaQuery(SIDEWAYS_PHONE_QUERY);
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!sideways || dismissed) return null;
  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Private mode: the card just comes back next time.
    }
    setDismissed(true);
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="t-rotate-title"
      className="fixed inset-0 z-[70] flex items-center justify-center px-6"
      style={{ background: 'var(--t-bg)', fontFamily: 'Outfit, sans-serif' }}
    >
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="t-rotate-icon">
          <rect x="18" y="6" width="20" height="36" rx="4" fill="none" stroke="var(--t-gold-bright)" strokeWidth="2.5" />
          <circle cx="28" cy="37" r="1.8" fill="var(--t-gold-bright)" />
          <path d="M10 30 a18 18 0 0 0 14 18" fill="none" stroke="var(--t-text-2)" strokeWidth="2" strokeLinecap="round" />
          <path d="M20 46 l4 2 -2 4" fill="none" stroke="var(--t-text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2 id="t-rotate-title" className="m-0 text-lg font-semibold" style={{ color: 'var(--t-text)' }}>
          Turn your phone upright
        </h2>
        <p className="m-0 text-base" style={{ color: 'var(--t-text-2)' }}>
          The table is laid out for a phone held upright: the cards, the table and your choices all fit on one screen.
        </p>
        <button
          type="button"
          onClick={dismiss}
          className="t-hover-text min-h-11 rounded-full px-4 text-sm font-semibold"
          style={{ border: '1px solid var(--t-border-mid)', color: 'var(--t-gold)' }}
        >
          Play sideways anyway
        </button>
      </div>
    </div>
  );
}
