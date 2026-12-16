// Network tab: local-vs-remote toggle, a create-match lobby flow (server
// URL + bot fill → invite link), and the manual room-URL field.

import { useState } from 'react';
import type { GameId } from '../../data/gameCatalog.js';
import { GAME_CATALOG } from '../../data/gameCatalog.js';
import { playingSeats } from '../../../core/types.js';
import { buildInviteLink } from '../../data/inviteLink.js';
import { createRemoteMatch } from '../../data/lobby.js';
import { BUILT_IN_LOBBY_URL, effectiveLobbyUrl } from '../../data/buildConfig.js';
import { isLocalOnlyOrigin } from '../../data/share.js';
import { CopyButton } from '../CopyButton.js';
import type { MatchMode, RemoteRole } from '../../data/persistence.js';
import { Row, Toggle } from './primitives.js';

const inputStyle: React.CSSProperties = {
  background: 'var(--t-panel)',
  color: 'var(--t-text)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'JetBrains Mono, monospace',
};

const pickerButtonStyle = (active: boolean): React.CSSProperties => ({
  background: active ? 'var(--t-border-soft)' : 'transparent',
  color: active ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
  borderColor: active ? 'var(--t-gold)' : 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
  letterSpacing: '0.08em',
});

export function NetworkTab({
  mode,
  gameId,
  remoteUrl,
  lobbyUrl,
  remoteRole,
  remoteName = '',
  errorReports = true,
  onChangeErrorReports,
  onChangeMode,
  onChangeRemoteName,
  onChangeRemoteUrl,
  onChangeLobbyUrl,
  onChangeRemoteRole,
  onChangeRemoteRoom,
}: {
  readonly mode: MatchMode;
  readonly gameId: GameId;
  readonly remoteUrl: string;
  readonly lobbyUrl: string;
  readonly remoteRole: RemoteRole;
  /** The name the others at a remote table see (R23). */
  readonly remoteName?: string;
  /** Anonymous error reports (data/errorReports.ts): on unless the player turned them off. */
  readonly errorReports?: boolean;
  readonly onChangeErrorReports?: (on: boolean) => void;
  readonly onChangeMode: (m: MatchMode) => void;
  readonly onChangeRemoteName?: (n: string) => void;
  readonly onChangeRemoteUrl: (u: string) => void;
  readonly onChangeLobbyUrl: (u: string) => void;
  readonly onChangeRemoteRole: (r: RemoteRole) => void;
  /** Set the room URL and the join role in ONE settings write (see SettingsModal). */
  readonly onChangeRemoteRoom: (u: string, r: RemoteRole) => void;
}) {
  // Seats reserved for server-side bots at match creation. Default 3: the
  // most common case is one human who wants to play right now.
  const [bots, setBots] = useState(3);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  // The spectator link for the same room — derived from the invite, since
  // both wrap the room URL the create call returned.
  const [watchLink, setWatchLink] = useState<string | null>(null);

  const gameName = GAME_CATALOG[gameId].def.name;
  // A three-player game has one fewer chair: at most two bot seats.
  const maxBots = playingSeats(GAME_CATALOG[gameId].def).length - 1;
  const botCount = Math.min(bots, maxBots);
  // A deployed build carries its own lobby (VITE_LOBBY_URL); the field
  // overrides it when filled in.
  const lobby = effectiveLobbyUrl(lobbyUrl);
  // Remote mode with no room connects to nothing; it needs a room first.
  const noRoom = remoteUrl.trim() === '';

  const create = async () => {
    setBusy(true);
    setCreateError(null);
    setInvite(null);
    setWatchLink(null);
    try {
      const { wsUrl } = await createRemoteMatch(lobby, gameId, botCount);
      // Point remote mode at the fresh room, but DON'T flip the mode here —
      // flipping unmounts this modal (App swaps to RemoteApp) and would
      // vanish the invite link before it can be copied. Creating a match
      // means taking a seat at it — one write for both fields, since two
      // successive setters would each spread the same stale snapshot.
      onChangeRemoteRoom(wsUrl, 'seated');
      if (typeof window === 'undefined') {
        setInvite(wsUrl);
      } else {
        setInvite(buildInviteLink(window.location.href, { wsUrl, gameId }));
        setWatchLink(buildInviteLink(window.location.href, { wsUrl, gameId, role: 'spectator' }));
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };


  return (
    <div className="space-y-4">
      {onChangeRemoteName !== undefined && (
        <Row label="Your name" hint="What the others at a remote table see instead of “Seat N”. Changing it while seated tells the table at once.">
          <input
            type="text"
            value={remoteName}
            maxLength={64}
            autoComplete="nickname"
            onChange={(e) => onChangeRemoteName(e.target.value)}
            placeholder="Seat N"
            aria-label="Your name"
            className="rounded-sm border px-3 py-1.5 text-sm w-full min-w-0 sm:min-w-80"
            style={inputStyle}
          />
        </Row>
      )}
      {BUILT_IN_LOBBY_URL !== '' && (
        <p className="max-w-prose text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          To play with friends, close Settings, choose <strong>change game</strong>, pick a game and press{' '}
          <strong>Play with friends</strong>. You get a link to send them.
        </p>
      )}
      {/* Only where a report has somewhere to go: a local build with no server sends nothing. */}
      {onChangeErrorReports !== undefined && effectiveLobbyUrl(lobbyUrl) !== '' && (
        <Toggle
          label="Error reports"
          name="Send error reports"
          hint="When the page breaks, it tells us what broke: the error, the version, the game, and the kind of browser. No name, no id, nothing about your cards or your table."
          value={errorReports}
          onChange={onChangeErrorReports}
        />
      )}
      <Advanced collapsed={BUILT_IN_LOBBY_URL !== ''}>
        <Row label="Match mode">
          <div className="flex items-center gap-2">
            {(['local', 'remote'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMode(m)}
                disabled={m === 'remote' && noRoom}
                className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest disabled:opacity-40"
                style={pickerButtonStyle(mode === m)}
              >
                {m}
              </button>
            ))}
          </div>
          {noRoom && (
            <p className="mt-1 text-xs" style={{ color: 'var(--t-text-muted)' }}>
              Remote needs a table: create a match below (or use Play online from a game&apos;s intro), or paste a room URL.
            </p>
          )}
        </Row>


        <Row
          label="Lobby server"
          hint={
            BUILT_IN_LOBBY_URL !== ''
              ? 'Leave empty to use this build\'s own server; fill in to use another Worker (or wrangler dev).'
              : 'The deployed Worker (or wrangler dev) that mints matches.'
          }
        >
          <input
            type="text"
            value={lobbyUrl}
            onChange={(e) => onChangeLobbyUrl(e.target.value)}
            placeholder={BUILT_IN_LOBBY_URL !== '' ? BUILT_IN_LOBBY_URL : 'http://127.0.0.1:8787'}
            className="rounded-sm border px-3 py-1.5 text-sm w-full min-w-0 sm:min-w-80"
            style={inputStyle}
          />
        </Row>

        <Row
          label="Bot seats"
          hint="Seats the server fills with bots; the rest are for humans."
        >
          <div className="flex items-center gap-2">
            {[0, 1, 2, 3].filter((n) => n <= maxBots).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setBots(n)}
                className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
                style={pickerButtonStyle(botCount === n)}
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
              disabled={busy || lobby === ''}
              className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest disabled:opacity-40"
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
                    className="rounded-sm border px-3 py-1.5 text-xs w-full min-w-0 sm:min-w-80"
                    style={inputStyle}
                  />
                  <CopyButton
                    text={invite}
                    label="share"
                    shareTitle="Join my Trystero table"
                    className="min-h-11 whitespace-nowrap rounded-sm border px-3 py-1.5 text-xs font-semibold uppercase tracking-widest"
                    style={pickerButtonStyle(false)}
                  />
                </div>
                {watchLink !== null && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={watchLink}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Spectator link"
                      className="rounded-sm border px-3 py-1.5 text-xs w-full min-w-0 sm:min-w-80"
                      style={inputStyle}
                    />
                    <CopyButton
                      text={watchLink}
                      label="share watch"
                      shareTitle="Watch my Trystero table"
                      className="min-h-11 whitespace-nowrap rounded-sm border px-3 py-1.5 text-xs font-semibold uppercase tracking-widest"
                      style={pickerButtonStyle(false)}
                    />
                  </div>
                )}
                {isLocalOnlyOrigin(invite) && (
                  <p className="max-w-prose text-xs" role="note" style={{ color: 'var(--t-rose, #c97070)' }}>
                    This page is served from this computer, so these links only open here.
                    Use Trystero&apos;s public address (or this machine&apos;s network
                    address) to invite anyone else.
                  </p>
                )}
                <p
                  className="max-w-prose text-xs italic"
                  style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}
                >
                  Send the first link to your friends, then take your seat. Bot
                  seats fill automatically once you join. The second link is
                  read-only: anyone who opens it watches the table without
                  taking a seat.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeMode('remote')}
                  className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
                  style={pickerButtonStyle(true)}
                >
                  go to the table
                </button>
              </div>
            )}
          </div>
        </Row>

        <Row label="Join as" hint="Spectators watch the table; they never take a seat.">
          <div className="flex items-center gap-2">
            {(['seated', 'spectator'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeRemoteRole(r)}
                className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
                style={pickerButtonStyle(remoteRole === r)}
              >
                {r === 'seated' ? 'player' : 'spectator'}
              </button>
            ))}
          </div>
        </Row>

        <Row label="Room URL" hint="Set automatically by create; paste one to join by hand.">
          <input
            type="text"
            value={remoteUrl}
            onChange={(e) => onChangeRemoteUrl(e.target.value)}
            placeholder="ws://127.0.0.1:8787/match/whist/lobby1/ws"
            className="rounded-sm border px-3 py-1.5 text-sm w-full min-w-0 sm:min-w-80"
            style={inputStyle}
          />
        </Row>

        <p
          className="max-w-prose text-xs italic"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          Remote mode connects to a server-authoritative endpoint over WebSocket.
          Bots, scoring, and trick resolution all happen server-side. Switching
          from local discards in-progress local match state until you switch back.
        </p>
      </Advanced>
    </div>
  );
}

/**
 * A deployed build (one with its own lobby) tucks the server, room and mode
 * controls under "Advanced": players start tables from the game intro, and
 * the Remote switch pressed early was the first-deploy trap. A local build
 * (developers, `wrangler dev`) shows them open, as before.
 */
function Advanced({ collapsed, children }: { readonly collapsed: boolean; readonly children: React.ReactNode }) {
  if (!collapsed) return <>{children}</>;
  return (
    <details className="space-y-4">
      <summary
        className="cursor-pointer text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
      >
        Advanced: servers and room addresses
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}
