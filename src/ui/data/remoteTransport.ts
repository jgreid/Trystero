// Browser-side transport abstraction for the wire format.
//
// The hook (useRemoteMatch) doesn't care whether messages travel over
// WebSocket, an in-memory bridge, postMessage, or a SharedWorker — it
// only consumes this interface. That keeps the hook unit-testable
// (in-memory transport over InProcessServer) and lets a future
// WebTransport / WebRTC backend swap in without touching the hook.

import type { ClientMessage, ServerMessage } from '../../wire/types.js';
import { decodeServer, encodeClient } from '../../wire/serialize.js';

export type TransportStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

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

/**
 * Browser WebSocket transport. Uses the wire format's serialize/decode
 * helpers so framing matches the server reference exactly.
 *
 * Lifecycle: `open()` returns a promise that resolves on the WS 'open'
 * event. `send()` throws after `close()` — callers that race a close
 * should listen to status transitions.
 */
export class WebSocketRemoteTransport implements RemoteTransport {
  private ws: WebSocket | null = null;
  private currentStatus: TransportStatus = 'idle';
  private readonly messageHandlers = new Set<(msg: ServerMessage) => void>();
  private readonly statusHandlers = new Set<(s: TransportStatus, err?: Error) => void>();

  constructor(private readonly url: string) {}

  get status(): TransportStatus {
    return this.currentStatus;
  }

  open(): Promise<void> {
    if (this.ws !== null) {
      return Promise.reject(new Error('transport already opened'));
    }
    this.setStatus('connecting');
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => {
        this.setStatus('open');
        resolve();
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
        // not a client-recoverable condition. Logging is the consumer's
        // responsibility (status callback fires on transport errors).
      };
      ws.onerror = () => {
        const err = new Error(`WebSocket error: ${this.url}`);
        this.setStatus('error', err);
        reject(err);
      };
      ws.onclose = () => {
        this.setStatus('closed');
      };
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
    if (this.ws !== null) {
      try {
        this.ws.close();
      } catch {
        // Ignore — close() on an already-closed socket is fine.
      }
      this.ws = null;
    }
    if (this.currentStatus !== 'closed') this.setStatus('closed');
  }

  private setStatus(s: TransportStatus, err?: Error): void {
    this.currentStatus = s;
    for (const h of this.statusHandlers) h(s, err);
  }
}
