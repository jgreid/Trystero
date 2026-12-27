// Remote-mode UI — the full table, driven by useRemoteMatch.
//
// This is the same felt as local mode: the presentational Table, scoreboards,
// HandFan, BidPicker and PassPicker are server-state-shaped and reused
// verbatim. The differences from LocalApp are all upstream of those
// components:
//
//   - State comes from a server push (useRemoteMatch) instead of a local
//     engine (useMatch). There is no bot driver and no hot-seat handoff —
//     those are local-only concerns. The trick-hold beat is client-side in
//     the hook (pushes during the hold are buffered, newest wins).
//   - `viewerSeat` is our server-assigned seat (fixed for the session), not a
//     rotating hot-seat.
//   - Moves are optimistic-concurrency-gated: submit() sends, and the
//     authoritative state arrives back as a push. We disable the action
//     widgets while a move is in flight so a double-click can't desync.
//   - The wire protocol doesn't carry display names or per-seat strategies,
//     so those are synthesized in data/remoteView.ts.
//
// Two states the reference server produces that LocalApp never sees:
//   - hand === null after welcome: the match hasn't dealt yet because the
//     table isn't full. Rooms created with bot seats (Settings → Network)
//     fill server-side right after we join; otherwise the "waiting for the
//     table" panel shows an invite link to seat real players.
//   - match.winners !== null: the match concluded — played out, or abandoned
//     by a player (wire v3; `winners` is then empty). We surface a banner,
//     leave the final trick on the felt, and offer "Play again": a fresh room
//     from the same lobby, same game and bot count, whose invite shows in the
//     waiting panel.
//
// Leaving (wire v3): "Leave table" sends `leave` — mid-match the server keeps
// the seat and a stand-in plays it — and returns this tab to local mode with
// the room forgotten. "End match" (seated, confirmed inline) sends `abandon`,
// which ends the match for everyone.
//
// Identity: the player id is per room, in localStorage (data/identity.ts), so
// reopening an invite in a new tab reclaims the seat.
//
// Parity with local mode (E6): the header has Settings (and the `,` shortcut)
// — the game itself is the room's, so the Game tab only says so — and the
// theme is applied by App for both modes. Server errors read as plain words
// with a way forward (data/wireErrors.ts, E4); "copy diagnostics" (E5) and a
// share sheet for invites (E2) use data/share.ts.
//
// Per-hand summaries: a server configured with `handSummaryMs` (the Worker
// is) pushes the `scoring` state and holds it before dealing on. That state is
// the engine's local shape — scored hand, PRE-hand match — so the summary
// projects the post-hand totals with `finalizeHand` exactly as LocalApp does.
// The server advances on its own; "dismiss" only hides the modal early. At
// match end the server has already committed the finalized match, so the
// modal reads it as-is. A server without the pause never shows a `scoring`
// view and the modal simply never appears.
//
// Lifecycle: `RemoteApp` owns the transport — born in the effect keyed on the
// socket URL, closed in that effect's cleanup — and mounts one `RemoteSession`
// per transport (keyed on the URL), which is where `useRemoteMatch` runs.
// Nothing is constructed during render, so React StrictMode's simulated
// unmount/remount closes an instance that never opened and builds a fresh
// one; the session only ever sees the survivor. While the socket is down the
// session shows a `ConnectionBanner` ("Reconnecting… (attempt n)" with a
// Reconnect-now button), makes the action dock inert, and keeps an in-flight
// gate (and the hook's queued move) until the welcome resolves it.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX } from 'react';
import { finalizeHand } from '../core/engine.js';
import { decodeHouseRules, houseRuleNames } from '../core/houseRulesText.js';
import {
  GAME_CATALOG,
  type GameId,
} from './data/gameCatalog.js';
import type { RemoteRole, SettingsSnapshot } from './data/persistence.js';
import { useRemoteMatch } from './hooks/useRemoteMatch.js';
import {
  WebSocketRemoteTransport,
  withPlayerId,
  type RemoteTransport,
  type TransportStatus,
} from './data/remoteTransport.js';
import { buildInviteLink } from './data/inviteLink.js';
import { playerIdForRoom } from './data/identity.js';
import { BUILT_IN_LOBBY_URL } from './data/buildConfig.js';
import { describeWireError, type WireErrorCopy } from './data/wireErrors.js';
import { formatDiagnostics, playerTag } from './data/diagnostics.js';
import { sanitizeDisplayName } from '../wire/displayName.js';
import { isLocalOnlyOrigin } from './data/share.js';
import { CopyButton } from './components/CopyButton.js';
import { ReportButton } from './components/ReportButton.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts.js';
import { PHONE_MEDIA_QUERY, useMediaQuery, WIDE_QUERY } from './hooks/useMediaQuery.js';
import { botCountFromRoomUrl, createRemoteMatch, lobbyBaseForRoom, rulesFromRoomUrl, seatsFromRoomUrl } from './data/lobby.js';
import { botNamesFor } from './data/names.js';
import { SeatChooser } from './components/SeatChooser.js';
import { remoteActionState, remoteSeatNames, remoteSeatStrategies } from './data/remoteView.js';
import { feedbackEndpoint } from './data/feedback.js';
import { LiveAnnouncer } from './components/LiveAnnouncer.js';
import { AppShell, Notice } from './components/AppShell.js';
import { Header, HeaderButton } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { ActionDock, PhasePickers } from './components/ActionDock.js';
import { TableLayout } from './components/TableLayout.js';
import { RemoteTakeBack } from './components/RemoteTakeBack.js';
import { showsAids, useTableHelp } from './hooks/useTableHelp.js';
import { dimReason } from './data/playHints.js';
import type { Density } from './data/persistence.js';
import { useTrickAnnouncer } from './hooks/useTrickAnnouncer.js';
import { handCountsBySeat, tricksWonBySeat } from './data/tableCounts.js';
import { Table } from './components/Table.js';
import type {
  Call,
  Card,
  Suit,
  CompletedTrick,
  GameDef,
  HandState,
  MatchState,
  Move,
  Premium,
  SeatIndex,
  SeatTuple,
  TrumpCall,
  Claim,
} from '../core/types.js';
import { atSeats, challengeOpen, playingSeats, usesBiddingSystems } from '../core/types.js';
import type { BiddingAgreements } from '../core/types.js';
import { tableStyles } from '../bots/tableStyles.js';
import type { SeatNames, SeatPresence, SeatingStatus, TakeBackStatus } from '../wire/types.js';
import type { RemoteMatchEnd } from './hooks/useRemoteMatch.js';
import { setPack } from './data/cardLabels.js';

// The hand summary: its own lazy chunk, as in local mode.
const HandSummaryModal = lazy(() =>
  import('./components/HandSummaryModal.js').then((m) => ({ default: m.HandSummaryModal })),
);
// Its own lazy chunk, as in local mode (shared with LocalApp's import).
const SettingsModal = lazy(() =>
  import('./components/SettingsModal.js').then((m) => ({ default: m.SettingsModal })),
);

