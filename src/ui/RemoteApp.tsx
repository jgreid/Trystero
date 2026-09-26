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
import {
  GAME_CATALOG,
  scoreboardKind,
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
import { isLocalOnlyOrigin } from './data/share.js';
import { CopyButton } from './components/CopyButton.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts.js';
import { botCountFromRoomUrl, createRemoteMatch, lobbyBaseForRoom } from './data/lobby.js';
import {
  handCountsBySeat,
  remoteActionState,
  remoteSeatNames,
  remoteSeatStrategies,
  tricksWonBySeat,
} from './data/remoteView.js';
import { passReceiver } from './data/seatPosition.js';
import { AuctionBox } from './components/AuctionBox.js';
import { AuctionLedger } from './components/AuctionLedger.js';
import { BidPicker } from './components/BidPicker.js';
import { DummyHand } from './components/DummyHand.js';
import { HandFan } from './components/HandFan.js';
import { HandSummaryModal } from './components/HandSummaryModal.js';
import { VulnerabilityBadge } from './components/VulnerabilityBadge.js';
import { LiveAnnouncer } from './components/LiveAnnouncer.js';
import { MatchBadge } from './components/MatchBadge.js';
import { PassPicker } from './components/PassPicker.js';
import { Table } from './components/Table.js';
import { TricksBoard } from './components/TricksBoard.js';
import { HeartsBoard, SuitPulse, SuitsBoard } from './components/scoreboards.js';
import type {
  Call,
  Card,
  CompletedTrick,
  GameDef,
  HandState,
  MatchState,
  Move,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import type { SeatPresence } from '../wire/types.js';
import type { RemoteMatchEnd } from './hooks/useRemoteMatch.js';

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
  const def = GAME_CATALOG[gameId].def;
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
  children,
}: {
  readonly gameName: string;
  readonly status: TransportStatus;
  readonly connected: boolean;
  readonly onSwitchToLocal: () => void;
  readonly onOpenSettings: () => void;
  /** Session controls (leave / end match) shown beside the status pill. */
  readonly actions?: React.ReactNode;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <div
      className="min-h-screen px-4 py-4 font-sans lg:px-6 lg:py-5"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      <header
        className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b pb-2"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h1 className="font-serif text-3xl italic" style={{ color: 'var(--t-gold-bright)' }}>
            Trystero · Remote
          </h1>
          <span
            className="text-xs uppercase tracking-widest"
            style={{ color: 'var(--t-text-muted)', letterSpacing: '0.2em' }}
          >
            · {gameName}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusPill status={status} connected={connected} />
          {actions}
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{
              background: 'transparent',
              color: 'var(--t-text-muted)',
              borderColor: 'var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
            }}
          >
            settings
          </button>
          <button
            type="button"
            onClick={onSwitchToLocal}
            className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
            style={{
              background: 'transparent',
              color: 'var(--t-text-muted)',
              borderColor: 'var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
            }}
          >
            back to local
          </button>
        </div>
      </header>
      {children}
    </div>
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
  const def = GAME_CATALOG[gameId].def;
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
    presence,
    matchEnd,
    queued,
    submit,
    cancelPending,
    reconnectNow,
    leave,
    abandon,
  } = useRemoteMatch({
    transport,
    playerId,
    role: settings.remoteRole,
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
    if (copy.action === 'reload') window.location.reload();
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
      room: settings.remoteUrl.replace(/\?.*$/, ''),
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
  const playerNames = remoteSeatNames(seat);

  return (
    <RemoteFrame
      gameName={def.name}
      status={status}
      connected={connected}
      onSwitchToLocal={onSwitchToLocal}
      onOpenSettings={onOpenSettings}
      actions={
        seat !== null ? (
          <SessionActions
            canAbandon={connected && !matchOver}
            onAbandon={abandon}
            onLeave={leaveTable}
          />
        ) : null
      }
    >
      {/* After the match the transport is closed on purpose (useRemoteMatch):
          no reconnect banner for a finished table. */}
      {!matchOver && (
        <ConnectionBanner
          status={status}
          connected={connected}
          attempt={reconnectAttempt}
          onReconnectNow={reconnectNow}
        />
      )}

      {matchOver && match !== null && (
        <Banner tone="gold">
          <span>{describeMatchEnd(matchEnd, match.winners, seat)}</span>
          {seat !== null && onChangeRoom && (
            <PlayAgain
              lobbyUrl={settings.lobbyUrl}
              remoteUrl={settings.remoteUrl}
              gameId={gameId}
              onChangeRoom={onChangeRoom}
            />
          )}
        </Banner>
      )}
      {settingsModal}
      {error !== null && !matchOver && (
        <Banner tone="rose">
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
        </Banner>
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
        />
      ) : (
        <WaitingPanel
          connected={connected}
          seat={seat}
          role={settings.remoteRole}
          remoteUrl={settings.remoteUrl}
          gameId={gameId}
          presence={presence}
        />
      )}

      {showSummary && hand !== null && hand.phase.kind === 'scoring' && summaryMatch !== null && (
        <HandSummaryModal
          gameId={gameId}
          result={hand.phase.result}
          match={summaryMatch}
          playerNames={playerNames}
          gameOver={matchOver}
          winnerSeats={summaryMatch.winners}
          continueLabel={matchOver ? 'Close' : 'Dismiss'}
          onContinue={() => setSummaryDismissedAt(stateVersion)}
        />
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
}: RemoteBoardProps): JSX.Element {
  const viewerSeat = (seat ?? 0) as SeatIndex;
  const playerNames = remoteSeatNames(seat);
  const seatStrategies = remoteSeatStrategies(seat);
  const tricksWon = tricksWonBySeat(hand);
  const handCounts = handCountsBySeat(hand);
  const scores = match.cumulativeScores as readonly [number, number, number, number];
  const board = scoreboardKind[gameId];
  const action = remoteActionState(hand, seat);

  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  // ─── ARIA live announcer: trick winners + phase transitions ──────────────
  const lastAnnouncedTrick = useRef(hand.completedTricks.length);
  const lastAnnouncedPhase = useRef(hand.phase.kind);
  const [announcement, setAnnouncementState] = useState({ text: '', seq: 0 });
  // Nonce so a repeated identical announcement still re-announces (see LiveAnnouncer).
  const setAnnouncement = (text: string) => setAnnouncementState((a) => ({ text, seq: a.seq + 1 }));
  useEffect(() => {
    if (hand.completedTricks.length > lastAnnouncedTrick.current) {
      lastAnnouncedTrick.current = hand.completedTricks.length;
      const winner = lastTrick?.winner;
      if (winner !== undefined) setAnnouncement(`${playerNames[winner]} wins the trick.`);
    } else if (hand.completedTricks.length < lastAnnouncedTrick.current) {
      // A fresh hand was dealt — reset the tracker.
      lastAnnouncedTrick.current = hand.completedTricks.length;
    }
    if (hand.phase.kind !== lastAnnouncedPhase.current) {
      lastAnnouncedPhase.current = hand.phase.kind;
      if (hand.phase.kind === 'bidding') setAnnouncement('Bidding phase.');
      else if (hand.phase.kind === 'auction') setAnnouncement('Auction phase.');
      else if (hand.phase.kind === 'passing') setAnnouncement('Passing phase.');
      else if (hand.phase.kind === 'scoring') setAnnouncement('Hand complete.');
    }
  }, [hand, lastTrick, playerNames]);

  // ─── Action handlers ─────────────────────────────────────────────────────
  const onBid = (bid: number) => {
    if (seat === null || hand.phase.kind !== 'bidding' || hand.phase.bidder !== seat) return;
    submitMove({ kind: 'bid', seat, bid } as Move);
  };
  const onCall = (call: Call) => {
    if (seat === null || hand.phase.kind !== 'auction' || hand.phase.toCall !== seat) return;
    submitMove({ kind: 'call', seat, call });
  };
  const onPass = (cards: readonly Card[]) => {
    if (seat === null || hand.phase.kind !== 'passing' || hand.phase.pass.selections[seat] !== null) {
      return;
    }
    submitMove({ kind: 'passSelect', seat, cards });
  };
  const onPlay = (card: Card) => {
    if (seat === null || hand.phase.kind !== 'playing') return;
    // Bridge: the declarer also plays the dummy's turns. Submit for the seat on
    // turn (the card source); the server authorizes via controllerForSeat.
    const cp = hand.phase.currentPlayer;
    const controller = hand.contract && cp === hand.contract.dummy ? hand.contract.declarer : cp;
    if (controller !== seat) return;
    submitMove({ kind: 'play', seat: cp, card });
  };

  const contract = hand.contract ?? null;
  const viewerIsDeclarer = contract != null && contract.declarer === viewerSeat;
  const dummyExposed = hand.phase.kind === 'playing' && hand.exposedSeat != null;
  const auctionCalls = hand.phase.kind === 'auction' ? hand.phase.calls : hand.auctionRecord ?? [];
  const showAuctionLedger =
    def.auction != null && (hand.phase.kind === 'auction' || auctionCalls.length > 0);
  const showHandFan =
    seat !== null &&
    (hand.phase.kind === 'playing' || hand.phase.kind === 'bidding' || hand.phase.kind === 'auction');

  return (
    <>
      <LiveAnnouncer message={announcement.text} nonce={announcement.seq} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_250px]">
        <main className="order-1">
          <Table
            hand={hand}
            gameId={gameId}
            playerNames={playerNames}
            scores={scores}
            tricksWon={tricksWon}
            handCounts={handCounts}
            lastTrick={lastTrick}
            resolvedTrick={trickHoldActive ? lastTrick : null}
            trickHoldActive={trickHoldActive}
            dealer={hand.dealer}
            bids={hand.bids}
            viewerSeat={viewerSeat}
            seats={seatStrategies}
            showAllHands={false}
            seatSpeech={[null, null, null, null]}
            {...(presence ? { presence } : {})}
          />
        </main>

        <aside className="order-2 space-y-3">
          {showAuctionLedger && (
            <AuctionLedger
              calls={auctionCalls}
              dealer={hand.dealer}
              viewerSeat={viewerSeat}
              playerNames={playerNames}
              contract={contract}
              toCall={hand.phase.kind === 'auction' ? hand.phase.toCall : null}
              complete={hand.phase.kind !== 'auction'}
            />
          )}
          {board === 'tricks' && (
            <TricksBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />
          )}
          {board === 'suits' && (
            <>
              <SuitsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />
              <SuitPulse state={hand} />
            </>
          )}
          {board === 'avoidance' && (
            <HeartsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />
          )}
          {hand.vulnerability && (
            <VulnerabilityBadge vulnerability={hand.vulnerability} viewerSeat={viewerSeat} />
          )}
          <MatchBadge
            handNumber={hand.handNumber}
            targetScore={match.targetScore}
            lowScoreWins={def.lowScoreWins}
            currentHandSize={def.handSize(hand.handNumber)}
            handSizeVaries={gameId === 'diminishingWhist'}
          />
        </aside>
      </div>

      {/* Phase-action widgets for the seated viewer. */}
      {seat !== null && !matchOver && (
        // `t-fan-dock`: sticky along the bottom edge below 768 px (theme.css).
        <div className="t-fan-dock mt-4 flex flex-col items-center gap-3">
          {inFlight ? (
            // E3: say where the move is. Queued = it never left this device and
            // goes out on the reconnect (or not, if cancelled); otherwise it
            // was sent and the server's answer is what we wait for.
            <p
              className="flex flex-wrap items-center justify-center gap-2 text-xs uppercase tracking-widest"
              style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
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
          ) : (
            // Kept mounted while the socket is down so a half-made choice (a
            // Hearts pass selection) survives a blip; `inert` makes the whole
            // dock non-interactive for mouse and keyboard, and the dimming
            // says why.
            <div
              inert={connected ? undefined : true}
              aria-disabled={!connected}
              className={connected ? undefined : 'pointer-events-none opacity-60'}
            >
              {action.isBidding && hand.phase.kind === 'bidding' && def.bidding && (
                <BidPicker
                  maxBid={def.bidding.maxBid(handCounts[viewerSeat])}
                  hookForbidden={hand.phase.hookForbidden}
                  onPick={onBid}
                  label={playerNames[viewerSeat] === 'You' ? 'your bid' : `${playerNames[viewerSeat]} bids`}
                />
              )}
              {action.isAuction && (
                <AuctionBox
                  def={def}
                  state={hand}
                  seat={viewerSeat}
                  onCall={onCall}
                  label={playerNames[viewerSeat] === 'You' ? 'your call' : `${playerNames[viewerSeat]} calls`}
                />
              )}
              {action.isPassing && (
                <PassPicker
                  def={def}
                  state={hand}
                  onCommit={onPass}
                  receiverName={passReceiverName(hand, playerNames, viewerSeat)}
                  viewerSeat={viewerSeat}
                />
              )}
            </div>
          )}
          {/* Bridge: the exposed dummy — face-up to all once the opening lead is
              made; interactive only for the declarer (HandFan further restricts
              to the dummy's turn). */}
          {dummyExposed && hand.exposedSeat != null && (
            <DummyHand
              def={def}
              state={hand}
              dummySeat={hand.exposedSeat}
              dummyName={playerNames[hand.exposedSeat]}
              enabled={viewerIsDeclarer && connected && !inFlight && !matchOver && !trickHoldActive}
              viewerIsDeclarer={viewerIsDeclarer}
              {...(contract ? { declarerName: playerNames[contract.declarer] } : {})}
              {...(viewerIsDeclarer ? { onPlay } : {})}
            />
          )}
          {showHandFan && (
            <HandFan
              def={def}
              state={hand}
              enabled={action.isPlaying && connected && !inFlight && !matchOver && !trickHoldActive}
              onPlay={onPlay}
              viewerSeat={viewerSeat}
            />
          )}
        </div>
      )}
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
}: {
  readonly connected: boolean;
  readonly seat: SeatIndex | null;
  readonly role: RemoteRole;
  readonly remoteUrl: string;
  readonly gameId: GameId;
  /** Who is behind each seat, when the server has told us. */
  readonly presence?: SeatTuple<SeatPresence> | null;
}): JSX.Element {
  const headline = !connected
    ? 'Connecting to the server…'
    : role === 'spectator' || seat === null
      ? 'Spectating — waiting for the match to begin.'
      : `Seated at seat ${seat + 1}. Waiting for the remaining seats…`;
  const seated = presence === null ? null : presence.filter((p) => p !== 'empty').length;
  // Invite links for THIS room: the bare remoteUrl (never the playerId'd
  // socket URL — that's this session's identity) wrapped in the app's own
  // address, so a friend who opens it lands at this table — at a seat, or
  // (the second link) watching.
  const canLink = remoteUrl !== '' && typeof window !== 'undefined';
  const invite = canLink ? buildInviteLink(window.location.href, { wsUrl: remoteUrl, gameId }) : null;
  const watch = canLink
    ? buildInviteLink(window.location.href, { wsUrl: remoteUrl, gameId, role: 'spectator' })
    : null;
  return (
    <section
      className="rounded-sm p-6 text-sm"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
      }}
    >
      <p className="font-serif text-xl italic" style={{ color: 'var(--t-gold-bright)' }}>
        {headline}
      </p>
      {connected && seated !== null && (
        <p
          className="mt-1 text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        >
          {seated} of 4 seated
        </p>
      )}
      {remoteUrl === '' ? (
        <p className="mt-3 max-w-prose" style={{ color: 'var(--t-text-fade)' }}>
          No room URL set. Open Settings → Network to create a match (with bot
          seats, so you can play immediately) or paste a room URL,
          e.g. <Code>ws://127.0.0.1:8787/match/whist/test/ws</Code>.
        </p>
      ) : (
        <>
          <p
            className="mt-3 max-w-prose text-sm italic"
            style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
          >
            The table deals once all four seats are filled. Rooms created with
            bot seats fill those automatically; share the invite link below to
            seat your friends at the rest.
          </p>
          {invite !== null && isLocalOnlyOrigin(invite) && (
            <p className="mt-3 max-w-prose text-xs" role="note" style={{ color: 'var(--t-rose, #c97070)' }}>
              These links point at this computer ({new URL(invite).host}), so nobody else can open
              them. Open Trystero from its public address, or your machine&apos;s network address,
              to invite friends.
            </p>
          )}
          {invite !== null && <InviteRow invite={invite} label="Invite link" action="share invite" />}
          {watch !== null && <InviteRow invite={watch} label="Spectator link" action="share watch link" />}
        </>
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
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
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
        <Row label="playerId" value={playerId} />
        <Row label="transport" value={status} />
        <Row label="connected" value={connected ? 'yes' : 'no'} />
        <Row label="seat" value={seat === null ? '— (spectating / unseated)' : `seat ${seat + 1}`} />
        <Row label="stateVersion" value={String(stateVersion)} />
        <Row label="match.handNumber" value={handNumber === null ? '—' : String(handNumber)} />
        <Row label="hand.phase" value={phase ?? '—'} />
        <div className="mt-2 flex justify-end">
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
      const { wsUrl } = await createRemoteMatch(lobby, gameId, botCountFromRoomUrl(remoteUrl));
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
  onReconnectNow,
}: {
  readonly status: TransportStatus;
  readonly connected: boolean;
  readonly attempt: number;
  readonly onReconnectNow: () => void;
}): JSX.Element | null {
  if (connected) return null;
  // 'reconnecting' means the transport had connected once; 'connecting' with
  // a retry count means the first connect keeps failing.
  const trying = status === 'reconnecting' || (status === 'connecting' && attempt > 0);
  const lost = status === 'error' || status === 'closed';
  if (!trying && !lost) return null;
  const color = lost ? 'var(--t-rose, #c97070)' : 'var(--t-gold-bright)';
  const label = lost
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
          Reconnect now
        </button>
      )}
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
      {label}
    </span>
  );
}

