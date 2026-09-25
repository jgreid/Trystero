// useRemoteMatch — React bridge over a server-authoritative wire transport.
//
// Mirrors useMatch's surface so the same UI components consume both. Two
// kinds of operations differ from local mode:
//
//   - `submit(move)` sends a ClientMove and DOES NOT mutate state — the
//     authoritative state arrives back as a ServerState push and the hook
//     re-renders. Returns false if the transport isn't open or a move is
//     already in flight (the optimistic concurrency token would conflict).
//   - `advance` / `reset` are no-ops in remote mode: the server controls
//     hand transitions and match resets. The result still exposes them
//     for shape-compat; calling them is a debug-only signal.
//
// The bot driver is absent — bot policies run server-side. The trick-hold
// beat IS here, purely client-side: when a push lands with one more completed
// trick than the felt shows, the hook applies it (so the resolved trick is on
// the felt) and holds for `trickHoldMs`; pushes that arrive during the hold
// are buffered (newest wins, since only the newest can be acted on) and
// applied when the hold ends. Own moves are never delayed — only rendering.
//
// Spectator support: when the server welcomes us as a spectator (seat=null),
// `view` carries a SpectatorView. The `hand` projection still produces an
// engine-shaped HandState (with all-placeholder seat hands), so existing
// table rendering keeps working — it just can't surface a viewer hand.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  HandState,
  MatchState,
  Move,
  SeatIndex,
} from '../../core/types.js';
import type {
  AnyView,
  ClientMessage,
  ClientMove,
  MatchView,
  PlayerId,
  ServerMessage,
} from '../../wire/types.js';
import { WIRE_VERSION } from '../../wire/types.js';
import {
  isSeatedView,
  isSpectatorView,
  reconstructStateFromPlayerView,
  reconstructStateFromSpectatorView,
} from '../../wire/reconstruct.js';
import type { RemoteTransport, TransportStatus } from '../data/remoteTransport.js';
import type { RemoteRole } from '../data/persistence.js';

export type { RemoteRole };

type ServerState = Extract<ServerMessage, { kind: 'state' }>;

export interface UseRemoteMatchOptions {
  readonly transport: RemoteTransport;
  readonly playerId: PlayerId;
  readonly role: RemoteRole;
  readonly displayName?: string;
  /** Open + subscribe + handshake on mount. Defaults to true. */
  readonly autoConnect?: boolean;
  /** Called for every inbound server message — useful for tracing/UI badges. */
  readonly onMessage?: (msg: ServerMessage) => void;
  /** Called for every server error. */
  readonly onError?: (msg: Extract<ServerMessage, { kind: 'error' }>) => void;
  /**
   * How long a just-completed trick stays on the felt before the next push
   * is rendered. Defaults to the local engine's 1.4 s beat; 0 disables the
   * hold (tests, or a "fast" preference).
   */
  readonly trickHoldMs?: number;
}

export interface UseRemoteMatchResult {
  /** Server-authoritative match state (null until welcome arrives). */
  readonly match: MatchState | null;
  /** UI-shaped hand state reconstructed from the server view. */
  readonly hand: HandState | null;
  /** Our seat assignment, or null while spectating / pre-welcome. */
  readonly seat: SeatIndex | null;
  readonly status: TransportStatus;
  /** True when the server has acknowledged our handshake (welcome received). */
  readonly connected: boolean;
  /** Last seen server stateVersion (for diagnostics + optimistic concurrency). */
  readonly stateVersion: number;
  /**
   * True for `trickHoldMs` after a push that completed a trick. The felt keeps
   * the resolved trick up and the action widgets are disabled; the newest push
   * received meanwhile is applied when the hold ends.
   */
  readonly trickHoldActive: boolean;
  /** Submit a move. False if not connected, not our turn, or no view yet. */
  submit(move: Move): boolean;
  /**
   * Release the optimistic-concurrency latch when a submitted move goes
   * unacknowledged (e.g. a UI timeout), so subsequent submits aren't refused
   * against the unchanged stateVersion.
   */
  cancelPending(): void;
  /** Send a ping. Server replies with pong (caller can wire latency display). */
  ping(): void;
  /** Send a leave message and close the transport. */
  leave(): void;
}

const SCORING_PHASE_KIND = 'scoring' as const;

/** Keepalive ping cadence — well under the reference Worker's idle-eviction window. */
const REMOTE_KEEPALIVE_MS = 45_000;

/** Default trick-hold beat — mirrors useMatch's TRICK_HOLD_MS. */
const REMOTE_TRICK_HOLD_MS = 1400;

