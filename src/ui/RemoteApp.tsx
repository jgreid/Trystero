// Remote-mode shell — minimal UI driven by useRemoteMatch.
//
// Scope today: prove the round trip end-to-end. The user picks a server
// URL in settings, this component opens the WebSocket, joins, and shows
// connection state + match metadata + the active phase. Card play /
// bidding / passing UI is intentionally NOT wired yet — that's a
// follow-up once Phase E ships a deployed server, because remote-mode
// UI parity is a separate undertaking from the connectivity proof.
//
// Lifecycle: closing this component (mode flip back to local) calls
// `leave()` which closes the socket cleanly.

import { useEffect, useMemo, useRef, useState } from 'react';
import { GAME_CATALOG, type GameId } from './data/gameCatalog.js';
import type { SettingsSnapshot } from './data/persistence.js';
import { useRemoteMatch } from './hooks/useRemoteMatch.js';
import {
  WebSocketRemoteTransport,
  type RemoteTransport,
} from './data/remoteTransport.js';

interface RemoteAppProps {
  readonly settings: SettingsSnapshot;
  readonly onSwitchToLocal: () => void;
}

export function RemoteApp({ settings, onSwitchToLocal }: RemoteAppProps): JSX.Element {
  const def = GAME_CATALOG[settings.gameId as GameId].def;
  // Stable playerId per browser session — survives reloads via sessionStorage
  // so a refresh-rejoin keeps the same identity. (Not localStorage: a fresh
  // tab should be a fresh session.)
  const playerId = useMemo(() => {
    if (typeof window === 'undefined') return 'anon';
    const existing = window.sessionStorage.getItem('trystero:playerId');
    if (existing !== null) return existing;
    const id = `p-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem('trystero:playerId', id);
    return id;
  }, []);

  // Transport lifecycle: one instance per (remoteUrl). The initial
  // instance is constructed lazily (React-approved useRef pattern); URL
  // changes are handled by an effect so the close-and-rebuild side
  // effect doesn't run inside render.
  const transportRef = useRef<RemoteTransport | null>(null);
  const transportUrlRef = useRef<string | null>(null);
  if (transportRef.current === null) {
    transportRef.current = new WebSocketRemoteTransport(settings.remoteUrl);
    transportUrlRef.current = settings.remoteUrl;
  }
  const [transport, setTransport] = useState<RemoteTransport>(transportRef.current);

  useEffect(() => {
    if (transportUrlRef.current === settings.remoteUrl) return;
    const next = new WebSocketRemoteTransport(settings.remoteUrl);
    transportRef.current?.close();
    transportRef.current = next;
    transportUrlRef.current = settings.remoteUrl;
    setTransport(next);
  }, [settings.remoteUrl]);

  // Tear the socket down on unmount.
  useEffect(() => {
    return () => {
      transportRef.current?.close();
      transportRef.current = null;
    };
  }, []);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { match, hand, seat, status, connected, stateVersion } = useRemoteMatch({
    def,
    transport,
    playerId,
    role: 'seated',
    onError: (msg) => setErrorMsg(`${msg.code}: ${msg.message}`),
  });

  return (
    <div
      className="min-h-screen px-4 py-4 font-sans"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <header
        className="mb-4 flex items-baseline justify-between border-b pb-2"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <h1 className="font-serif text-3xl italic" style={{ color: 'var(--t-gold-bright)' }}>
          Trystero · Remote
        </h1>
        <button
          type="button"
          onClick={onSwitchToLocal}
          className="rounded border px-3 py-1 text-xs uppercase tracking-widest"
          style={{
            background: 'transparent',
            color: 'var(--t-text-muted)',
            borderColor: 'var(--t-border-mid)',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          back to local
        </button>
      </header>

      <section
        className="rounded p-4 text-sm"
        style={{
          background: 'var(--t-panel-soft)',
          border: '1px solid var(--t-border-soft)',
          fontFamily: 'JetBrains Mono, monospace',
        }}
      >
        <Row label="game"        value={def.name} />
        <Row label="server"      value={settings.remoteUrl || '(unset — set it in Settings)'} />
        <Row label="playerId"    value={playerId} />
        <Row label="transport"   value={status} />
        <Row label="connected"   value={connected ? 'yes' : 'no'} />
        <Row label="seat"        value={seat === null ? '—' : `seat ${seat}`} />
        <Row label="stateVersion" value={String(stateVersion)} />
        <Row label="match.handNumber" value={match ? String(match.handNumber) : '—'} />
        <Row label="hand.phase"  value={hand ? hand.phase.kind : '—'} />
        {errorMsg !== null && (
          <Row label="error" value={errorMsg} color="var(--t-rose, #c97070)" />
        )}
      </section>

      <p
        className="mt-6 max-w-prose text-sm italic"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        Remote-mode UI is in development. This shell verifies the wire round-trip
        end-to-end. Full table rendering, card play, and bidding land alongside
        the Cloudflare Workers + Durable Objects deployment.
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  color,
}: {
  readonly label: string;
  readonly value: string;
  readonly color?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span style={{ color: 'var(--t-text-fade)', letterSpacing: '0.12em' }}>{label}</span>
      <span style={{ color: color ?? 'var(--t-text)' }}>{value}</span>
    </div>
  );
}
