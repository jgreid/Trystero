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
//
// Reconnect: every transport 'open' after a welcome re-handshakes by role — a
// seated client sends `rejoin` (the server keeps its seat binding across a
// drop), a spectator re-sends `spectate` (the server drops a spectator's
// subscription on disconnect, so `rejoin` would bounce). A `rejoin-failed` or
// `unknown-player` reply means the server has no session for us on this
// connection: the handshake refs and the rendered board are reset together
// and the initial join/spectate goes out again, so a client is never stranded
// and nothing can be submitted against the forgotten server. At most one move
// submitted while disconnected is queued and resolved ONLY at the next
// welcome — flushed when the server's stateVersion still matches, discarded
// as stale otherwise; no timer ever clears it (`cancelPending()` is the only
// explicit cancel).
//
// Simultaneous Hearts passes (B8): the server serialises pass commits with
// exact optimistic concurrency, so when two humans pass at once the second
// pass bounces `stale-state` against the first one's commit. That is not the
// player's mistake: if the latest push still shows our selection awaiting, the
// hook resubmits the same cards against the current version and never reports
// the error. At most three resubmits per pass — only three other seats can
// commit ahead of us.
//
// Match end (wire v3): the `matchOver` message says why (`complete` or
// `abandoned`, with the seat that abandoned) and is exposed as `matchEnd`.
// Once it has arrived there is nothing left to resume, so a later drop — the
// Worker releases a finished room a minute after its end — closes the
// transport instead of reconnecting: a reconnect would land in a fresh match
// at the same URL and pull the viewer off the result screen.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  HandState,
  MatchState,
  Move,
  SeatIndex,
  SeatTuple,
} from '../../core/types.js';
import type {
  AnyView,
  ClientMessage,
  ClientMove,
  MatchEndReason,
  MatchView,
  PlayerId,
  SeatNames,
  TakeBackStatus,
  SeatingStatus,
  SeatPresence,
  ServerMessage,
} from '../../wire/types.js';
import { WIRE_VERSION } from '../../wire/types.js';
import {
  isSeatedView,
  isSpectatorView,
  reconstructStateFromPlayerView,
  reconstructStateFromSpectatorView,
} from '../../wire/reconstruct.js';
import { SUPERSEDED_CLOSE_CODE, type RemoteTransport, type TransportStatus } from '../data/remoteTransport.js';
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

/** How the match ended, from the server's `matchOver`. */
export interface RemoteMatchEnd {
  readonly reason: MatchEndReason;
  /** The seat whose player abandoned the match (`reason: 'abandoned'`). */
  readonly abandonedBy: SeatIndex | null;
  readonly winners: readonly SeatIndex[];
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
  /** Reconnect attempt in progress (transport `attempt`); 0 while connected or before the first drop. */
  readonly reconnectAttempt: number;
  /**
   * Another connection took this player's place (a second tab, an invite
   * reopened from a messaging app) and the transport stopped rather than
   * fight it (R1). `reconnectNow()` takes the seat back on purpose.
   */
  readonly superseded: boolean;
  /**
   * Who is behind each seat (connected / away / bot / empty), from the
   * latest welcome or push; null before the welcome or from a server that
   * predates the field. Applied the moment it arrives, even during a trick
   * hold — it is not game state.
   */
  readonly presence: SeatTuple<SeatPresence> | null;
  /** Per-seat display names from the latest push (R23), null before the first welcome. */
  readonly seatNames: SeatNames | null;
  /** Take-back status from the latest push (wire v8); null between hands or before the welcome. */
  readonly takeBack: TakeBackStatus | null;
  /** Chairs may still be changed (wire v14): present before the first deal at a server that allows it. */
  readonly seating: SeatingStatus | null;
  /** Set once the server's `matchOver` arrives (replayed on a rejoin). */
  readonly matchEnd: RemoteMatchEnd | null;
  /**
   * True while a move submitted with the socket down waits for the reconnect
   * (resolved by the next welcome, or `cancelPending()`).
   */
  readonly queued: boolean;
  /** Submit a move. False if not connected, not our turn, or no view yet. */
  submit(move: Move): boolean;
  /**
   * Release the optimistic-concurrency latch when a submitted move goes
   * unacknowledged (e.g. a UI timeout), so subsequent submits aren't refused
   * against the unchanged stateVersion.
   */
  cancelPending(): void;
  /**
   * Send a leave message and close the transport. Mid-match the server keeps
   * the seat and a stand-in plays it; before the deal or after the match the
   * seat is freed.
   */
  leave(): void;
  /** End the match for everyone (wire v3 `abandon`). False if not seated or not connected. */
  abandon(): boolean;
  /** Ask the table to take back your last move (wire v8). False if not seated or not connected. */
  requestTakeBack(): boolean;
  /** Accept or refuse the pending take-back (wire v8). False if not seated or not connected. */
  answerTakeBack(accept: boolean): boolean;
  /** Take another chair before the first deal (wire v14); false when it could not be sent. */
  sit(seat: SeatIndex): boolean;
  /** Deal the first hand (wire v14): a full table, or one whose open chairs the host fills with bots. */
  start(): boolean;
  /** Skip the current backoff and try to reconnect now (no-op on transports without it). */
  reconnectNow(): void;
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
  const [reconnectAttempt, setReconnectAttempt] = useState(transport.attempt ?? 0);
  const [superseded, setSuperseded] = useState(false);
  const [presence, setPresence] = useState<SeatTuple<SeatPresence> | null>(null);
  const [seatNames, setSeatNames] = useState<SeatNames | null>(null);
  const [takeBack, setTakeBack] = useState<TakeBackStatus | null>(null);
  const [seating, setSeating] = useState<SeatingStatus | null>(null);
  const [matchEnd, setMatchEnd] = useState<RemoteMatchEnd | null>(null);
  // Mirror for the status listener: after the match there is nothing to resume.
  const matchEndedRef = useRef(false);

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
  // Mirror of "a move is queued" for the UI (E3: "will send when reconnected").
  const [queued, setQueued] = useState(false);
  const setPending = (m: ClientMove | null): void => {
    pendingMoveRef.current = m;
    setQueued(m !== null);
  };
  // The last move sent (for B8's pass resubmit) and the latest view the server
  // pushed — even one the trick hold is still buffering.
  const lastMoveRef = useRef<ClientMove | null>(null);
  const passRetriesRef = useRef(0);
  const latestViewRef = useRef<AnyView | null>(null);
  // The rejoin-failed / unknown-player fallback fires at most once per
  // connection (re-armed on every 'open' and every welcome). Against the
  // reference servers no loop is possible; this guards any transport whose
  // identity check answers the fallback's own `join` with `unknown-player`.
  const fallbackArmedRef = useRef(true);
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
    //
    const clearHold = (): void => {
      if (holdTimerRef.current !== null) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      bufferedStateRef.current = null;
      setTrickHoldActive(false);
    };