function Banner({
  tone,
  children,
}: {
  readonly tone: 'gold' | 'rose';
  readonly children: React.ReactNode;
}): JSX.Element {
  const color = tone === 'gold' ? 'var(--t-gold-bright)' : 'var(--t-rose, #c97070)';
  return (
    <div
      role="status"
      className="mb-4 rounded-sm px-4 py-2 text-sm"
      style={{
        background: 'var(--t-panel-soft)',
        border: `1px solid ${color}`,
        color,
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.04em',
      }}
    >
      {children}
    </div>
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
      <span style={{ color: 'var(--t-text-fade)', letterSpacing: '0.12em' }}>{label}</span>
      <span style={{ color: color ?? 'var(--t-text)' }}>{value}</span>
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
  viewer: SeatIndex,
): string {
  if (state.phase.kind !== 'passing') return '—';
  return names[passReceiver(viewer, state.phase.pass.direction)];
}

function describeMatchEnd(
  end: RemoteMatchEnd | null,
  winners: readonly SeatIndex[] | null,
  seat: SeatIndex | null,
): string {
  if (end?.reason === 'abandoned') {
    if (end.abandonedBy === null) return 'Match ended early.';
    if (end.abandonedBy === seat) return 'You ended the match.';
    return `Match ended early by Seat ${end.abandonedBy + 1}.`;
  }
  return `Match over — ${describeWinners(winners, seat)}.`;
}

function describeWinners(winners: readonly SeatIndex[] | null, seat: SeatIndex | null): string {
  if (winners === null || winners.length === 0) return 'no winner';
  if (seat !== null && winners.includes(seat)) return 'you win';
  const label = (s: SeatIndex): string => `Seat ${s + 1}`;
  if (winners.length === 1) return `${label(winners[0]!)} wins`;
  return `${winners.map(label).join(' & ')} win`;
}
