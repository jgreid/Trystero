// Browser-side transport abstraction for the wire format.
//
// The hook (useRemoteMatch) doesn't care whether messages travel over
// WebSocket, an in-memory bridge, postMessage, or a SharedWorker — it
// only consumes this interface. That keeps the hook unit-testable
// (in-memory transport over InProcessServer) and lets a future
// WebTransport / WebRTC backend swap in without touching the hook.

import type { ClientMessage, ServerMessage } from '../../wire/types.js';
import { decodeServer, encodeClient } from '../../wire/serialize.js';

export type TransportStatus =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'closed'
  | 'error';

export interface RemoteTransport {
  /** Open the connection. Resolves when the transport is ready to send. */
  open(): Promise<void>;
  /** Send a message to the server. May throw if the transport isn't open. */
  send(msg: ClientMessage): void;
  /** Subscribe to inbound server messages. Returns an unsubscribe function. */
  onMessage(handler: (msg: ServerMessage) => void): () => void;
  /**
   * Subscribe to status transitions. Receives the new status; for `error`
   * an Error instance is also passed.
   */
  onStatusChange(handler: (status: TransportStatus, err?: Error) => void): () => void;
  /** Current transport status (synchronous read). */
  readonly status: TransportStatus;
  /** Tear down the connection. Idempotent. */
  close(): void;
}

export interface ReconnectConfig {
  /** Initial backoff in milliseconds. Doubles each failed attempt. */
  readonly initialDelayMs: number;
  /** Upper bound on backoff. Cap so retries don't drift toward minutes. */
  readonly maxDelayMs: number;
  /** Multiplicative jitter on each delay: actual = delay × (1 ± jitter). */
  readonly jitter: number;
  /**
   * Maximum reconnect attempts before giving up and emitting 'error'.
   * `Infinity` means retry forever (until the consumer calls close()).
   */
  readonly maxAttempts: number;
}

export const DEFAULT_RECONNECT_CONFIG: ReconnectConfig = {
  initialDelayMs: 250,
  maxDelayMs: 8000,
  jitter: 0.25,
  maxAttempts: 8,
};

/**
 * Return `url` with its `playerId` query param set to `playerId`.
 *
 * The reference Worker requires the playerId in the WebSocket URL: the lobby
 * rejects an upgrade without `?playerId=` (400), and the MatchRoom DO closes
 * any socket whose wire-body playerId differs from the URL's. The Node
 * WsServer binds playerId lazily from the message body and ignores the URL,
 * so the param is harmless there. An empty or unparseable `url` is returned
 * unchanged — the WebSocket constructor surfaces the real error.
 */