function completedTrickCount(view: AnyView | null): number {
  return view === null ? 0 : view.completedTricks.length;
}

export function useRemoteMatch(opts: UseRemoteMatchOptions): UseRemoteMatchResult {
  const {
    transport,
    playerId,
    role,
    displayName,
    autoConnect = true,
    onMessage,
    onError,
    trickHoldMs = REMOTE_TRICK_HOLD_MS,
  } = opts;

  const [status, setStatus] = useState<TransportStatus>(transport.status);
  const [matchView, setMatchView] = useState<MatchView | null>(null);
  const [view, setView] = useState<AnyView | null>(null);
  const [seat, setSeat] = useState<SeatIndex | null>(null);
  const [stateVersion, setStateVersion] = useState(0);
  const [connected, setConnected] = useState(false);
  const [trickHoldActive, setTrickHoldActive] = useState(false);

  const seqRef = useRef(0);
  const lastSentVersionRef = useRef(0);
  // Whether we've ever seen a `welcome`. Drives initial-handshake vs.
  // `rejoin` on every transport 'open' transition.
  const welcomedRef = useRef(false);
  // Last-known server stateVersion (mirror of state, but readable from
  // closures without re-binding the listener on every change).
  const stateVersionRef = useRef(0);
  // At most one in-flight move buffered while the transport is mid-reconnect.
  // On welcome, we replay it only if the server's stateVersion still matches
  // the move's `basedOnStateVersion` (i.e. the server never received the
  // original submit). Otherwise it's stale and we drop it.
  const pendingMoveRef = useRef<ClientMove | null>(null);
  // Trick-hold machinery. `shownTricksRef` is the completed-trick count of the
  // view currently rendered; a push that raises it starts a hold. While the
  // hold timer runs, `bufferedStateRef` keeps the newest push for when it ends.
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bufferedStateRef = useRef<ServerState | null>(null);
  const shownTricksRef = useRef(0);
  const trickHoldMsRef = useRef(trickHoldMs);
  trickHoldMsRef.current = trickHoldMs;

  // Stable refs to opts callbacks — listeners installed once at mount.
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  // Refs to the latest values of `role`, `playerId`, `displayName` so the
  // status listener (installed once per transport) can read current props
  // without resubscribing.
  const roleRef = useRef(role);
  roleRef.current = role;
  const playerIdRef = useRef(playerId);
  playerIdRef.current = playerId;
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;

  // Subscribe to inbound messages + transport status. The handlers use
  // refs above so updating onMessage/onError/role/playerId doesn't tear
  // down the subscription on every render.
  useEffect(() => {
    // A NEW transport instance is a fresh connection (RemoteApp rebuilds the
    // transport when settings.remoteUrl changes). Reset the handshake refs so the
    // new transport's first 'open' performs the initial join/spectate handshake
    // instead of taking the `welcomedRef` branch and sending `rejoin` to a server
    // that never welcomed this player (which replies `rejoin-failed` and leaves
    // the client stuck until a full page reload). Also drop any pending move and
    // the stale seq/version cursors so they start clean against the new server.
    welcomedRef.current = false;
    stateVersionRef.current = 0;
    lastSentVersionRef.current = 0;
    pendingMoveRef.current = null;
    seqRef.current = 0;
    setConnected(false);
    // Also clear the rendered view state. Leaving it populated kept the OLD
    // server's board on screen (and actionable) while the new connection
    // handshakes — a move clicked then would be queued with the old server's
    // stateVersion and could auto-flush against the new server if the
    // versions happened to coincide.
    setView(null);
    setMatchView(null);
    setSeat(null);
    setStateVersion(0);

    const clearHold = (): void => {
      if (holdTimerRef.current !== null) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      bufferedStateRef.current = null;
      setTrickHoldActive(false);
    };
    clearHold();
    shownTricksRef.current = 0;

    const applyState = (m: ServerState): void => {
      // A push whose completed-trick count exceeds what the felt shows just
      // resolved a trick: render it, then hold. A lower count is a fresh deal
      // (no hold). During a hold only the newest push is kept; it is applied —
      // and may itself start the next hold — when the timer fires.
      if (holdTimerRef.current !== null) {
        bufferedStateRef.current = m;
        return;
      }
      const incoming = completedTrickCount(m.view);
      const trickResolved = incoming > shownTricksRef.current;
      shownTricksRef.current = incoming;
      setMatchView(m.match);
      setView(m.view);
      setStateVersion(m.stateVersion);
      const holdMs = trickHoldMsRef.current;
      if (trickResolved && holdMs > 0) {
        setTrickHoldActive(true);
        holdTimerRef.current = setTimeout(() => {
          holdTimerRef.current = null;
          setTrickHoldActive(false);
          const buffered = bufferedStateRef.current;
          bufferedStateRef.current = null;
          if (buffered !== null) applyState(buffered);
        }, holdMs);
      }
    };

    const offMsg = transport.onMessage((msg) => {
      onMessageRef.current?.(msg);
      switch (msg.kind) {
        case 'welcome':
          welcomedRef.current = true;
          // A (re)handshake is a fresh authoritative snapshot: drop any hold.
          clearHold();
          shownTricksRef.current = completedTrickCount(msg.view);
          setSeat(msg.seat);
          setMatchView(msg.match);
          setView(msg.view);
          setStateVersion(msg.stateVersion);
          stateVersionRef.current = msg.stateVersion;
          lastSentVersionRef.current = 0;
          setConnected(true);
          // Flush a pending move iff still valid for this state. Equal
          // stateVersion means the server didn't apply our original send
          // (transport dropped first); a higher stateVersion means the
          // world advanced and the move is stale.
          {
            const pending = pendingMoveRef.current;
            pendingMoveRef.current = null;
            if (pending !== null && pending.basedOnStateVersion === msg.stateVersion) {
              try {
                transport.send(pending);
                lastSentVersionRef.current = pending.basedOnStateVersion;
              } catch {
                // Race with another close — let the next reconnect retry.
                pendingMoveRef.current = pending;
              }
            }
          }
          return;
        case 'state':
          // Latest version the server has told us about (drives `rejoin`'s
          // lastStateVersion) — even when the render of it is held back.
          stateVersionRef.current = msg.stateVersion;
          applyState(msg);
          return;
        case 'matchOver':
          // Server will follow up with state; nothing to do here unless we
          // want to render a transient overlay.
          return;
        case 'error':
          // A rejected move releases the optimistic-concurrency latch so the
          // player can correct and resubmit against the *same* stateVersion.
          // (A successful move self-heals: the server bumps stateVersion on
          // every applied move, so the latched version can never re-match —
          // but a rejection leaves stateVersion unchanged, which would
          // otherwise soft-lock submission at that version.) Gate on `seq`
          // so only move responses clear it, not handshake-level errors.
          if (msg.seq !== undefined) lastSentVersionRef.current = 0;
          onErrorRef.current?.(msg);
          return;
        case 'pong':
          return;
      }
    });
    const offStatus = transport.onStatusChange((s) => {
      setStatus(s);
      if (s === 'open') {
        if (welcomedRef.current) {
          // Reconnect: ask the server to resume the existing seat binding.
          // The server replies with a fresh welcome (resumed: true).
          try {
            transport.send({
              kind: 'rejoin',
              wireVersion: WIRE_VERSION,
              playerId: playerIdRef.current,
              lastStateVersion: stateVersionRef.current,
            });
          } catch {
            // Race with a close — the next reconnect cycle will retry.
          }
        } else {
          sendInitialHandshake(
            transport,
            roleRef.current,
            playerIdRef.current,
            displayNameRef.current,
          );
        }
      } else {
        // Anything that isn't 'open' invalidates the connected flag so
        // submit() routes to the pending-move queue instead of throwing.
        setConnected(false);
      }
    });
    return () => {
      offMsg();
      offStatus();
      clearHold();
    };
  }, [transport]);

  // Open the transport on mount. The status listener above handles every
  // handshake (initial + reconnect), so this effect is purely about
  // kicking off open(). In StrictMode + dev the effect mounts twice; the
  // transport's open()-while-open rejection is swallowed.
  useEffect(() => {
    if (!autoConnect) return;
    if (transport.status === 'open') {
      // Status listener won't fire — manually trigger initial handshake.
      // (Status didn't transition, so the onStatusChange branch above is
      // a no-op for this case.)
      sendInitialHandshake(transport, role, playerId, displayName);
      return;
    }
    transport.open().catch(() => {
      // Status callback fires with 'error' or 'reconnecting'.
    });
  }, [transport, role, playerId, displayName, autoConnect]);

  // Compute the engine-shape hand from whatever view we have. Memoized
  // so consumers' useMemo / useEffect deps don't churn on every render.
  const hand = useMemo<HandState | null>(() => {
    if (view === null) return null;
    if (isSeatedView(view)) return reconstructStateFromPlayerView(view);
    if (isSpectatorView(view)) return reconstructStateFromSpectatorView(view);
    return null;
  }, [view]);

  const match = useMemo<MatchState | null>(
    () => (matchView !== null ? toMatchState(matchView) : null),
    [matchView],
  );

  const submit = useCallback(
    (move: Move): boolean => {
      if (seat === null) return false;
      if (view === null || !isSeatedView(view)) return false;
      if (view.phase.kind === SCORING_PHASE_KIND) return false;
      // During a trick hold the rendered state may be behind a buffered push;
      // a move built on it would bounce as stale-state. The widgets are
      // disabled meanwhile; this is the belt to that suspender.
      if (trickHoldActive) return false;
      // Optimistic concurrency: refuse a second submit on the same
      // stateVersion until the server's reply lands.
      if (lastSentVersionRef.current === stateVersion) return false;
      const msg: ClientMove = {
        kind: 'move',
        playerId,
        seq: seqRef.current++,
        basedOnStateVersion: stateVersion,
        move,
      };
      lastSentVersionRef.current = stateVersion;
      if (!connected || transport.status !== 'open') {
        // Queue: replay on reconnect iff the server's stateVersion still
        // matches. Newest queued move wins.
        pendingMoveRef.current = msg;
        return true;
      }
      try {
        transport.send(msg);
        return true;
      } catch {
        // Race: transport flipped to reconnecting between the status
        // check and send. Queue for the reconnect flush.
        pendingMoveRef.current = msg;
        return true;
      }
    },
    [connected, transport, seat, view, stateVersion, playerId, trickHoldActive],
  );

  const ping = useCallback(() => {
    if (transport.status !== 'open') return;
    try {
      transport.send({ kind: 'ping', playerId, timestamp: Date.now() });
    } catch {
      /* swallow — same race as submit */
    }
  }, [transport, playerId]);

  // Keepalive: the reference Worker evicts a room after IDLE_TIMEOUT_MS of
  // inbound-message silence, which would otherwise kill a room during a long,
  // quiet human turn. A periodic `ping` (an application message, well under the
  // idle window) keeps the room's activity clock fresh. Harmless for the
  // in-process / WS server, which has no idle timeout.
  useEffect(() => {
    if (!connected) return;
    const id = setInterval(ping, REMOTE_KEEPALIVE_MS);
    return () => clearInterval(id);
  }, [connected, ping]);

  const leave = useCallback(() => {
    if (transport.status === 'open') {
      try {
        transport.send({ kind: 'leave', playerId });
      } catch {
        /* swallow */
      }
    }
    transport.close();
  }, [transport, playerId]);

  // Release the optimistic-concurrency latch (and drop any queued move) when a
  // submitted move goes unacknowledged. Without this, a UI fallback that
  // re-enables the action widgets on a timeout produces enabled-but-dead
  // controls: submit() keeps refusing because lastSentVersionRef still equals
  // the current stateVersion. Callers pair this with clearing their own gate.
  const cancelPending = useCallback(() => {
    lastSentVersionRef.current = 0;
    pendingMoveRef.current = null;
  }, []);

  return {
    match,
    hand,
    seat,
    status,
    connected,
    stateVersion,
    trickHoldActive,
    submit,
    cancelPending,
    ping,
    leave,
  };
}

function sendInitialHandshake(
  transport: RemoteTransport,
  role: RemoteRole,
  playerId: PlayerId,
  displayName: string | undefined,
): void {
  const base = { wireVersion: WIRE_VERSION, playerId } as const;
  const msg: ClientMessage =
    role === 'seated'
      ? {
          kind: 'join',
          ...base,
          ...(displayName !== undefined ? { displayName } : {}),
        }
      : {
          kind: 'spectate',
          ...base,
          ...(displayName !== undefined ? { displayName } : {}),
        };
  try {
    transport.send(msg);
  } catch {
    // The transport's open() promise resolved but a synchronous close
    // raced. The status callback has already fired.
  }
}

/**
 * Project a wire MatchView into an engine MatchState. The shape is
 * structurally identical today, but going through this conversion
 * guards against future drift.
 */
function toMatchState(v: MatchView): MatchState {
  return {
    defId: v.defId,
    targetScore: v.targetScore,
    cumulativeScores: v.cumulativeScores,
    handNumber: v.handNumber,
    dealer: v.dealer,
    winners: v.winners,
    ...(v.aux ? { aux: v.aux } : {}),
  };
}
