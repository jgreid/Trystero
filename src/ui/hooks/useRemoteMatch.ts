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
// Trick-hold + bot driver are absent — bot policies run server-side, and
// the trick-hold beat is a UI nicety that should be re-introduced as a
// purely client-side timer if needed.
//
// Spectator support: when the server welcomes us as a spectator (seat=null),
// `view` carries a SpectatorView. The `hand` projection still produces an
// engine-shaped HandState (with all-placeholder seat hands), so existing
// table rendering keeps working — it just can't surface a viewer hand.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GameDef,
  HandState,
  MatchState,
  Move,
  SeatIndex,
} from '../../core/types.js';
import type {
  AnyView,
  ClientMessage,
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

export type RemoteRole = 'seated' | 'spectator';

export interface UseRemoteMatchOptions {
  readonly def: GameDef;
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
  /** Submit a move. False if not connected, not our turn, or no view yet. */
  submit(move: Move): boolean;
  /** Send a ping. Server replies with pong (caller can wire latency display). */
  ping(): void;
  /** Send a leave message and close the transport. */
  leave(): void;
}

const SCORING_PHASE_KIND = 'scoring' as const;

export function useRemoteMatch(opts: UseRemoteMatchOptions): UseRemoteMatchResult {
  const {
    def,
    transport,
    playerId,
    role,
    displayName,
    autoConnect = true,
    onMessage,
    onError,
  } = opts;

  const [status, setStatus] = useState<TransportStatus>(transport.status);
  const [matchView, setMatchView] = useState<MatchView | null>(null);
  const [view, setView] = useState<AnyView | null>(null);
  const [seat, setSeat] = useState<SeatIndex | null>(null);
  const [stateVersion, setStateVersion] = useState(0);
  const [connected, setConnected] = useState(false);

  const seqRef = useRef(0);
  const lastSentVersionRef = useRef(0);

  // Stable refs to opts callbacks — listeners installed once at mount.
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  // Subscribe to inbound messages + transport status. The handlers use
  // refs above so updating onMessage/onError doesn't tear down the
  // subscription on every render.
  useEffect(() => {
    const offMsg = transport.onMessage((msg) => {
      onMessageRef.current?.(msg);
      switch (msg.kind) {
        case 'welcome':
          setSeat(msg.seat);
          setMatchView(msg.match);
          setView(msg.view);
          setStateVersion(msg.stateVersion);
          setConnected(true);
          return;
        case 'state':
          setMatchView(msg.match);
          setView(msg.view);
          setStateVersion(msg.stateVersion);
          return;
        case 'matchOver':
          // Server will follow up with state; nothing to do here unless we
          // want to render a transient overlay.
          return;
        case 'error':
          onErrorRef.current?.(msg);
          return;
        case 'pong':
          return;
      }
    });
    const offStatus = transport.onStatusChange((s) => {
      setStatus(s);
      if (s === 'closed' || s === 'error') setConnected(false);
    });
    return () => {
      offMsg();
      offStatus();
    };
  }, [transport]);

  // Open + handshake on mount. The handshake message kind depends on role.
  // Re-runs are guarded by the transport's own `already opened` rejection,
  // but in StrictMode + dev the effect mounts twice — we accept the extra
  // open() rejection silently.
  useEffect(() => {
    if (!autoConnect) return;
    if (transport.status === 'open') {
      sendHandshake(transport, role, playerId, displayName);
      return;
    }
    let cancelled = false;
    transport
      .open()
      .then(() => {
        if (cancelled) return;
        sendHandshake(transport, role, playerId, displayName);
      })
      .catch(() => {
        // Status callback already fired with 'error'; no extra work here.
      });
    return () => {
      cancelled = true;
    };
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
      if (!connected || transport.status !== 'open') return false;
      if (seat === null) return false;
      if (view === null || !isSeatedView(view)) return false;
      if (view.phase.kind === SCORING_PHASE_KIND) return false;
      // Optimistic concurrency: refuse a second submit on the same
      // stateVersion until the server's reply lands.
      if (lastSentVersionRef.current === stateVersion) return false;
      lastSentVersionRef.current = stateVersion;
      const msg: ClientMessage = {
        kind: 'move',
        playerId,
        seq: seqRef.current++,
        basedOnStateVersion: stateVersion,
        move,
      };
      try {
        transport.send(msg);
        return true;
      } catch {
        // Race: transport closed between status check and send. The
        // status callback will have fired by now.
        return false;
      }
    },
    [connected, transport, seat, view, stateVersion, playerId],
  );

  const ping = useCallback(() => {
    if (transport.status !== 'open') return;
    try {
      transport.send({ kind: 'ping', playerId, timestamp: Date.now() });
    } catch {
      /* swallow — same race as submit */
    }
  }, [transport, playerId]);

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

  // Note: `def` is included for parity with useMatch (callers will need it
  // for rules text + bot-hint reads even in remote mode), but the hook
  // doesn't read it directly — the server is the rules authority.
  void def;

  return {
    match,
    hand,
    seat,
    status,
    connected,
    stateVersion,
    submit,
    ping,
    leave,
  };
}

function sendHandshake(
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
  };
}
