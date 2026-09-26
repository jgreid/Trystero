// WebSocket transport for the Stage 3 in-process server.
//
// Wraps an InProcessServer with a `ws` WebSocketServer. Each connected
// socket becomes a wire-format peer:
//   - Inbound: socket text → decodeClient → server.handle.
//   - Outbound: server.connect(playerId, sink) where `sink` writes
//     encodeServer(msg) back over the socket.
//
// Socket → playerId binding is lazy: the first identifying client message
// (join / rejoin / spectate / move / ping / leave) names a playerId. We
// register the sink under that id and reject subsequent messages that
// claim a different playerId on the same socket.
//
// One WsServer hosts ONE match. For multi-match service, instantiate one
// WsServer per match (e.g. one Cloudflare Durable Object per match).

import { WebSocket, WebSocketServer } from 'ws';
import { clearInterval, setInterval } from 'node:timers';
import type { AddressInfo } from 'node:net';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { InProcessServer } from '../InProcessServer.js';
import type { ServerOptions, TraceEvent } from '../InProcessServer.js';
import { attachSeatSteward, type SeatStewardHandle } from '../seatSteward.js';
import type { BotStrategy } from '../../bots/types.js';
import { decodeClient, encodeServer, KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE } from '../../wire/serialize.js';
import type {
  ClientMessage,
  PlayerId,
  ServerMessage,
} from '../../wire/types.js';

export interface WsServerOptions extends ServerOptions {
  /** TCP port to listen on. Defaults to 0 (an arbitrary free port). */
  readonly port?: number;
  /** Host to bind. Defaults to '127.0.0.1'. */
  readonly host?: string;
  /**
   * Pre-existing HTTP server to attach to. If supplied, `port`/`host` are
   * ignored. Useful when serving HTTP + WS on the same port.
   */
  readonly httpServer?: HttpServer;
  /** Maximum incoming message bytes (frame). Defaults to 64KB. */
  readonly maxPayloadBytes?: number;
  /**
   * Outbound backpressure ceiling: a socket whose buffered bytes exceed this is
   * dropped rather than buffered unboundedly. Defaults to 8MB.
   */
  readonly maxBufferedBytes?: number;
  /**
   * Ping/idle-reap interval in ms. Each interval, sockets that haven't ponged
   * since the last tick are terminated (reaping half-open TCP connections that
   * would otherwise hold a seat binding forever). Defaults to 30s; 0 disables.
   */
  readonly heartbeatMs?: number;
  /** Optional hook for transport-level logging. */
  readonly onSocketEvent?: (event: WsTraceEvent) => void;
  /**
   * Absent-seat policy (src/server/seatSteward.ts): when set, a seated
   * player whose socket drops keeps the seat for this many ms, then a
   * stand-in bot takes it under the same playerId until the player returns.
   * Unset (the default) keeps the reference behaviour — the seat waits.
   */
  readonly awayGraceMs?: number;
  /** Stand-in policy for `awayGraceMs`; defaults to the Tactician. */
  readonly standInStrategy?: BotStrategy;
}

export type WsTraceEvent =
  | { readonly kind: 'open'; readonly remote: string }
  | { readonly kind: 'close'; readonly remote: string; readonly code: number; readonly reason: string }
  | { readonly kind: 'bind'; readonly remote: string; readonly playerId: PlayerId }
  | { readonly kind: 'rx-error'; readonly remote: string; readonly code: string; readonly message: string }
  | { readonly kind: 'tx-error'; readonly remote: string; readonly playerId: PlayerId | null; readonly message: string };

const DEFAULT_MAX_PAYLOAD = 64 * 1024;
const DEFAULT_MAX_BUFFERED = 8 * 1024 * 1024;
const DEFAULT_HEARTBEAT_MS = 30_000;

export class WsServer {
  private readonly wss: WebSocketServer;
  private readonly server: InProcessServer;
  private readonly socketsByPlayer = new Map<PlayerId, WebSocket>();
  private readonly playerBySocket = new WeakMap<WebSocket, PlayerId>();
  private readonly maxBufferedBytes: number;
  /** Sockets seen alive (ponged / connected) since the last heartbeat tick. */
  private readonly aliveSockets = new WeakSet<WebSocket>();
  private readonly heartbeat: ReturnType<typeof setInterval> | null = null;
  /** First fatal server error (e.g. EADDRINUSE at bind); listening() rejects with it. */
  private serverError: Error | null = null;
  private readonly steward: SeatStewardHandle | null = null;

