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

import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import type { AddressInfo } from 'node:net';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { InProcessServer } from '../InProcessServer.js';
import type { ServerOptions, TraceEvent } from '../InProcessServer.js';
import { decodeClient, encodeServer } from '../../wire/serialize.js';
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
  /** Optional hook for transport-level logging. */
  readonly onSocketEvent?: (event: WsTraceEvent) => void;
}

export type WsTraceEvent =
  | { readonly kind: 'open'; readonly remote: string }
  | { readonly kind: 'close'; readonly remote: string; readonly code: number; readonly reason: string }
  | { readonly kind: 'bind'; readonly remote: string; readonly playerId: PlayerId }
  | { readonly kind: 'rx-error'; readonly remote: string; readonly code: string; readonly message: string }
  | { readonly kind: 'tx-error'; readonly remote: string; readonly playerId: PlayerId | null; readonly message: string };

const DEFAULT_MAX_PAYLOAD = 64 * 1024;

export class WsServer {
  private readonly wss: WebSocketServer;
  private readonly server: InProcessServer;
  private readonly socketsByPlayer = new Map<PlayerId, WebSocket>();
  private readonly playerBySocket = new WeakMap<WebSocket, PlayerId>();

  constructor(private readonly opts: WsServerOptions) {
    const { def, rng, targetScore, onTrace, ...transport } = opts;
    const serverOpts: ServerOptions = {
      def,
      rng,
      ...(targetScore !== undefined ? { targetScore } : {}),
      ...(onTrace !== undefined ? { onTrace } : {}),
    };
    this.server = new InProcessServer(serverOpts);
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
  }

  /** Resolves once the WS server is ready to accept connections. */
  async listening(): Promise<{ port: number; host: string }> {
    if (this.wss.address() === null) {
      await new Promise<void>((resolve) => this.wss.once('listening', () => resolve()));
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

    sock.on('message', (data, isBinary) => {
      if (isBinary) {
        this.opts.onSocketEvent?.({ kind: 'rx-error', remote, code: 'binary-frame', message: 'binary frames are not supported' });
        sock.close(1003, 'binary frames not supported');
        return;
      }
      const raw = data.toString('utf-8');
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

    if (known === undefined) {
      // First identifying message: bind socket → playerId and wire up the
      // server sink for this id. If a different socket was previously
      // sinking to this playerId (e.g. a stale tab), evict it first so the
      // new socket receives subsequent pushes.
      const previous = this.socketsByPlayer.get(msg.playerId);
      if (previous !== undefined && previous !== sock) {
        previous.close(4000, 'superseded by reconnect');
      }
      this.playerBySocket.set(sock, msg.playerId);
      this.socketsByPlayer.set(msg.playerId, sock);
      this.server.connect(msg.playerId, (serverMsg: ServerMessage) =>
        this.safeSend(sock, msg.playerId, serverMsg),
      );
      this.opts.onSocketEvent?.({ kind: 'bind', remote, playerId: msg.playerId });
    }
    this.server.handle(msg);
  }

  private safeSend(sock: WebSocket, playerId: PlayerId | null, msg: ServerMessage): void {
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
