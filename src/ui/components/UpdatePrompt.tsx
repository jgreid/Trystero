// "A new version is ready": the one line a waiting service worker puts on the
// page (data/offline.ts). It sits in a corner and waits; nothing updates
// until the player says so, and saying "Later" puts it away until the next
// visit. Mounted in its own root by main.tsx, so it shows over any screen.

import { useState } from 'react';

export function UpdatePrompt({ onUpdate }: { readonly onUpdate: () => void }) {
  const [shown, setShown] = useState(true);
  const [updating, setUpdating] = useState(false);
  if (!shown) return null;
  return (
    <div
      role="status"
      className="fixed flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-md border px-4 py-2 text-base"
      // Placed by hand: the index stylesheet is at its budget, and these would each be a new utility in it.
      style={{
        bottom: 12,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 70,
        width: 'max-content',
        maxWidth: 'calc(100vw - 24px)',
        background: 'var(--t-modal-bg)',
        borderColor: 'var(--t-gold)',
        color: 'var(--t-text)',
        fontFamily: 'Outfit, sans-serif',
        boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
      }}
    >
      <span>A new version of Trystero is ready. Your match is kept.</span>
      <span className="flex gap-2">
        <button
          type="button"
          disabled={updating}
          onClick={() => {
            setUpdating(true);
            onUpdate();
          }}
          className="min-h-11 rounded-sm border px-3 py-1 text-sm font-semibold uppercase"
          style={{ color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', letterSpacing: '0.08em' }}
        >
          {updating ? 'Updating…' : 'Update'}
        </button>
        <button
          type="button"
          onClick={() => setShown(false)}
          className="min-h-11 rounded-sm px-3 py-1 text-sm font-semibold uppercase"
          style={{ color: 'var(--t-text-muted)', letterSpacing: '0.08em' }}
        >
          Later
        </button>
      </span>
    </div>
  );
}