interface RemoteAppProps {
  readonly settings: SettingsSnapshot;
  /** Settings edits made from the remote header (theme, network, …). */
  readonly onChangeSettings?: (next: SettingsSnapshot) => void;
  readonly onSwitchToLocal: () => void;
  /** "Leave table": forget the room and return to local play. Defaults to `onSwitchToLocal`. */
  readonly onLeaveRoom?: () => void;
  /** "Play again": point this tab at a freshly created room, seated. */
  readonly onChangeRoom?: (wsUrl: string) => void;
}

interface TransportSlot {
  readonly wsUrl: string;
  readonly transport: RemoteTransport;
}

export function RemoteApp({
  settings,
  onSwitchToLocal,
  onLeaveRoom = onSwitchToLocal,
  onChangeRoom,
  onChangeSettings,
}: RemoteAppProps): JSX.Element {
  const gameId = settings.gameId as GameId;
  const def = atSeats(GAME_CATALOG[gameId].def, seatsFromRoomUrl(settings.remoteUrl));
  setPack(def);
  // Settings (E6): the modal is RemoteApp's; the session supplies diagnostics.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const noop = useCallback(() => {}, []);
  useKeyboardShortcuts({ settingsOpen, welcomeOpen: false, setSettingsOpen, setWelcomeOpen: noop });
  const diagnosticsRef = useRef<(() => string) | null>(null);
  const settingsModal = settingsOpen ? (
    <ErrorBoundary surface={{ title: 'Settings', actionLabel: 'close', onAction: () => setSettingsOpen(false) }}>
    <Suspense fallback={null}>
      <SettingsModal
        settings={settings}
        onChange={onChangeSettings ?? noop}
        onClose={() => setSettingsOpen(false)}
        gameLocked={`This room plays ${def.name}. To play something else, leave the table (or switch to local) and start a new one.`}
        diagnostics={() => diagnosticsRef.current?.() ?? formatDiagnostics({ mode: 'remote', game: gameId })}
      />
    </Suspense>
    </ErrorBoundary>
  ) : null;
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  // Per-room player id (data/identity.ts): any tab of this browser that opens
  // this room is the same player, so a reopened invite reclaims the seat.
  // Idempotent under StrictMode's double render: the second read finds the
  // first write.
  const playerId = useMemo(() => playerIdForRoom(settings.remoteUrl), [settings.remoteUrl]);

  // The URL the socket actually opens: the user's remoteUrl with our playerId
  // as a query param. The reference Worker requires it at the upgrade and
  // enforces URL-playerId === wire-body-playerId, so connecting with the bare
  // remoteUrl can never reach a Cloudflare room. (The Node WsServer ignores
  // the param.) Display surfaces keep showing the bare remoteUrl — the
  // playerId is this session's identity and must not leak into shared text.
  // A spectator says so in the URL too (the Worker's spectator allowance, D5),
  // so switching role opens a fresh socket.
  const wsUrl = useMemo(
    () => withPlayerId(settings.remoteUrl, playerId, settings.remoteRole),
    [settings.remoteUrl, playerId, settings.remoteRole],
  );

  // Transport lifecycle: born in this effect, closed in its cleanup, one per
  // wsUrl. Nothing is constructed during render, so StrictMode's simulated
  // unmount (cleanup + re-run) closes one instance and builds a fresh one —
  // the session below only ever sees the survivor. close() stays terminal, so
  // a closed instance is never reused. A URL change runs the cleanup (closing
  // the old socket) and creates the next; unmount closes the live one.
  const [slot, setSlot] = useState<TransportSlot | null>(null);
  useEffect(() => {
    const transport = new WebSocketRemoteTransport(wsUrl);
    setSlot({ wsUrl, transport });
    return () => transport.close();
  }, [wsUrl]);

  // A slot for a stale URL is a transport the cleanup above is closing: render
  // the frame without a session for that one commit (same header/pill DOM, so
  // nothing jumps and the e2e heading stays put).
  const live = slot !== null && slot.wsUrl === wsUrl ? slot.transport : null;
  if (live === null) {
    return (
      <RemoteFrame
        gameName={def.name}
        status="connecting"
        connected={false}
        onSwitchToLocal={onSwitchToLocal}
        onOpenSettings={openSettings}
      >
        {settingsModal}
        <WaitingPanel
          connected={false}
          seat={null}
          role={settings.remoteRole}
          remoteUrl={settings.remoteUrl}
          gameId={gameId}
        />
      </RemoteFrame>
    );
  }
  return (
    <RemoteSession
      key={wsUrl}
      transport={live}
      playerId={playerId}
      settings={settings}
      onSwitchToLocal={onSwitchToLocal}
      onLeaveRoom={onLeaveRoom}
      {...(onChangeRoom ? { onChangeRoom } : {})}
      {...(onChangeSettings ? { onChangeSettings } : {})}
      onOpenSettings={openSettings}
      diagnosticsRef={diagnosticsRef}
      settingsModal={settingsModal}
    />
  );
}

// ─── The frame: header + status pill around whatever the session shows ──────

function RemoteFrame({
  gameName,
  status,
  connected,
  onSwitchToLocal,
  onOpenSettings,
  actions,
  localInMenu = false,
  children,
}: {
  readonly gameName: string;
  readonly status: TransportStatus;
  readonly connected: boolean;
  readonly onSwitchToLocal: () => void;
  readonly onOpenSettings: () => void;
  /** Session controls (leave / end match) shown beside the status pill. */
  readonly actions?: React.ReactNode;
  /** A phone: "Back to local" is in the session menu (`actions`), where the header has no room for a fifth button. */
  readonly localInMenu?: boolean;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <AppShell
      header={
        <Header gameName={gameName} title="Trystero · Remote">
          <StatusPill status={status} connected={connected} />
          {actions}
          <HeaderButton onClick={onOpenSettings}>Settings</HeaderButton>
          {!localInMenu && <HeaderButton onClick={onSwitchToLocal} short="Local">Back to local</HeaderButton>}
        </Header>
      }
    >
      {children}
    </AppShell>
  );
}

// ─── The session: one per transport ─────────────────────────────────────────

interface RemoteSessionProps {
  readonly transport: RemoteTransport;
  readonly playerId: string;
  readonly settings: SettingsSnapshot;
  readonly onSwitchToLocal: () => void;
  readonly onLeaveRoom: () => void;
  readonly onChangeRoom?: (wsUrl: string) => void;
  readonly onChangeSettings?: (next: SettingsSnapshot) => void;
  readonly onOpenSettings: () => void;
  /** Where this session publishes its diagnostics builder for the Settings modal. */
  readonly diagnosticsRef: React.MutableRefObject<(() => string) | null>;
  readonly settingsModal: React.ReactNode;
}