    // The one place that forgets a server: on a transport swap and on
    // rejoin-failed / unknown-player. It clears the handshake refs AND the
    // rendered state together: leaving the view populated kept the OLD
    // server's board on screen (and `submit()` past its seat/view checks)
    // while the new handshake was in flight — a move made then was queued
    // with the old server's stateVersion and could auto-flush against the
    // new server on a coincidental version match.
    const resetHandshake = (): void => {
      welcomedRef.current = false;
      // The server clears its seq cursor on (re)join routing, so restarting
      // at 0 is safe.
      seqRef.current = 0;
      stateVersionRef.current = 0;
      lastSentVersionRef.current = 0;
      // A queued move built on the old server's version must never auto-flush
      // on a coincidental match against a fresh table.
      setPending(null);
      lastMoveRef.current = null;
      latestViewRef.current = null;
      setConnected(false);
      setView(null);
      setMatchView(null);
      setSeat(null);
      setStateVersion(0);
      setPresence(null);
      setMatchEnd(null);
      matchEndedRef.current = false;
      clearHold();
      shownTricksRef.current = 0;
    };
    resetHandshake();
    // The useState initial values were captured at the first render; a NEW
    // transport prop starts at 'idle' / 0.
    setStatus(transport.status);
    setReconnectAttempt(transport.attempt ?? 0);
    setSuperseded(false);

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

    // B8: a pass that lost the race to another seat's commit goes again,
    // unchanged, against the version that commit produced — if the server
    // still shows our selection awaiting. Returns true when it did.
    const resubmitStalePass = (seq: number | undefined): boolean => {
      const last = lastMoveRef.current;
      const latest = latestViewRef.current;
      if (last === null || seq !== last.seq || last.move.kind !== 'passSelect') return false;
      if (latest === null || !isSeatedView(latest) || latest.phase.kind !== 'passing') return false;
      if (latest.phase.selections[latest.seat].state !== 'awaiting') return false;
      if (stateVersionRef.current === last.basedOnStateVersion) return false; // nothing newer to build on
      if (passRetriesRef.current >= 3) return false;
      passRetriesRef.current += 1;
      const retry: ClientMove = {
        ...last,
        seq: seqRef.current++,
        basedOnStateVersion: stateVersionRef.current,
      };
      try {
        transport.send(retry);
      } catch {
        return false;
      }
      lastMoveRef.current = retry;
      lastSentVersionRef.current = retry.basedOnStateVersion;
      return true;
    };

