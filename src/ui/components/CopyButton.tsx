// A copy button that always says what happened (V3_HARDENING_PLAN E2 / E5):
// "copied!" for a moment, or — when the browser grants no clipboard at all
// (plain http, a locked-down webview) — "select and copy" so the player knows
// to copy the visible text by hand. `share` offers the OS share sheet first
// where there is one (phones), then falls back to copying.

import { useEffect, useRef, useState } from 'react';
import { copyText, shareOrCopy, type ShareOutcome } from '../data/share.js';

interface CopyButtonProps {
  /** The text to copy (a string, or a function read at click time). */
  readonly text: string | (() => string);
  readonly label: string;
  /** Offer the share sheet first, with this title. */
  readonly shareTitle?: string;
  readonly className?: string;
  readonly style?: React.CSSProperties;
}

const FEEDBACK_MS = 1600;

export function CopyButton({ text, label, shareTitle, className, style }: CopyButtonProps) {
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const onClick = async () => {
    const value = typeof text === 'function' ? text() : text;
    const result =
      shareTitle !== undefined
        ? await shareOrCopy({ title: shareTitle, url: value })
        : (await copyText(value))
          ? 'copied'
          : 'failed';
    setOutcome(result);
    if (timer.current !== null) clearTimeout(timer.current);
    // A failure stays up: the player needs to read it and act.
    if (result !== 'failed') timer.current = setTimeout(() => setOutcome(null), FEEDBACK_MS);
  };
  const shown =
    outcome === 'copied' ? 'copied!' : outcome === 'shared' ? 'shared!' : outcome === 'failed' ? 'select and copy' : label;
  return (
    <button
      type="button"
      onClick={() => void onClick()}
      className={className}
      style={style}
      aria-live="polite"
      title={outcome === 'failed' ? 'This browser blocked the clipboard — select the text and copy it yourself.' : undefined}
    >
      {shown}
    </button>
  );
}