function RemoteSession({
  transport,
  playerId,
  settings,
  onSwitchToLocal,
  onLeaveRoom,
  onChangeRoom,
  onChangeSettings,
  onOpenSettings,
  diagnosticsRef,
  settingsModal,
}: RemoteSessionProps): JSX.Element {
  const gameId = settings.gameId as GameId;
  const tableHelp = useTableHelp(settings, gameId);
  const def = atSeats(GAME_CATALOG[gameId].def, seatsFromRoomUrl(settings.remoteUrl));
  setPack(def);
  const displayName = sanitizeDisplayName(settings.remoteName);
  // The last server refusal, in words (E4). Cleared by the next state push —
  // not by any message: a keepalive `pong` used to wipe it within 45 s.
  const [error, setError] = useState<WireErrorCopy | null>(null);
  // One move in flight at a time: the stateVersion the pending move was based
  // on. While set, the action widgets are disabled so a double-submit can't
  // race the server's authoritative reply.
  const [pendingVersion, setPendingVersion] = useState<number | null>(null);

  const {
    match,
    hand,
    seat,
    status,
    connected,
    stateVersion,
    trickHoldActive,
    reconnectAttempt,
    superseded,
    presence,
    seatNames,
    matchEnd,
    queued,
    submit,
    cancelPending,
    reconnectNow,
    leave,
    abandon,
    takeBack,
    requestTakeBack,
    answerTakeBack,
    seating,
    sit,
    start,
  } = useRemoteMatch({
    transport,
    playerId,
    role: settings.remoteRole,
    // The name the others see (R23), sent on join and rejoin; a change here
    // re-sends the handshake (the hook keys its connect effect on it), and
    // the server pushes the new name to the table.
    ...(displayName !== undefined ? { displayName } : {}),
    onError: (msg) => {
      // Codes the client answers itself (a fresh handshake, a resubmitted
      // pass, the next push) map to null and are never shown.
      const copy = describeWireError(msg.code);
      if (copy !== null) setError(copy);
      setPendingVersion(null); // a rejected move is no longer in flight
    },
    onMessage: (msg) => {
      if (msg.kind === 'state' || msg.kind === 'welcome') setError(null);
    },
  });

  const onErrorAction = (copy: WireErrorCopy): void => {
    // Not a plain reload: under the service worker that is the same out-of-date page again.
    if (copy.action === 'reload') void import('./data/offline.js').then((m) => m.reloadToLatest());
    else if (copy.action === 'spectate' && onChangeSettings) {
      setError(null);
      onChangeSettings({ ...settings, remoteRole: 'spectator' });
    }
  };

  // Diagnostics for this session (E5): the panel's copy button and the
  // Settings modal's Rules footer read the same text.
  const diagnostics = (): string =>
    formatDiagnostics({
      mode: 'remote',
      game: gameId,
      room: roomKey(settings.remoteUrl) || '(none)',
      role: settings.remoteRole,
      player: playerTag(playerId),
      seat: seat === null ? 'none' : `seat ${seat + 1}`,
      transport: status,
      connected,
      stateVersion,
      hand: match?.handNumber,
      phase: hand?.phase.kind,
      presence: presence?.join(','),
      ended: matchEnd?.reason,
    });
  diagnosticsRef.current = diagnostics;

  // Clear the in-flight gate once the server's reply advances the state past
  // the version we acted on.
  useEffect(() => {
    if (pendingVersion !== null && pendingVersion !== stateVersion) setPendingVersion(null);
  }, [stateVersion, pendingVersion]);
  // 5 s fallback: a silent drop on a LIVE connection only (no state push, no
  // error). While disconnected the gate stays and the hook keeps any queued
  // move for the welcome-time flush (K3); the timer re-arms on reconnect, and
  // a stale queued move is dropped by the welcome's stateVersion check, never
  // by this timer.
  useEffect(() => {
    if (pendingVersion === null || !connected) return;
    const t = window.setTimeout(() => {
      // Release BOTH the local gate and the hook's optimistic-concurrency
      // latch, else the re-enabled widgets would be dead (submit keeps
      // refusing on the unchanged stateVersion).
      cancelPending();
      setPendingVersion(null);
    }, 5000);
    return () => window.clearTimeout(t);
  }, [pendingVersion, connected, cancelPending]);

  const submitMove = useCallback(
    (move: Move) => {
      if (submit(move)) setPendingVersion(stateVersion);
    },
    [submit, stateVersion],
  );

  // Over when the match has winners — or none, when a player abandoned it.
  const matchOver = match !== null && match.winners !== null;
  const leaveTable = useCallback(() => {
    leave();
    onLeaveRoom();
  }, [leave, onLeaveRoom]);
  // Whether this session ever got a welcome: a room that never answers is a
  // different problem from one that dropped (R6).
  const everConnectedRef = useRef(false);
  if (connected) everConnectedRef.current = true;
  const unreachable = !everConnectedRef.current && status === 'connecting' && reconnectAttempt >= DEAD_ROOM_ATTEMPTS;
  // On a phone the header must not push the felt off screen (R16): the
  // session controls fold into one menu below the tablet width.
  const phone = useMediaQuery(PHONE_MEDIA_QUERY);
  const inFlight = pendingVersion !== null;

  // Hand summary: shown for a `scoring` push once the last trick's hold has
  // run, until the server deals on (a new stateVersion) or the viewer
  // dismisses it. Mid-match the server holds the PRE-hand match alongside the
  // scored hand, so the totals are projected here; at match end it has
  // already committed the finalized match.
  const [summaryDismissedAt, setSummaryDismissedAt] = useState<number | null>(null);
  const scoring = hand !== null && match !== null && hand.phase.kind === 'scoring';
  const summaryMatch = useMemo<MatchState | null>(() => {
    if (hand === null || match === null || hand.phase.kind !== 'scoring') return null;
    return match.winners === null ? finalizeHand(def, hand, match) : match;
  }, [def, hand, match]);
  const showSummary =
    scoring && summaryMatch !== null && !trickHoldActive && summaryDismissedAt !== stateVersion;
  const room = roomKey(settings.remoteUrl);
  const playerNames = remoteSeatNames(seat, seatNames, presence, room);
  // The playtest thumbs go to this room's own Worker; a spectator isn't asked.
  const feedbackTo = seat === null ? null : feedbackEndpoint(lobbyBaseForRoom(settings.remoteUrl) ?? '');

  return (
    <RemoteFrame
      gameName={def.name}
      status={status}
      connected={connected}
      onSwitchToLocal={onSwitchToLocal}
      onOpenSettings={onOpenSettings}
      localInMenu={phone && seat !== null}
      actions={
        seat === null ? null : phone ? (
          <details className="relative">
            <summary
              className="min-h-11 cursor-pointer list-none whitespace-nowrap rounded-sm border px-3 py-1 text-xs font-semibold uppercase tracking-widest"
              style={{ ...headerButtonStyle, display: 'inline-flex', alignItems: 'center', letterSpacing: '0.08em' }}
            >
              session ▾
            </summary>
            <div
              className="absolute right-0 z-30 mt-1 flex flex-col items-stretch gap-2 rounded-sm border p-2"
              style={{ background: 'var(--t-panel-soft)', borderColor: 'var(--t-border-mid)' }}
            >
              <SessionActions canAbandon={connected && !matchOver} onAbandon={abandon} onLeave={leaveTable} />
              <button type="button" onClick={onSwitchToLocal} className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest" style={headerButtonStyle}>
                back to local
              </button>
            </div>
          </details>
        ) : (
          <SessionActions canAbandon={connected && !matchOver} onAbandon={abandon} onLeave={leaveTable} />
        )
      }
    >
      {/* After the match the transport is closed on purpose (useRemoteMatch):
          no reconnect banner for a finished table. */}
      {!matchOver && (
        <ConnectionBanner
          status={status}
          connected={connected}
          attempt={reconnectAttempt}
          superseded={superseded}
          unreachable={unreachable}
          onReconnectNow={reconnectNow}
          onGiveUp={leaveTable}
        />
      )}

      {matchOver && match !== null && (
        <Notice tone="gold">
          <span>{describeMatchEnd(matchEnd, match.winners, seat, playerNames)}</span>
          {seat !== null && onChangeRoom && (
            <PlayAgain
              lobbyUrl={settings.lobbyUrl}
              remoteUrl={settings.remoteUrl}
              gameId={gameId}
              onChangeRoom={onChangeRoom}
            />
          )}
        </Notice>
      )}
      {settingsModal}
      {error !== null && !matchOver && (
        <Notice tone="rose">
          <span>{error.text}</span>
          {error.action !== undefined && (error.action === 'reload' || onChangeSettings) && (
            <button
              type="button"
              onClick={() => onErrorAction(error)}
              className="ml-3 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
              style={{ background: 'transparent', color: 'inherit', borderColor: 'currentColor' }}
            >
              {error.actionLabel}
            </button>
          )}
        </Notice>
      )}

      {hand !== null && match !== null ? (
        <RemoteBoard
          def={def}
          gameId={gameId}
          hand={hand}
          match={match}
          seat={seat}
          submitMove={submitMove}
          inFlight={inFlight}
          queued={queued}
          onCancelQueued={() => {
            cancelPending();
            setPendingVersion(null);
          }}
          connected={connected}
          matchOver={matchOver}
          trickHoldActive={trickHoldActive}
          presence={presence}
          seatNames={seatNames}
          room={room}
          takeBack={takeBack}
          onRequestTakeBack={requestTakeBack}
          onAnswerTakeBack={answerTakeBack}
          tableHelp={tableHelp}
        />
      ) : (
        <WaitingPanel
          connected={connected}
          seat={seat}
          role={settings.remoteRole}
          remoteUrl={settings.remoteUrl}
          gameId={gameId}
          presence={presence}
          seatNames={seatNames}
          name={settings.remoteName}
          seating={seating}
          onSit={sit}
          onStart={start}
          {...(onChangeSettings ? { onChangeName: (remoteName: string) => onChangeSettings({ ...settings, remoteName }) } : {})}
        />
      )}

      {showSummary && hand !== null && hand.phase.kind === 'scoring' && summaryMatch !== null && (
        <Suspense fallback={null}>
        <HandSummaryModal
          gameId={gameId}
          def={def}
          result={hand.phase.result}
          match={summaryMatch}
          playerNames={playerNames}
          gameOver={matchOver}
          winnerSeats={summaryMatch.winners}
          hand={hand}
          {...(seat !== null ? { viewerSeat: seat } : {})}
          {...(feedbackTo !== null && seat !== null
            ? {
                feedback: {
                  endpoint: feedbackTo,
                  context: {
                    kind: matchOver ? 'match' : 'hand',
                    game: gameId,
                    mode: 'remote',
                    options: { target: summaryMatch.targetScore, bots: botCountFromRoomUrl(settings.remoteUrl) },
                    seat,
                    hand: summaryMatch.handNumber,
                    handScores: [...hand.phase.result.handScores],
                    scores: [...summaryMatch.cumulativeScores],
                    ...(settings.remoteName.trim() !== '' ? { name: settings.remoteName } : {}),
                  },
                },
              }
            : {})}
          continueLabel={matchOver ? 'Close' : 'Dismiss'}
          onContinue={() => setSummaryDismissedAt(stateVersion)}
        />
        </Suspense>
      )}

      <Diagnostics
        copy={diagnostics}
        gameName={def.name}
        remoteUrl={settings.remoteUrl}
        playerId={playerId}
        status={status}
        connected={connected}
        seat={seat}
        stateVersion={stateVersion}
        handNumber={match?.handNumber ?? null}
        phase={hand?.phase.kind ?? null}
      />
    </RemoteFrame>
  );
}