export function withPlayerId(url: string, playerId: string): string {
  if (url === '' || playerId === '') return url;
  try {
    const u = new URL(url);
    u.searchParams.set('playerId', playerId);
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * Browser WebSocket transport. Uses the wire format's serialize/decode
 * helpers so framing matches the server reference exactly.
 *
 * Lifecycle:
 *   - `open()` resolves on the first WS 'open' event.
 *   - On an unexpected close (the consumer did NOT call `close()`), the
 *     transport transitions to `'reconnecting'` and tries to reopen with
 *     exponential backoff. Each successful reconnect re-emits `'open'`,
 *     so consumers can re-handshake (the wire protocol's `rejoin` lives
 *     at a higher layer — that's the hook's job).
 *   - `close()` is terminal: the reconnect loop stops, the socket closes,
 *     and any subsequent `send()` throws.
 */
export class WebSocketRemoteTransport implements RemoteTransport {
  private ws: WebSocket | null = null;
  private currentStatus: TransportStatus = 'idle';
  private readonly messageHandlers = new Set<(msg: ServerMessage) => void>();
  private readonly statusHandlers = new Set<(s: TransportStatus, err?: Error) => void>();

  private readonly reconnect: ReconnectConfig;
  private intentionalClose = false;
  private hasConnectedOnce = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private openResolvers: { resolve: () => void; reject: (e: Error) => void } | null = null;

  constructor(
    private readonly url: string,
    reconnectOverrides?: Partial<ReconnectConfig>,
  ) {
    this.reconnect = { ...DEFAULT_RECONNECT_CONFIG, ...reconnectOverrides };
  }

  get status(): TransportStatus {
    return this.currentStatus;
  }

  open(): Promise<void> {
    if (this.intentionalClose) {
      return Promise.reject(new Error('transport closed by consumer'));
    }
    if (this.ws !== null && this.currentStatus === 'open') {
      return Promise.resolve();
    }
    if (this.openResolvers !== null) {
      return Promise.reject(new Error('transport already opening'));
    }
    return new Promise<void>((resolve, reject) => {
      this.openResolvers = { resolve, reject };
      this.attemptConnect();
    });
  }

  send(msg: ClientMessage): void {
    if (this.ws === null || this.currentStatus !== 'open') {
      throw new Error(`transport not open (status=${this.currentStatus})`);
    }
    this.ws.send(encodeClient(msg));
  }

  onMessage(handler: (msg: ServerMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  onStatusChange(handler: (s: TransportStatus, err?: Error) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  close(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws !== null) {
      try {
        this.ws.close();
      } catch {
        // Ignore — close() on an already-closed socket is fine.
      }
      this.ws = null;
    }
    if (this.openResolvers !== null) {
      this.openResolvers.reject(new Error('transport closed before open'));
      this.openResolvers = null;
    }
    if (this.currentStatus !== 'closed') this.setStatus('closed');
  }

  // ─── Internals ───────────────────────────────────────────────────────────

  private attemptConnect(): void {
    if (this.intentionalClose) return;
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.hasConnectedOnce = true;
      this.reconnectAttempts = 0;
      this.setStatus('open');
      if (this.openResolvers !== null) {
        const { resolve } = this.openResolvers;
        this.openResolvers = null;
        resolve();
      }
    };

    ws.onmessage = (event) => {
      const data = typeof event.data === 'string' ? event.data : '';
      if (!data) return;
      const result = decodeServer(data);
      if (result.ok) {
        for (const h of this.messageHandlers) h(result.value);
      }
      // Decode failures are silently dropped — the protocol is
      // server-trusted, so a malformed server message is a wire bug,
      // not a client-recoverable condition.
    };

    ws.onerror = () => {
      // We don't emit 'error' here directly — the onclose that follows
      // will route through scheduleReconnect (or, if we never opened,
      // reject the pending open() promise).
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.intentionalClose) return;
      if (!this.hasConnectedOnce) {
        // Never opened — the open() promise is still pending. Treat as
        // a fatal error if we've exhausted attempts; otherwise retry.
        this.scheduleReconnect();
        return;
      }
      // Was open at least once; transition to reconnecting and retry.
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.intentionalClose) return;
    if (this.reconnectAttempts >= this.reconnect.maxAttempts) {
      const err = new Error(
        `WebSocket reconnect failed after ${this.reconnectAttempts} attempts: ${this.url}`,
      );
      if (this.openResolvers !== null) {
        const { reject } = this.openResolvers;
        this.openResolvers = null;
        reject(err);
      }
      this.setStatus('error', err);
      return;
    }
    const base = Math.min(
      this.reconnect.maxDelayMs,
      this.reconnect.initialDelayMs * 2 ** this.reconnectAttempts,
    );
    const jitter = base * this.reconnect.jitter * (Math.random() * 2 - 1);
    const delay = Math.max(0, Math.round(base + jitter));
    this.reconnectAttempts += 1;
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.attemptConnect();
    }, delay);
  }

  private setStatus(s: TransportStatus, err?: Error): void {
    if (this.currentStatus === s) return;
    this.currentStatus = s;
    for (const h of this.statusHandlers) h(s, err);
  }
}