  constructor(private readonly opts: WsServerOptions) {
    const { def, rng, targetScore, onTrace, ...transport } = opts;
    const serverOpts: ServerOptions = {
      def,
      rng,
      ...(targetScore !== undefined ? { targetScore } : {}),
      ...(onTrace !== undefined ? { onTrace } : {}),
    };
    this.server = new InProcessServer(serverOpts);
    if (transport.awayGraceMs !== undefined) {
      this.steward = attachSeatSteward(this.server, {
        def,
        awayGraceMs: transport.awayGraceMs,
        // The deal stream must not be consumed for this: a fixed seed keeps
        // deals identical with or without a steward.
        seed: 0x5eed,
        ...(transport.standInStrategy ? { strategy: transport.standInStrategy } : {}),
      });
    }
    this.maxBufferedBytes = transport.maxBufferedBytes ?? DEFAULT_MAX_BUFFERED;
    this.wss = transport.httpServer
      ? new WebSocketServer({
          server: transport.httpServer,
          maxPayload: transport.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD,
        })
      : new WebSocketServer({
          port: transport.port ?? 0,
          host: transport.host ?? '127.0.0.1',
          maxPayload: transport.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD,
        });
    this.wss.on('connection', this.onConnection);
    // Without an 'error' listener, a bind failure (EADDRINUSE etc.) is an
    // unhandled EventEmitter 'error' that tears down the whole Node process —
    // the exact class of crash the per-socket containment exists to prevent.
    // Record the first error so listening() rejects instead of hanging.
    this.wss.on('error', (err: Error) => {
      this.serverError ??= err;
      this.opts.onSocketEvent?.({
        kind: 'rx-error',
        remote: '?',
        code: 'server-error',
        message: err.message,
      });
    });

    const heartbeatMs = transport.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
    if (heartbeatMs > 0) {
      const timer = setInterval(() => this.reapAndPing(), heartbeatMs);
      // Don't let the heartbeat keep the Node process alive on its own.
      timer.unref?.();
      this.heartbeat = timer;
    }
  }

  /** Terminate sockets that haven't ponged since the last tick; ping the rest. */
  private reapAndPing(): void {
    for (const sock of this.wss.clients) {
      if (!this.aliveSockets.has(sock)) {
        sock.terminate();
        continue;
      }
      this.aliveSockets.delete(sock);
      try {
        sock.ping();
      } catch {
        /* socket already closing */
      }
    }
  }

  /**
   * Resolves once the WS server is ready to accept connections; rejects if
   * the server errored first (e.g. the port is already in use) — otherwise
   * callers awaiting a failed bind would deadlock.
   */
  async listening(): Promise<{ port: number; host: string }> {
    if (this.serverError !== null) throw this.serverError;
    if (this.wss.address() === null) {
      await new Promise<void>((resolve, reject) => {
        const onListening = (): void => {
          this.wss.off('error', onError);
          resolve();
        };
        const onError = (err: Error): void => {
          this.wss.off('listening', onListening);
          reject(err);
        };
        this.wss.once('listening', onListening);
        this.wss.once('error', onError);
      });
    }
    const addr = this.wss.address() as AddressInfo;
    return { port: addr.port, host: addr.address };
  }

  /** Underlying InProcessServer (for tests and demos). */
  inner(): InProcessServer {
    return this.server;
  }

  /**
   * Close all sockets and the listening server.
   * `wss.close()` waits for connected clients to finish closing, so we
   * fire the per-socket close frames and then await the single server
   * promise rather than tracking each socket individually.
   */
  async close(): Promise<void> {
    if (this.heartbeat !== null) clearInterval(this.heartbeat);
    this.steward?.stop();
    this.server.dispose();
    for (const sock of this.wss.clients) {
      sock.close(1001, 'server shutting down');
    }
    await new Promise<void>((resolve, reject) => {
      this.wss.close((err) => (err ? reject(err) : resolve()));
    });
  }

  // ─── Connection lifecycle ──────────────────────────────────────────────

  private readonly onConnection = (sock: WebSocket, req: IncomingMessage): void => {
    const remote = `${req.socket.remoteAddress ?? '?'}:${req.socket.remotePort ?? 0}`;
    this.opts.onSocketEvent?.({ kind: 'open', remote });

    // Heartbeat liveness: mark alive on connect and on every pong. The reaper
    // terminates sockets not seen alive since the previous tick.
    this.aliveSockets.add(sock);
    sock.on('pong', () => this.aliveSockets.add(sock));

    sock.on('message', (data, isBinary) => {
      if (isBinary) {
        this.opts.onSocketEvent?.({ kind: 'rx-error', remote, code: 'binary-frame', message: 'binary frames are not supported' });
        sock.close(1003, 'binary frames not supported');
        return;
      }
      const raw = data.toString('utf-8');
      // The constant transport keepalive (D9): answered here, never decoded.
      if (raw === KEEPALIVE_REQUEST) {
        this.aliveSockets.add(sock);
        if (sock.readyState === WebSocket.OPEN) sock.send(KEEPALIVE_RESPONSE);
        return;
      }
      const decoded = decodeClient(raw);
      if (!decoded.ok) {
        this.opts.onSocketEvent?.({ kind: 'rx-error', remote, code: decoded.code, message: decoded.message });
        // Send a wire-level error if it's a version mismatch (handshake);
        // for other malformed input we drop without explaining why.
        if (decoded.code === 'wire-version-mismatch') {
          this.safeSend(sock, null, {
            kind: 'error',
            code: 'wire-version-mismatch',
            message: decoded.message,
          });
        }
        return;
      }
      this.dispatch(sock, remote, decoded.value);
    });

    sock.on('close', (code, reasonBuf) => {
      const reason = reasonBuf.toString('utf-8');
      this.opts.onSocketEvent?.({ kind: 'close', remote, code, reason });
      const playerId = this.playerBySocket.get(sock);
      // Only release the server-side sink if THIS socket is still the
      // active sink for `playerId`. If a fresh socket has already
      // superseded us (see the supersede branch in `dispatch`), the
      // server.connect call there registered the new sink under this
      // playerId — calling disconnect now would wipe it.
      if (
        playerId !== undefined &&
        this.socketsByPlayer.get(playerId) === sock
      ) {
        // Treat socket-drop as transport disconnect, not a clean leave:
        // the seat binding survives so a `rejoin` can resume.
        this.server.disconnect(playerId);
        this.socketsByPlayer.delete(playerId);
        this.steward?.noteDisconnect(playerId);
      }
    });

    sock.on('error', () => {
      // 'close' will fire after 'error'; cleanup happens there.
    });
  };