// ─── The board (rendered only with a dealt hand) ────────────────────────────

interface RemoteBoardProps {
  readonly def: GameDef;
  readonly gameId: GameId;
  readonly hand: HandState;
  readonly match: MatchState;
  readonly seat: SeatIndex | null;
  readonly submitMove: (move: Move) => void;
  readonly inFlight: boolean;
  /** The in-flight move is queued for the reconnect (never reached the server). */
  readonly queued: boolean;
  readonly onCancelQueued: () => void;
  /** Handshake acknowledged on the current socket; the dock is inert otherwise. */
  readonly connected: boolean;
  readonly matchOver: boolean;
  readonly trickHoldActive: boolean;
  /** Who is behind each seat, from the latest push (null from an older server). */
  readonly presence: SeatTuple<SeatPresence> | null;
  readonly seatNames: SeatNames | null;
  /** The room's key (`roomKey`): what its bots' names are drawn from. */
  readonly room: string;
  /** Take-backs (wire v8): the server's status, and the two things a player can send. */
  readonly takeBack: TakeBackStatus | null;
  readonly onRequestTakeBack: () => void;
  readonly onAnswerTakeBack: (accept: boolean) => void;
  /** 3.1 redesign table settings: density for this game and tap-then-confirm. */
  readonly tableHelp: { readonly density: Density | null; readonly confirm: boolean; readonly tick: boolean };
}

