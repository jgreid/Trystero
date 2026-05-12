// Per-seat speech bubble. The artifact uses a small italic Cormorant Garamond
// quote inside the bot panel (artifact/trystero.jsx:3565-3577). We render
// that here as a self-contained sub-component so BotPanel stays focused on
// the seat frame.
//
// The caller owns the speech state (it knows when bots act); SpeechBubble
// just renders the current line with a fade-out as `at` ages past TTL.

import { useEffect, useState } from 'react';

const TTL_MS = 4000;

export interface Speech {
  readonly text: string;
  readonly at: number;
}

interface SpeechBubbleProps {
  readonly speech: Speech | null;
}

export function SpeechBubble({ speech }: SpeechBubbleProps) {
  // Re-render once when the speech expires, so the opacity transitions out
  // without the caller having to nudge state.
  const [, force] = useState(0);
  useEffect(() => {
    if (!speech) return;
    const remaining = TTL_MS - (Date.now() - speech.at);
    if (remaining <= 0) return;
    const h = window.setTimeout(() => force((x) => x + 1), remaining);
    return () => window.clearTimeout(h);
  }, [speech]);

  const fresh = speech !== null && Date.now() - speech.at < TTL_MS;

  return (
    <div
      className="text-[12px] leading-tight"
      style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontStyle: 'italic',
        color: 'var(--t-text-2)',
        minHeight: '1.4em',
        opacity: fresh ? 1 : 0,
        transition: 'opacity 0.4s ease-out',
      }}
    >
      {fresh ? `"${speech!.text}"` : ' '}
    </div>
  );
}