    const offMsg = transport.onMessage((msg) => {
      onMessageRef.current?.(msg);
      switch (msg.kind) {
        case 'welcome':
          welcomedRef.current = true;
          fallbackArmedRef.current = true;
          // A (re)handshake is a fresh authoritative snapshot: drop any hold.
          clearHold();
          shownTricksRef.current = completedTrickCount(msg.view);
          setSeat(msg.seat);
          setMatchView(msg.match);
          setView(msg.view);
          setStateVersion(msg.stateVersion);
          setPresence(msg.presence ?? null);
          setSeatNames(msg.seatNames ?? null);
          setTakeBack(msg.takeBack ?? null);
          setSeating(msg.seating ?? null);
          stateVersionRef.current = msg.stateVersion;
          latestViewRef.current = msg.view;
          setConnected(true);
          // The queued-move contract: the queue is resolved ONLY here. Equal
          // stateVersion means the server never applied our original send
          // (the transport dropped first, or the send went into a dead
          // socket) → flush it. Otherwise the server's
          // state supersedes it and it is discarded as stale (RemoteApp's gate
          // clears because `stateVersion` changed). A send race re-queues it.
          // No timer ever clears the queue; `cancelPending()` is the only
          // explicit cancel, and RemoteApp's 5 s fallback only runs while
          // connected.
          {
            // A move that went out on a socket already dying (the server gone,
            // the close not yet delivered: WebKit can take seconds to say so)
            // was never queued, and nothing answers it. It is unanswered if the
            // latch still holds its version; the same check as the queue's
            // decides below whether the server ever applied it.
            const unanswered =
              lastSentVersionRef.current !== 0 && lastMoveRef.current?.basedOnStateVersion === lastSentVersionRef.current
                ? lastMoveRef.current
                : null;
            lastSentVersionRef.current = 0;
            const pending = pendingMoveRef.current ?? unanswered;
            setPending(null);
            if (pending !== null && pending.basedOnStateVersion === msg.stateVersion) {
              try {
                transport.send(pending);
                lastSentVersionRef.current = pending.basedOnStateVersion;
              } catch {
                // Race with another close — let the next reconnect retry.
                setPending(pending);
              }
            }
          }
          return;
        case 'state':
          // Latest version the server has told us about (drives `rejoin`'s
          // lastStateVersion) — even when the render of it is held back.
          stateVersionRef.current = msg.stateVersion;
          latestViewRef.current = msg.view;
          // Presence is not game state: show "away" now, not after the hold.
          if (msg.presence !== undefined) setPresence(msg.presence);
          if (msg.seatNames !== undefined) setSeatNames(msg.seatNames);
          // Not game state either: a request to answer shows at once.
          setTakeBack(msg.takeBack ?? null);
          setSeating(msg.seating ?? null);
          applyState(msg);
          return;
        case 'matchOver':
          matchEndedRef.current = true;
          setMatchEnd({
            reason: msg.reason,
            abandonedBy: msg.abandonedBy ?? null,
            winners: msg.winners,
          });
          return;
        case 'error':
          if (msg.code === 'stale-state' && resubmitStalePass(msg.seq)) return;
          // A rejected move releases the optimistic-concurrency latch so the
          // player can correct and resubmit against the *same* stateVersion.
          // (A successful move self-heals: the server bumps stateVersion on
          // every applied move, so the latched version can never re-match —
          // but a rejection leaves stateVersion unchanged, which would
          // otherwise soft-lock submission at that version.) Gate on `seq`
          // so only move responses clear it, not handshake-level errors.
          if (msg.seq !== undefined) lastSentVersionRef.current = 0;
          // Surface first: with a synchronous transport the re-handshake below
          // delivers the next `welcome` INSIDE send(), and onMessage must clear
          // the banner AFTER onError set it.
          onErrorRef.current?.(msg);
          if (msg.code === 'rejoin-failed' || msg.code === 'unknown-player') {
            // The server has no session for us on this connection (spectator
            // subscription gone, seat released / fresh room, sink never
            // registered). Start over with the initial handshake for the
            // current role; a `join` for an id the server still has bound
            // routes to rejoin server-side, so nothing is lost when it does.
            // The board is cleared with the refs, so nothing can be submitted
            // against the forgotten server's version while the fallback
            // handshake is in flight; if that handshake is itself refused
            // (`table-full` — the seat went while we were away — or
            // `spectate-failed`) the WaitingPanel shows, not a dead board.
            // Once per connection: a second such error before the next 'open'
            // is not answered, so a server that rejects the fallback's own
            // handshake with the same code cannot make this loop.
            if (!fallbackArmedRef.current) return;
            fallbackArmedRef.current = false;
            resetHandshake();
            if (transport.status === 'open') {
              sendInitialHandshake(
                transport,
                roleRef.current,
                playerIdRef.current,
                displayNameRef.current,
              );
            }
          }
          return;
        case 'pong':
          return;
      }
    });
    const offStatus = transport.onStatusChange((s) => {
      setStatus(s);
      setReconnectAttempt(s === 'open' ? 0 : (transport.attempt ?? 0));
      setSuperseded(s === 'error' && transport.lastClose?.code === SUPERSEDED_CLOSE_CODE);
      if (s === 'open') fallbackArmedRef.current = true;
      if (s !== 'open') {
        // Anything that isn't 'open' invalidates the connected flag so
        // submit() routes to the pending-move queue instead of throwing.
        // Idempotent for the repeated 'reconnecting' notifications.
        setConnected(false);
        // A finished match has nothing to resume: stop here rather than
        // reconnect into whatever the room URL hosts next (see header).
        if (matchEndedRef.current && (s === 'reconnecting' || s === 'error')) transport.close();
        return;
      }
      if (welcomedRef.current && roleRef.current === 'seated') {
        // Reconnect with a seat binding the server keeps across a drop. The
        // server replies with a fresh welcome (resumed: true).
        try {
          transport.send({
            kind: 'rejoin',
            wireVersion: WIRE_VERSION,
            playerId: playerIdRef.current,
            lastStateVersion: stateVersionRef.current,
            ...(displayNameRef.current !== undefined ? { displayName: displayNameRef.current } : {}),
          });
        } catch {
          // Race with a close — the next 'open' retries.
        }
      } else {
        // First connection — or a spectator reopening: the server drops a
        // spectator's subscription on disconnect (InProcessServer.disconnect),
        // so `spectate` is the only handshake that re-attaches it; `rejoin`
        // would bounce as rejoin-failed.
        sendInitialHandshake(
          transport,
          roleRef.current,
          playerIdRef.current,
          displayNameRef.current,
        );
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
      lastMoveRef.current = msg;
      passRetriesRef.current = 0;
      if (!connected || transport.status !== 'open') {
        // Queue: replay on reconnect iff the server's stateVersion still
        // matches. Newest queued move wins.
        setPending(msg);
        return true;
      }
      try {
        transport.send(msg);
        return true;
      } catch {
        // Race: transport flipped to reconnecting between the status
        // check and send. Queue for the reconnect flush.
        setPending(msg);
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

  // Keepalive: the reference Worker closes a socket it has not heard from in
  // IDLE_TIMEOUT_MS (a tab that died without a close frame), so a long, quiet
  // human turn needs a heartbeat well inside that window. It is the constant
  // transport frame (D9), which the Worker answers without waking a
  // hibernated room; a transport without one falls back to the JSON `ping`.
  useEffect(() => {
    if (!connected) return;
    const beat = (): void => {
      if (transport.keepalive) transport.keepalive();
      else ping();
    };
    const id = setInterval(beat, REMOTE_KEEPALIVE_MS);
    return () => clearInterval(id);
  }, [connected, ping, transport]);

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

  const abandon = useCallback((): boolean => {
    if (seat === null || !connected || transport.status !== 'open') return false;
    try {
      transport.send({ kind: 'abandon', playerId });
      return true;
    } catch {
      return false;
    }
  }, [transport, playerId, seat, connected]);

  const sendSeated = useCallback(
    (msg: ClientMessage): boolean => {
      if (seat === null || !connected || transport.status !== 'open') return false;
      try {
        transport.send(msg);
        return true;
      } catch {
        return false;
      }
    },
    [transport, seat, connected],
  );
  const requestTakeBack = useCallback(
    (): boolean => sendSeated({ kind: 'takeBackRequest', playerId }),
    [sendSeated, playerId],
  );
  const answerTakeBack = useCallback(
    (accept: boolean): boolean => sendSeated({ kind: 'takeBackAnswer', playerId, accept }),
    [sendSeated, playerId],
  );
  const sit = useCallback((to: SeatIndex): boolean => sendSeated({ kind: 'sit', playerId, seat: to }), [sendSeated, playerId]);
  const start = useCallback((): boolean => sendSeated({ kind: 'start', playerId }), [sendSeated, playerId]);

  // Release the optimistic-concurrency latch (and drop any queued move) when a
  // submitted move goes unacknowledged. Without this, a UI fallback that
  // re-enables the action widgets on a timeout produces enabled-but-dead
  // controls: submit() keeps refusing because lastSentVersionRef still equals
  // the current stateVersion. Callers pair this with clearing their own gate.
  const cancelPending = useCallback(() => {
    lastSentVersionRef.current = 0;
    setPending(null);
  }, []);

  const reconnectNow = useCallback(() => {
    transport.reconnectNow?.();
  }, [transport]);

  return {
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
    takeBack,
    seating,
    matchEnd,
    queued,
    submit,
    cancelPending,
    leave,
    abandon,
    requestTakeBack,
    answerTakeBack,
    sit,
    start,
    reconnectNow,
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
    ...(v.houseRules ? { houseRules: v.houseRules } : {}),
  };
}