function RemoteBoard({
  def,
  gameId,
  hand,
  match,
  seat,
  submitMove,
  inFlight,
  queued,
  onCancelQueued,
  connected,
  matchOver,
  trickHoldActive,
  presence,
  seatNames,
  room,
  takeBack,
  onRequestTakeBack,
  onAnswerTakeBack,
  tableHelp,
}: RemoteBoardProps): JSX.Element {
  const viewerSeat = (seat ?? 0) as SeatIndex;
  const playerNames = remoteSeatNames(seat, seatNames, presence, room);
  // Bridge at a friends' table: Standard American all round, and a pair of
  // bots bids in the styles its names draw. The server's bots work the same
  // styles out from the same names (bots/tableStyles.ts), so the
  // explanations here state the ranges those bots bid on.
  const agreements = useMemo<BiddingAgreements | undefined>(() => {
    if (!usesBiddingSystems(def)) return undefined;
    const styles = presence ? tableStyles(seatNames, (s) => presence[s] === 'bot', def.partnerships) : undefined;
    return { systems: ['sa', 'sa'], ...(styles ? { styles } : {}) };
  }, [def, presence, seatNames]);
  const seatStrategies = remoteSeatStrategies(seat, playerNames.length);
  const scores = match.cumulativeScores as readonly [number, number, number, number];
  const action = remoteActionState(hand, seat);
  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;
  const announcement = useTrickAnnouncer(hand, playerNames);
  const wide = useMediaQuery(WIDE_QUERY);

  // ─── Action handlers ─────────────────────────────────────────────────────
  const onBid = (bid: number, blind?: 'declare' | 'look') => {
    if (seat === null || hand.phase.kind !== 'bidding' || hand.phase.bidder !== seat) return;
    submitMove({ kind: 'bid', seat, bid, ...(blind ? { blind } : {}) } as Move);
  };
  const onCall = (call: Call) => {
    if (seat === null || hand.phase.kind !== 'auction' || hand.phase.toCall !== seat) return;
    submitMove({ kind: 'call', seat, call });
  };
  const onClaim = (claim: Claim) => {
    if (seat === null || action.isBriefing !== true) return;
    submitMove({ kind: 'claim', seat, ...claim });
  };
  const onSignal = (card: Card | null) => {
    if (seat === null || !action.isOurTurn) return;
    submitMove({ kind: 'signal', seat, card });
  };
  const onTrumpCall = (call: TrumpCall) => {
    if (seat === null || hand.phase.kind !== 'trumpSelection' || hand.phase.toAct !== seat) return;
    submitMove({ kind: 'trumpCall', seat, call });
  };
  const onChallenge = (target: SeatIndex, bid: number) => {
    if (seat === null || hand.phase.kind !== 'playing' || hand.phase.currentPlayer !== seat) return;
    submitMove({ kind: 'challenge', seat, target, bid });
  };
  const onPass = (cards: readonly Card[], premium?: Premium) => {
    if (seat === null || hand.phase.kind !== 'passing' || hand.phase.pass.selections[seat] !== null) {
      return;
    }
    submitMove({ kind: 'passSelect', seat, cards, ...(premium ? { premium } : {}) });
  };
  const onPlay = (card: Card, named?: Suit) => {
    if (seat === null || hand.phase.kind !== 'playing') return;
    // Bridge: the declarer also plays the dummy's turns. Submit for the seat on
    // turn (the card source); the server authorizes via controllerForSeat.
    const cp = hand.phase.currentPlayer;
    // Ask the def, never `contract.dummy` (Five Hundred names one with `noDummy`).
    const controller = def.controllerForSeat ? def.controllerForSeat(hand, cp) : cp;
    if (controller !== seat) return;
    submitMove({ kind: 'play', seat: cp, card, ...(named ? { named } : {}) });
  };
  // Nothing can be played while the socket is down, a move is unconfirmed,
  // the match is over or the finished trick is still on the felt.
  const tableFree = connected && !inFlight && !matchOver && !trickHoldActive;
  // The decision tray (3.1 redesign): on the felt at lg and above (inert while the
  // socket is down, as the dock's controls are), above the hand below it.
  // About to lead where a sealed bid may be called first (Under the Rose).
  const mayCall = seat !== null && tableFree && challengeOpen(def, hand, seat) !== null;
  const remotePickers = (
    <PhasePickers
      def={def}
      {...(agreements ? { agreements } : {})}
      confirm={tableHelp.confirm}
      hand={hand}
      viewerSeat={viewerSeat}
      playerNames={playerNames}
      bidding={action.isBidding}
      calling={action.isAuction}
      trumpCalling={action.isTrumpSelection}
      onBid={onBid}
      onCall={onCall}
      onTrumpCall={onTrumpCall}
      {...(def.coop ? { briefing: { live: action.isBriefing === true && tableFree, onClaim, onSignal } } : {})}
      {...(mayCall ? { challenge: { onChallenge } } : {})}
    />
  );
  const briefingOn = hand.phase.kind === 'briefing';
  const remoteDeciding =
    wide && !matchOver && (briefingOn || (seat !== null && !inFlight && (action.isBidding || action.isAuction || action.isTrumpSelection || mayCall)));

  return (
    <>
      <LiveAnnouncer message={announcement.text} nonce={announcement.seq} />
      <TableLayout
        table={
          <Table
            hand={hand}
            gameId={gameId}
            def={def}
            playerNames={playerNames}
            scores={scores}
            target={match.targetScore}
            tricksWon={tricksWonBySeat(hand)}
            handCounts={handCountsBySeat(hand)}
            lastTrick={lastTrick}
            resolvedTrick={trickHoldActive ? lastTrick : null}
            trickHoldActive={trickHoldActive}
            dealer={hand.dealer}
            bids={hand.bids}
            viewerSeat={viewerSeat}
            seats={seatStrategies}
            showAllHands={false}
            seatSpeech={[]}
            {...(presence ? { presence } : {})}
            dummyPlay={{ def, enabled: tableFree, onPlay }}
            density={tableHelp.density ?? 'play'}
            aids={showsAids(tableHelp.density)}
            turnTick={tableHelp.tick && seat !== null}
            {...(remoteDeciding
              ? {
                  decision: (
                    <div inert={connected ? undefined : true} aria-disabled={!connected} className={connected ? undefined : 'pointer-events-none opacity-60'}>
                      {remotePickers}
                    </div>
                  ),
                }
              : {})}
          />
        }
        dock={
          <>
      {/* Phase-action widgets for the seated viewer. */}
            {seat !== null && !matchOver && (
              <ActionDock
                def={def}
                hand={hand}
                viewerSeat={viewerSeat}
                playerNames={playerNames}
                // Take-backs: your own ask, or a friend's that waits on your answer.
                slip={
                  <RemoteTakeBack
                    status={takeBack}
                    seat={seat}
                    playerNames={playerNames}
                    live={connected}
                    onRequest={onRequestTakeBack}
                    onAnswer={onAnswerTakeBack}
                  />
                }
                status={
                  inFlight ? (
                    // E3: say where the move is. Queued = it never left this device and
                    // goes out on the reconnect (or not, if cancelled); otherwise it
                    // was sent and the server's answer is what we wait for.
                    <p
                      className="flex flex-wrap items-center justify-center gap-2 text-xs uppercase tracking-widest"
                      style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
                    >
                      {queued
                        ? 'will send when reconnected'
                        : connected
                          ? 'sent — waiting for the server…'
                          : 'sent — waiting for the connection to come back…'}
                      {queued && (
                        <button
                          type="button"
                          onClick={onCancelQueued}
                          className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
                          style={{ background: 'transparent', color: 'var(--t-text-muted)', borderColor: 'var(--t-border-mid)' }}
                        >
                          cancel
                        </button>
                      )}
                    </p>
                  ) : null
                }
                controls={inFlight || remoteDeciding ? null : remotePickers}
                handInTray={remoteDeciding && !inFlight}
                live={connected}
                passing={action.isPassing && !inFlight}
                onPass={onPass}
                canPlay={action.isPlaying && tableFree}
                onPlay={onPlay}
                {...(def.coop ? { onSignal } : {})}
                confirm={tableHelp.confirm}
                hint={tableHelp.density === 'expert' ? null : dimReason(def, hand, viewerSeat)}
              />
            )}
          </>
        }
        log={
          <Sidebar
            def={def}
            gameId={gameId}
            hand={hand}
            match={match}
            playerNames={playerNames}
            viewerSeat={viewerSeat}
            className="space-y-3"
            {...(agreements ? { agreements } : {})}
            aids={showsAids(tableHelp.density)}
          >
            {/* A table that plays other than the game's own rules says which, to every seat (from the match the server holds). */}
            {houseRuleNames(def, match.houseRules).length > 0 && (
              <div className="px-3 text-sm" aria-label="House rules at this table" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
                House rules: <span style={{ color: 'var(--t-text)' }}>{houseRuleNames(def, match.houseRules).join(' · ')}</span>
              </div>
            )}
          </Sidebar>
        }
      />
    </>
  );
}

