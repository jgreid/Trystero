// Network tab: local-vs-remote toggle, a create-match lobby flow (server
// URL + bot fill → invite link), and the manual room-URL field.

import { useState } from 'react';
import type { GameId } from '../../data/gameCatalog.js';
import { GAME_CATALOG } from '../../data/gameCatalog.js';
import { buildInviteLink } from '../../data/inviteLink.js';
import { createRemoteMatch } from '../../data/lobby.js';
import type { MatchMode } from '../../data/persistence.js';
import { Row } from './primitives.js';

const inputStyle: React.CSSProperties = {
  background: 'var(--t-panel)',
  color: 'var(--t-text)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'JetBrains Mono, monospace',
  minWidth: 320,
};

const pickerButtonStyle = (active: boolean): React.CSSProperties => ({
  background: active ? 'var(--t-border-soft)' : 'transparent',
  color: active ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
  borderColor: active ? 'var(--t-gold)' : 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
  letterSpacing: '0.18em',
});

export function NetworkTab({
  mode,
  gameId,
  remoteUrl,
  lobbyUrl,
  onChangeMode,
  onChangeRemoteUrl,
  onChangeLobbyUrl,
}: {
  readonly mode: MatchMode;
  readonly gameId: GameId;
  readonly remoteUrl: string;
  readonly lobbyUrl: string;
  readonly onChangeMode: (m: MatchMode) => void;
  readonly onChangeRemoteUrl: (u: string) => void;
  readonly onChangeLobbyUrl: (u: string) => void;
}) {
  // Seats reserved for server-side bots at match creation. Default 3: the
  // most common case is one human who wants to play right now.
  const [bots, setBots] = useState(3);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const gameName = GAME_CATALOG[gameId].def.name;

  const create = async () => {
    setBusy(true);
    setCreateError(null);
    setInvite(null);
    try {
      const { wsUrl } = await createRemoteMatch(lobbyUrl, gameId, bots);
      // Point remote mode at the fresh room, but DON'T flip the mode here —
      // flipping unmounts this modal (App swaps to RemoteApp) and would
      // vanish the invite link before it can be copied.
      onChangeRemoteUrl(wsUrl);
      setInvite(
        typeof window === 'undefined'
          ? wsUrl
          : buildInviteLink(window.location.href, { wsUrl, gameId }),
      );
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = () => {
    if (invite === null) return;
    void navigator.clipboard?.writeText(invite).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => {
        /* clipboard unavailable — the link is selectable in the field */
      },
    );
  };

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
              style={pickerButtonStyle(mode === m)}
            >
              {m}
            </button>
          ))}
        </div>
      </Row>

      <Row
        label="Lobby server"
        hint="The deployed Worker (or wrangler dev) that mints matches."
      >
        <input
          type="text"
          value={lobbyUrl}
          onChange={(e) => onChangeLobbyUrl(e.target.value)}
          placeholder="http://127.0.0.1:8787"
          className="rounded border px-3 py-1.5 text-sm"
          style={inputStyle}
        />
      </Row>

      <Row
        label="Bot seats"
        hint="Seats the server fills with bots; the rest are for humans."
      >
        <div className="flex items-center gap-2">
          {([0, 1, 2, 3] as const).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setBots(n)}
              className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={pickerButtonStyle(bots === n)}
            >
              {n}
            </button>
          ))}
        </div>
      </Row>

      <Row label="New match">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void create()}
            disabled={busy || lobbyUrl.trim() === ''}
            className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest disabled:opacity-40"
            style={pickerButtonStyle(true)}
          >
            {busy ? 'creating…' : `create ${gameName} match`}
          </button>
          {createError !== null && (
            <p className="max-w-prose text-xs" style={{ color: 'var(--t-rose, #c97070)' }}>
              {createError}
            </p>
          )}
          {invite !== null && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={invite}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Invite link"
                  className="rounded border px-3 py-1.5 text-xs"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={copyInvite}
                  className="rounded border px-3 py-1.5 text-xs font-semibold uppercase tracking-widest"
                  style={pickerButtonStyle(false)}
                >
                  {copied ? 'copied!' : 'copy'}
                </button>
              </div>
              <p
                className="max-w-prose text-xs italic"
                style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
              >
                Send the link to your friends, then take your seat. Bot seats
                fill automatically once you join.
              </p>
              <button
                type="button"
                onClick={() => onChangeMode('remote')}
                className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
                style={pickerButtonStyle(true)}
              >
                go to the table
              </button>
            </div>
          )}
        </div>
      </Row>

      <Row label="Room URL" hint="Set automatically by create; paste one to join by hand.">
        <input
          type="text"
          value={remoteUrl}
          onChange={(e) => onChangeRemoteUrl(e.target.value)}
          placeholder="ws://127.0.0.1:8787/match/whist/lobby1/ws"
          className="rounded border px-3 py-1.5 text-sm"
          style={inputStyle}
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
