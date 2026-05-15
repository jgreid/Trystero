// Network tab: local-vs-remote toggle + WebSocket URL field.

import type { MatchMode } from '../../data/persistence.js';
import { Row } from './primitives.js';

export function NetworkTab({
  mode,
  remoteUrl,
  onChangeMode,
  onChangeRemoteUrl,
}: {
  readonly mode: MatchMode;
  readonly remoteUrl: string;
  readonly onChangeMode: (m: MatchMode) => void;
  readonly onChangeRemoteUrl: (u: string) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Match mode">
        <div className="flex items-center gap-2">
          {(['local', 'remote'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMode(m)}
              className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: mode === m ? 'var(--t-border-soft)' : 'transparent',
                color: mode === m ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: mode === m ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Server URL">
        <input
          type="text"
          value={remoteUrl}
          onChange={(e) => onChangeRemoteUrl(e.target.value)}
          placeholder="ws://localhost:8787/match/whist"
          className="rounded border px-3 py-1.5 text-sm"
          style={{
            background: 'var(--t-panel)',
            color: 'var(--t-text)',
            borderColor: 'var(--t-border-mid)',
            fontFamily: 'JetBrains Mono, monospace',
            minWidth: 320,
          }}
        />
      </Row>
      <p
        className="max-w-prose text-xs italic"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        Remote mode connects to a server-authoritative endpoint over WebSocket.
        Bots, scoring, and trick resolution all happen server-side. Switching
        from local discards in-progress local match state until you switch back.
      </p>
    </div>
  );
}