// ─── Connection / waiting states ────────────────────────────────────────────

function WaitingPanel({
  connected,
  seat,
  role,
  remoteUrl,
  gameId,
  presence = null,
  seatNames = null,
  name = '',
  onChangeName,
  seating = null,
  onSit,
  onStart,
}: {
  readonly connected: boolean;
  readonly seat: SeatIndex | null;
  readonly role: RemoteRole;
  readonly remoteUrl: string;
  readonly gameId: GameId;
  /** Who is behind each seat, when the server has told us. */
  readonly presence?: SeatTuple<SeatPresence> | null;
  /** Their names, when the server has told us (R23). */
  readonly seatNames?: SeatNames | null;
  /** This player's name as saved in Settings; editable here while the table waits. */
  readonly name?: string;
  readonly onChangeName?: (name: string) => void;
  /** Chairs may still be changed (wire v14): the seats become a chooser with the deal under it. */
  readonly seating?: SeatingStatus | null;
  readonly onSit?: (seat: SeatIndex) => void;
  readonly onStart?: () => void;
}): JSX.Element {
  const [draftName, setDraftName] = useState(name);
  useEffect(() => setDraftName(name), [name]);
  // A three-player game leaves seat 3 empty for good: count and list only
  // the chairs in play.
  const tableDef = atSeats(GAME_CATALOG[gameId].def, seatsFromRoomUrl(remoteUrl));
  const inPlay = new Set<number>(playingSeats(tableDef));
  // The house rules the room was made with: what every seat is about to play.
  const rules = houseRuleNames(tableDef, decodeHouseRules(tableDef, rulesFromRoomUrl(remoteUrl)));
  const empty = presence === null ? null : presence.filter((p, i) => inPlay.has(i) && p === 'empty').length;
  const headline = !connected
    ? 'Connecting to the server…'
    : role === 'spectator' || seat === null
      ? 'Spectating — waiting for the match to begin.'
      : empty === null
        ? 'Waiting for the remaining seats…'
        : empty === 0
          ? seating !== null
            ? 'Everyone is here.'
            : 'Everyone is here. Dealing…'
          : `Waiting for ${empty === 1 ? 'one friend' : `${empty} friends`} to join`;
  // Invite links for THIS room: the bare remoteUrl (never the playerId'd
  // socket URL — that's this session's identity) wrapped in the app's own
  // address, so a friend who opens it lands at this table — at a seat, or
  // (the second link) watching. The invite carries the host's name so the
  // friend's join card can say who asked them.
  const canLink = remoteUrl !== '' && typeof window !== 'undefined';
  const from = sanitizeDisplayName(name) ?? undefined;
  const invite = canLink
    ? buildInviteLink(window.location.href, { wsUrl: remoteUrl, gameId, ...(from !== undefined ? { from } : {}) })
    : null;
  const watch = canLink
    ? buildInviteLink(window.location.href, { wsUrl: remoteUrl, gameId, role: 'spectator' })
    : null;
  const [renaming, setRenaming] = useState(false);
  const muted: React.CSSProperties = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' };
  return (
    <section
      className="rounded-sm p-6 text-sm"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
      }}
    >
      <p className="font-serif text-2xl italic" style={{ color: 'var(--t-gold-bright)' }}>
        {headline}
      </p>
      {rules.length > 0 && (
        <p className="mt-2 text-base font-semibold" aria-label="House rules at this table" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
          House rules: {rules.join(' · ')}
        </p>
      )}
      {remoteUrl === '' ? (
        <p className="mt-3 max-w-prose" style={{ color: 'var(--t-text-muted)' }}>
          No room URL set. Open Settings → Network to create a match (with bot
          seats, so you can play immediately) or paste a room URL,
          e.g. <Code>ws://127.0.0.1:8787/match/whist/test/ws</Code>.
        </p>
      ) : (
        <div className={seating !== null ? 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-10' : undefined}>
          {invite !== null && role === 'seated' && (
            <div className="mt-4 max-w-xl space-y-2">
              <p style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
                {empty === 0
                  ? 'Anyone else who opens the invite can watch.'
                  : seating !== null
                    ? 'Send this link to your friends. Each one who opens it takes an open chair, and anyone can change seats before the deal.'
                    : 'Send this link to your friends. Each one who opens it takes an empty seat; the cards are dealt as soon as every seat is filled.'}
              </p>
              {empty !== 0 && (
                <CopyButton
                  text={invite}
                  label="send the invite"
                  shareTitle="Join my Trystero table"
                  className="t-hover-fill min-h-12 w-full rounded-md border px-4 text-sm font-semibold uppercase tracking-widest"
                  style={{
                    background: 'var(--t-border-soft)',
                    color: 'var(--t-gold-bright)',
                    borderColor: 'var(--t-gold)',
                    fontFamily: 'Outfit, sans-serif',
                  }}
                />
              )}
              {isLocalOnlyOrigin(invite) && (
                <p className="text-xs" role="note" style={{ color: 'var(--t-rose, #c97070)' }}>
                  This link points at this computer ({new URL(invite).host}), so nobody else can open
                  it. Open Trystero from its public address, or your machine&apos;s network address,
                  to invite friends.
                </p>
              )}
            </div>
          )}
          {connected && presence !== null && seating !== null && seat !== null && role === 'seated' && onSit !== undefined && onStart !== undefined ? (
            <SeatChooser
              def={tableDef}
              seat={seat}
              presence={presence}
              seatNames={seatNames}
              botNames={botNamesFor(roomKey(remoteUrl))}
              seating={seating}
              onSit={onSit}
              onStart={onStart}
            />
          ) : connected && presence !== null && (
            <ul className="mt-4 max-w-xl divide-y rounded-sm border" aria-label="Seats" style={{ borderColor: 'var(--t-border-soft)' }}>
              {presence.map((p, i) => {
                if (!inPlay.has(i)) return null;
                const who =
                  i === seat
                    ? `You${from !== undefined ? ` (${from})` : ''}`
                    : (seatNames?.[i] ?? (p === 'bot' ? botNamesFor(roomKey(remoteUrl))[i]! : p === 'empty' ? 'Waiting for a friend…' : `Seat ${i + 1}`));
                const tag = p === 'bot' ? 'bot' : p === 'empty' ? 'open' : p === 'away' ? 'away' : 'here';
                return (
                  <li key={i} className="flex items-center justify-between px-3 py-2" style={{ borderColor: 'var(--t-border-soft)' }}>
                    <span style={{ color: p === 'empty' ? 'var(--t-text-muted)' : 'var(--t-text)', fontStyle: p === 'empty' ? 'italic' : 'normal' }}>
                      {who}
                    </span>
                    <span className="text-xs uppercase tracking-widest" style={muted}>
                      {tag}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {onChangeName !== undefined && role === 'seated' && (name === '' || renaming) && (
        <form
          className="mt-4 flex flex-wrap items-center gap-2"
          aria-label="Your name at this table"
          onSubmit={(e) => {
            e.preventDefault();
            onChangeName(draftName);
            setRenaming(false);
          }}
        >
          <label htmlFor="remote-name" className="text-xs uppercase tracking-widest" style={muted}>
            your name
          </label>
          <input
            id="remote-name"
            type="text"
            value={draftName}
            maxLength={64}
            autoComplete="nickname"
            placeholder={`Seat ${seat === null ? '?' : seat + 1}`}
            onChange={(e) => setDraftName(e.target.value)}
            className="min-h-11 rounded-sm border px-3 py-1 text-sm"
            style={{ background: 'var(--t-panel)', color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
          />
          <button
            type="submit"
            disabled={draftName === name}
            className="t-hover-outline min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest disabled:opacity-40"
            style={{ background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
          >
            {name === '' ? 'set name' : 'rename'}
          </button>
          {name === '' && (
            <span className="text-xs italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
              The others will see &quot;Seat N&quot; until you set one.
            </span>
          )}
        </form>
      )}
      {onChangeName !== undefined && role === 'seated' && name !== '' && !renaming && (
        <button
          type="button"
          onClick={() => setRenaming(true)}
          className="t-hover-text mt-3 min-h-11 text-xs uppercase tracking-widest"
          style={muted}
        >
          change your name
        </button>
      )}
      {invite !== null && (
        <details className="mt-4 max-w-xl">
          <summary className="cursor-pointer text-xs uppercase tracking-widest" style={{ ...muted, letterSpacing: '0.08em' }}>
            more: the links themselves
          </summary>
          <InviteRow invite={invite} label="Invite link" action="copy" />
          {watch !== null && <InviteRow invite={watch} label="Spectator link" action="copy watch link" />}
        </details>
      )}
    </section>
  );
}

/**
 * One shareable link: the field (always selectable, so a blocked clipboard
 * still leaves a way to copy it) and a button that opens the share sheet
 * where the device has one, else copies (E2, data/share.ts).
 */
function InviteRow({
  invite,
  label,
  action,
}: {
  readonly invite: string;
  readonly label: string;
  readonly action: string;
}): JSX.Element {
  return (
    <div className="mt-3 flex max-w-xl items-center gap-2">
      <input
        type="text"
        readOnly
        value={invite}
        onFocus={(e) => e.currentTarget.select()}
        aria-label={label}
        className="w-full min-w-0 rounded-sm border px-3 py-1.5 text-xs"
        style={{
          background: 'var(--t-panel)',
          color: 'var(--t-text)',
          borderColor: 'var(--t-border-mid)',
          fontFamily: 'JetBrains Mono, monospace',
        }}
      />
      <CopyButton
        text={invite}
        label={action}
        shareTitle="Join my Trystero table"
        className="min-h-11 whitespace-nowrap rounded-sm border px-3 py-1.5 text-xs uppercase tracking-widest"
        style={{
          background: 'transparent',
          color: 'var(--t-text-muted)',
          borderColor: 'var(--t-border-mid)',
          fontFamily: 'Outfit, sans-serif',
        }}
      />
    </div>
  );
}

function Diagnostics({
  copy,
  gameName,
  remoteUrl,
  playerId,
  status,
  connected,
  seat,
  stateVersion,
  handNumber,
  phase,
}: {
  readonly copy: () => string;
  readonly gameName: string;
  readonly remoteUrl: string;
  readonly playerId: string;
  readonly status: TransportStatus;
  readonly connected: boolean;
  readonly seat: SeatIndex | null;
  readonly stateVersion: number;
  readonly handNumber: number | null;
  readonly phase: string | null;
}): JSX.Element {
  return (
    <details className="mt-6">
      <summary
        className="cursor-pointer text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
      >
        connection details
      </summary>
      <section
        className="mt-2 rounded-sm p-4 text-sm"
        style={{
          background: 'var(--t-panel-soft)',
          border: '1px solid var(--t-border-soft)',
          fontFamily: 'JetBrains Mono, monospace',
        }}
      >
        <Row label="game" value={gameName} />
        <Row label="server" value={remoteUrl || '(unset — set it in Settings)'} />
        <Row label="player" value={playerTag(playerId)} />
        <Row label="transport" value={status} />
        <Row label="connected" value={connected ? 'yes' : 'no'} />
        <Row label="seat" value={seat === null ? '— (spectating / unseated)' : `seat ${seat + 1}`} />
        <Row label="stateVersion" value={String(stateVersion)} />
        <Row label="match.handNumber" value={handNumber === null ? '—' : String(handNumber)} />
        <Row label="hand.phase" value={phase ?? '—'} />
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <ReportButton
            diagnostics={copy}
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{ background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
          />
          <CopyButton
            text={copy}
            label="copy diagnostics"
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{ background: 'transparent', color: 'var(--t-text-muted)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
          />
        </div>
      </section>
    </details>
  );
}

// ─── Session controls ───────────────────────────────────────────────────────

/** A room's URL without its query (the player id, the bot count): the same string at every seat. */
const roomKey = (url: string): string => url.replace(/\?.*$/, '');

/**
 * First-connect attempts before the banner says the room may be gone (R6).
 * A purged room answers 404 at once, so the attempts come fast (250, 500,
 * 1000, 2000 ms backoffs: about four seconds); a slow network that will get
 * there in the end still shows "keep trying" and keeps going by itself.
 */
export const DEAD_ROOM_ATTEMPTS = 4;

const headerButtonStyle: React.CSSProperties = {
  background: 'transparent',
  color: 'var(--t-text-muted)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
};

/**
 * "Leave table" (a stand-in keeps the seat mid-match) and "End match", which
 * asks once inline before sending `abandon` — it ends the match for all four.
 */
function SessionActions({
  canAbandon,
  onAbandon,
  onLeave,
}: {
  readonly canAbandon: boolean;
  readonly onAbandon: () => boolean;
  readonly onLeave: () => void;
}): JSX.Element {
  const [confirming, setConfirming] = useState(false);
  if (confirming && canAbandon) {
    return (
      <span
        role="group"
        aria-label="Confirm ending the match"
        className="flex items-center gap-2 text-xs"
        style={{ color: 'var(--t-rose, #c97070)', fontFamily: 'Outfit, sans-serif' }}
      >
        End the match for everyone?
        <button
          type="button"
          onClick={() => {
            onAbandon();
            setConfirming(false);
          }}
          className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
          style={{ ...headerButtonStyle, color: 'var(--t-rose, #c97070)' }}
        >
          yes, end it
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
          style={headerButtonStyle}
        >
          keep playing
        </button>
      </span>
    );
  }
  return (
    <>
      {canAbandon && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
          style={headerButtonStyle}
        >
          end match
        </button>
      )}
      <button
        type="button"
        onClick={onLeave}
        className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
        style={headerButtonStyle}
      >
        leave table
      </button>
    </>
  );
}

/**
 * "Play again" after the match: create a fresh room on the same lobby (Settings,
 * else the Worker that served this room) with the same game and bot count, and
 * move this tab into it — its waiting panel carries the new invite to share.
 * The old room is released a minute after the match (MatchRoom), so its URL
 * hosts a new match too.
 */
function PlayAgain({
  lobbyUrl,
  remoteUrl,
  gameId,
  onChangeRoom,
}: {
  readonly lobbyUrl: string;
  readonly remoteUrl: string;
  readonly gameId: GameId;
  readonly onChangeRoom: (wsUrl: string) => void;
}): JSX.Element | null {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The player's own lobby setting, else the Worker that served this room,
  // else the build's built-in lobby.
  const lobby =
    lobbyUrl.trim() !== ''
      ? lobbyUrl
      : (lobbyBaseForRoom(remoteUrl) ?? (BUILT_IN_LOBBY_URL !== '' ? BUILT_IN_LOBBY_URL : null));
  if (lobby === null) return null;
  const again = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const { wsUrl } = await createRemoteMatch(lobby, gameId, botCountFromRoomUrl(remoteUrl), fetch, seatsFromRoomUrl(remoteUrl), rulesFromRoomUrl(remoteUrl));
      onChangeRoom(wsUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <span className="ml-3 inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void again()}
        className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
        style={{ ...headerButtonStyle, color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)' }}
      >
        {busy ? 'creating…' : 'play again'}
      </button>
      {error !== null && <span style={{ color: 'var(--t-rose, #c97070)' }}>{error}</span>}
    </span>
  );
}

// ─── Small presentational bits ──────────────────────────────────────────────

/**
 * Shown while the socket is down: after it had connected once
 * ("Reconnecting…"), while a first connect keeps failing ("Connecting…", from
 * the first retry on — a wrong or unreachable server address must not look
 * like a spinner), or after the transport has given up ("Connection lost").
 * Hidden while connected and before the first retry. The text is never the bare word "live" (the e2e spec matches
 * that on the pill). On 'error' (a finite `maxAttempts` only) the button's
 * `reconnectNow()` restarts the loop; on 'closed' (terminal — a mounted
 * session only gets there via `leave()`) there is nothing to press, so no
 * button.
 */
function ConnectionBanner({
  status,
  connected,
  attempt,
  superseded = false,
  unreachable = false,
  onReconnectNow,
  onGiveUp,
}: {
  readonly status: TransportStatus;
  readonly connected: boolean;
  readonly attempt: number;
  /** Another tab or app took this player's place; the transport stopped (R1). */
  readonly superseded?: boolean;
  /** The first connect keeps failing with no welcome ever: the room may be gone (R6). */
  readonly unreachable?: boolean;
  readonly onReconnectNow: () => void;
  /** Leave this room behind and go back to local play. */
  readonly onGiveUp?: () => void;
}): JSX.Element | null {
  if (connected) return null;
  // 'reconnecting' means the transport had connected once; 'connecting' with
  // a retry count means the first connect keeps failing.
  const trying = status === 'reconnecting' || (status === 'connecting' && attempt > 0);
  const lost = status === 'error' || status === 'closed';
  if (!trying && !lost) return null;
  const color = lost || unreachable ? 'var(--t-rose, #c97070)' : 'var(--t-gold-bright)';
  const label = superseded
    ? 'This table is open in another tab or app on this device.'
    : unreachable
      ? "This table isn't reachable. It may have ended, or the address may be wrong."
      : lost
        ? 'Connection lost'
        : `${status === 'reconnecting' ? 'Reconnecting' : 'Connecting'}… (attempt ${attempt})`;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm px-4 py-2 text-sm"
      style={{
        background: 'var(--t-panel-soft)',
        border: `1px solid ${color}`,
        color,
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.04em',
      }}
    >
      <span>{label}</span>
      <span className="flex flex-wrap items-center gap-2">
        {status !== 'closed' && (
          <button
            type="button"
            onClick={onReconnectNow}
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{
              background: 'transparent',
              color: 'var(--t-text-muted)',
              borderColor: 'var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
            }}
          >
            {superseded ? 'Take over here' : unreachable ? 'Keep trying' : 'Reconnect now'}
          </button>
        )}
        {unreachable && onGiveUp && (
          <button
            type="button"
            onClick={onGiveUp}
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{
              background: 'transparent',
              color: 'var(--t-gold-bright)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
            }}
          >
            Start a new table
          </button>
        )}
      </span>
    </div>
  );
}

function StatusPill({
  status,
  connected,
}: {
  readonly status: TransportStatus;
  readonly connected: boolean;
}): JSX.Element {
  const color = connected
    ? 'var(--t-emerald, #6bbf8a)'
    : status === 'reconnecting' || status === 'connecting'
      ? 'var(--t-gold-mid)'
      : 'var(--t-rose, #c97070)';
  const label = connected ? 'live' : status;
  return (
    <span
      className="flex items-center gap-1.5 text-xs uppercase tracking-widest"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
    >
      <span
        aria-hidden
        style={{ width: 8, height: 8, borderRadius: '50%', background: color, display: 'inline-block' }}
      />
      {/* Live, a phone shows the light alone; any other state is said in words. */}
      <span className={connected ? 't-hide-phone' : undefined}>{label}</span>
    </span>
  );
}

function Code({ children }: { readonly children: React.ReactNode }): JSX.Element {
  return <code style={{ fontFamily: 'JetBrains Mono, monospace' }}>{children}</code>;
}

function Row({
  label,
  value,
  color,
}: {
  readonly label: string;
  readonly value: string;
  readonly color?: string;
}): JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span style={{ color: 'var(--t-text-muted)', letterSpacing: '0.06em' }}>{label}</span>
      <span style={{ color: color ?? 'var(--t-text)' }}>{value}</span>
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** The end-of-match line, naming seats the way the table does (a set name, else "Seat n"). */
function describeMatchEnd(
  end: RemoteMatchEnd | null,
  winners: readonly SeatIndex[] | null,
  seat: SeatIndex | null,
  names: readonly [string, string, string, string],
): string {
  if (end?.reason === 'abandoned') {
    if (end.abandonedBy === null) return 'Match ended early.';
    if (end.abandonedBy === seat) return 'You ended the match.';
    return `Match ended early by ${names[end.abandonedBy]}.`;
  }
  return `Match over — ${describeWinners(winners, seat, names)}.`;
}

function describeWinners(
  winners: readonly SeatIndex[] | null,
  seat: SeatIndex | null,
  names: readonly [string, string, string, string],
): string {
  if (winners === null || winners.length === 0) return 'no winner';
  if (seat !== null && winners.includes(seat)) return 'you win';
  const label = (s: SeatIndex): string => names[s];
  if (winners.length === 1) return `${label(winners[0]!)} wins`;
  return `${winners.map(label).join(' & ')} win`;
}