  /** Route a decoded ClientMessage onto the in-process reducer. */
  private dispatch(sock: WebSocket, remote: string, msg: ClientMessage): void {
    // Reject playerId switching on a single socket.
    const known = this.playerBySocket.get(sock);
    if (known !== undefined && known !== msg.playerId) {
      this.safeSend(sock, known, {
        kind: 'error',
        code: 'unknown-player',
        message: `socket bound to ${known}; cannot send as ${msg.playerId}`,
      });
      return;
    }

    // (Re)register the sink on the first message from a socket AND on every
    // identifying message (join / rejoin / spectate). The latter is essential:
    // a `leave` drops the server-side sink, so a subsequent `join`/`rejoin` on
    // the SAME still-open socket must re-attach it — otherwise the player is
    // seated (or resumed) but permanently unreachable (welcome + all state
    // pushes silently dropped). InProcessServer.connect is a plain Map.set, so
    // re-registering the same socket is idempotent.
    const identifying = msg.kind === 'join' || msg.kind === 'rejoin' || msg.kind === 'spectate';
    if (known === undefined || identifying) {
      // If a different socket was previously sinking to this playerId (e.g. a
      // stale tab), evict it first so the new socket receives subsequent pushes.
      const previous = this.socketsByPlayer.get(msg.playerId);
      if (previous !== undefined && previous !== sock) {
        previous.close(4000, 'superseded by reconnect');
      }
      this.playerBySocket.set(sock, msg.playerId);
      this.socketsByPlayer.set(msg.playerId, sock);
      // A returning player cancels their grace / stands the stand-in down
      // before this socket becomes the sink.
      this.steward?.noteReconnect(msg.playerId);
      this.server.connect(msg.playerId, (serverMsg: ServerMessage) =>
        this.safeSend(sock, msg.playerId, serverMsg),
      );
      if (known === undefined) {
        this.opts.onSocketEvent?.({ kind: 'bind', remote, playerId: msg.playerId });
      }
    }

    // Contain a reducer throw to this socket. validateMove converts
    // InvalidMoveError into a wire error, but any OTHER engine throw (a scoring
    // / deal invariant during the hand-end transition) would otherwise escape
    // the 'message' handler and crash the whole process, dropping every match.
    try {
      this.server.handle(msg);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.opts.onSocketEvent?.({ kind: 'rx-error', remote, code: 'handle-threw', message });
      try {
        sock.close(1011, 'internal error');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    // A `leave` gave up this socket's claim on the id: the server dropped the
    // sink, and mid-match a stand-in may own it now. This socket's close must
    // not disconnect that sink; an identifying message re-registers it above.
    if (msg.kind === 'leave' && this.socketsByPlayer.get(msg.playerId) === sock) {
      this.socketsByPlayer.delete(msg.playerId);
    }
  }

  private safeSend(sock: WebSocket, playerId: PlayerId | null, msg: ServerMessage): void {
    // Backpressure guard: a client that stops draining its socket (paused tab,
    // throttled link) would otherwise let `bufferedAmount` grow without bound as
    // full state snapshots keep broadcasting — an OOM amplification, worst-case
    // multiplied across many spectators. Past the cap, drop the client. Closing
    // (rather than calling server.disconnect here) defers cleanup to the async
    // 'close' handler, avoiding re-entrant mutation of the server's sink map
    // mid-broadcast.
    if (sock.bufferedAmount > this.maxBufferedBytes) {
      this.opts.onSocketEvent?.({
        kind: 'tx-error',
        remote: '?',
        playerId,
        message: `backpressure: ${sock.bufferedAmount} bytes buffered, dropping client`,
      });
      try {
        sock.close(1013, 'backpressure');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    // A socket already closing (its 'close' handler releases the sink) can't
    // take a frame: `ws` would throw, and on shutdown every presence push the
    // closes provoke would land here as a spurious `tx-error`.
    if (sock.readyState !== WebSocket.OPEN) return;
    try {
      sock.send(encodeServer(msg));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'unknown send error';
      this.opts.onSocketEvent?.({ kind: 'tx-error', remote: '?', playerId, message });
    }
  }
}

// Re-export the InProcessServer trace event for transport consumers that
// want to wire both at once.
export type { TraceEvent };
