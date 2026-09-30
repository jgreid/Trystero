// Browser-side transport abstraction for the wire format.
//
// The hook (useRemoteMatch) doesn't care whether messages travel over
// WebSocket, an in-memory bridge, postMessage, or a SharedWorker — it
// only consumes this interface. That keeps the hook unit-testable
// (in-memory transport over InProcessServer) and lets a future
// WebTransport / WebRTC backend swap in without touching the hook.

import type { ClientMessage, ServerMessage } from '../../wire/types.js';
import { decodeServer, encodeClient, KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE } from '../../wire/serialize.js';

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
   * Subscribe to status transitions. Receives the new status; for `error` an
   * Error instance is also passed. A reconnecting transport re-notifies
   * 'reconnecting' / 'connecting' once per SCHEDULED attempt even though the
   * status string is unchanged, so consumers can read `attempt` on each.
   */
  onStatusChange(handler: (status: TransportStatus, err?: Error) => void): () => void;
  /** Current transport status (synchronous read). */
  readonly status: TransportStatus;
  /** Tear down the connection. Idempotent and terminal. */
  close(): void;
  /**
   * 1-based number of the reconnect attempt currently scheduled or in flight;
   * 0 after a successful open. Absent on transports that never reconnect.
   */
  readonly attempt?: number;
  /**
   * Try now: cancel a pending backoff timer, or abort a socket still
   * CONNECTING (a network switch black-holes it until the browser's own
   * connect timeout) and open a fresh one; restart the loop from 'error'.
   * No-op when idle, open, or closed.
   */
  reconnectNow?(): void;
  /**
   * Send the constant transport keepalive (KEEPALIVE_REQUEST), which the
   * Worker answers without waking a hibernated room (D9). No-op unless open.
   * Absent on transports with no socket to keep alive. A transport that
   * sends one also expects an answer: nothing back within
   * `KEEPALIVE_TIMEOUT_MS` means the socket is dead even though it says open
   * (R2), and it is dropped into the reconnect loop.
   */
  keepalive?(): void;
  /**
   * Why the last socket closed, when the server said: the close code and
   * reason. `SUPERSEDED_CLOSE_CODE` means another connection took this
   * player's place (a second tab, an invite reopened from a messaging app):
   * the transport stops there instead of fighting it (R1).
   */
  readonly lastClose?: { readonly code: number; readonly reason: string } | null;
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
   * `Infinity` (the default) retries until `close()`; a finite value still
   * emits `'error'` when exhausted (`reconnectNow()` restarts it).
   */
  readonly maxAttempts: number;
}

/**
 * How long a CONNECTING socket must have been stalled before a browser wake
 * event (`online`, tab visible) aborts and retries it. Shorter than any
 * browser's own connect timeout, longer than a healthy handshake.
 */
export const WAKE_STALL_MS = 2_000;

/**
 * How long a keepalive may go unanswered before the socket is treated as
 * dead. A socket that stays `open` in JavaScript after the network went
 * away under it (a phone that slept, a Wi-Fi that went silent with no
 * `offline` event, a NAT that forgot the flow) answers nothing; without a
 * deadline the pill said "live" for minutes while every tap went into the
 * void. Any inbound frame proves the socket alive, not only the `pong`.
 */
export const KEEPALIVE_TIMEOUT_MS = 10_000;

/**
 * The close code every Trystero server sends to the socket a reconnect for
 * the same player replaced (`MatchRoom`, `WsServer`, the e2e room server:
 * `4000 'superseded by reconnect'`). The other connection is the live one
 * now; reconnecting from here would only close it in turn, so the transport
 * stops and says so. `reconnectNow()` is the deliberate way back in.
 */
export const SUPERSEDED_CLOSE_CODE = 4000;

export const DEFAULT_RECONNECT_CONFIG: ReconnectConfig = {
  initialDelayMs: 250,
  maxDelayMs: 15_000,
  jitter: 0.25,
  maxAttempts: Infinity,
};

/**
 * Return `url` with its `playerId` query param set to `playerId`.
 *
 * The reference Worker requires the playerId in the WebSocket URL: the lobby
 * rejects an upgrade without `?playerId=` (400), and the MatchRoom DO closes
 * any socket whose wire-body playerId differs from the URL's. The Node
 * WsServer binds playerId lazily from the message body and ignores the URL,
 * so the param is harmless there. `role: 'spectator'` adds `&role=spectator`.
 * An empty or unparseable `url` is returned
 * unchanged — the WebSocket constructor surfaces the real error.
 */
export function withPlayerId(url: string, playerId: string, role?: 'seated' | 'spectator'): string {
  if (url === '' || playerId === '') return url;
  try {
    const u = new URL(url);
    u.searchParams.set('playerId', playerId);
    // A watcher says so at the upgrade: the reference Worker counts it against
    // the room's spectator allowance, never the players' (V3_HARDENING_PLAN D5).
    if (role === 'spectator') u.searchParams.set('role', 'spectator');
    else u.searchParams.delete('role');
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
 *     exponential backoff, capped at `maxDelayMs`. By default it never gives
 *     up (`maxAttempts: Infinity`): a player who loses the network for a
 *     minute must not need a reload. Each successful reconnect re-emits
 *     `'open'`, so consumers can re-handshake (the wire protocol's `rejoin`
 *     lives at a higher layer — that's the hook's job).
 *   - `attempt` counts the scheduled/in-flight reconnect (0 once open);
 *     `reconnectNow()` skips a pending backoff or aborts and retries a socket
 *     still CONNECTING (once per attempt), and in a browser the window
 *     `online` and `visibilitychange` → visible events do the same while the
 *     transport is trying — except that they leave a socket alone for its
 *     first `WAKE_STALL_MS` so a late `online` cannot tear down a healthy
 *     handshake. The listeners are installed on the first `open()` and
 *     removed by `close()`. `open()` while reconnecting joins the loop (resolves on
 *     the next 'open') rather than spawning a second socket.
 *   - A close with `SUPERSEDED_CLOSE_CODE` is not retried: another socket
 *     holds this player's seat now. The status goes to `'error'` with
 *     `lastClose` saying why, and `reconnectNow()` takes the seat back on
 *     purpose (the other tab is then the one superseded).
 *   - `keepalive()` arms a `KEEPALIVE_TIMEOUT_MS` deadline that any inbound
 *     frame clears; past it the socket is dropped and the loop takes over.
 *     A tab coming back to the foreground sends one at once.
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
  private wake: {
    readonly online: () => void;
    readonly offline: () => void;
    readonly visibility: () => void;
  } | null = null;
  /** When the socket currently CONNECTING was created (ms); the wake events leave a fresh one alone. */
  private connectingSince = 0;
  /** `reconnectNow()` may abort a CONNECTING socket once per attempt; the replacement gets its chance. */
  private abortedThisAttempt = false;
  /** Armed by `keepalive()`, cleared by any inbound frame; fires = the socket is dead. */
  private keepaliveDeadline: ReturnType<typeof setTimeout> | null = null;
  private lastCloseInfo: { readonly code: number; readonly reason: string } | null = null;

  constructor(
    private readonly url: string,
    reconnectOverrides?: Partial<ReconnectConfig>,
  ) {
    this.reconnect = { ...DEFAULT_RECONNECT_CONFIG, ...reconnectOverrides };
  }

  get status(): TransportStatus {
    return this.currentStatus;
  }

  get attempt(): number {
    // ws.onopen resets the counter to 0 BEFORE emitting 'open', so a status
    // listener reading `attempt` on 'open' already sees 0.
    return this.reconnectAttempts;
  }

  get lastClose(): { readonly code: number; readonly reason: string } | null {
    return this.lastCloseInfo;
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
    if (this.reconnectTimer !== null || this.ws !== null) {
      // Mid-reconnect (a backoff pending, or a socket CONNECTING after the
      // first open): join the loop instead of spawning a second socket next
      // to it. Resolves on the next 'open'; a terminal close() or 'error'
      // (finite maxAttempts) rejects, as the first open() would.
      return new Promise<void>((resolve, reject) => {
        const off = this.onStatusChange((s, err) => {
          if (s === 'open') {
            off();
            resolve();
          } else if (s === 'closed' || s === 'error') {
            off();
            reject(err ?? new Error(`transport ${s} before open`));
          }
        });
      });
    }
    // Idempotent; only reached on the first real open().
    this.installWakeListeners();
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

  keepalive(): void {
    if (this.ws === null || this.currentStatus !== 'open') return;
    try {
      this.ws.send(KEEPALIVE_REQUEST);
    } catch {
      /* closing: the reconnect loop takes over */
      return;
    }
    // One deadline at a time: a second beat before the first answer keeps
    // the earlier, stricter one.
    if (this.keepaliveDeadline !== null) return;
    this.keepaliveDeadline = setTimeout(() => {
      this.keepaliveDeadline = null;
      this.dropDeadSocket();
    }, KEEPALIVE_TIMEOUT_MS);
  }

  onMessage(handler: (msg: ServerMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  onStatusChange(handler: (s: TransportStatus, err?: Error) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  reconnectNow(): void {
    if (this.intentionalClose) return; // closed: terminal
    // Taking the seat back from another tab (or restarting a finished loop):
    // the reason the last socket closed no longer describes this one.
    if (this.currentStatus === 'error') this.lastCloseInfo = null;
    if (this.reconnectTimer !== null) {
      // A backoff is pending → go now. `attempt` is unchanged: this IS the
      // scheduled attempt, just early.
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      this.attemptConnect();
      return;
    }
    if (this.currentStatus === 'error') {
      // Only reachable with a finite maxAttempts: restart the loop. The
      // attempt being launched is #1 of the new loop (`attempt` is 1-based
      // while in flight; the hook renders it).
      this.reconnectAttempts = 1;
      this.attemptConnect();
      return;
    }
    if (this.ws !== null && this.currentStatus !== 'open') {
      // A socket is still CONNECTING with no timer pending — after a network
      // switch it is black-holed on the dead route until the browser's own
      // connect timeout (tens of seconds). Abort it and try again now; the
      // attempt number is unchanged (this is the same attempt, retried).
      // At most once per attempt: the replacement must get its chance, or a
      // burst of wake events / clicks would tear down every socket it spawns.
      if (this.abortedThisAttempt) return;
      this.abortedThisAttempt = true;
      // Detach the handlers first so its eventual close never routes through
      // scheduleReconnect next to the new socket.
      const stale = this.ws;
      stale.onopen = null;
      stale.onmessage = null;
      stale.onerror = null;
      stale.onclose = null;
      this.ws = null;
      try {
        stale.close();
      } catch {
        // Ignore — closing a socket that already died is fine.
      }
      this.attemptConnect();
    }
    // idle / open: nothing to do — never spawn a second socket next to a
    // live one.
  }

  close(): void {
    this.intentionalClose = true;
    this.removeWakeListeners();
    this.clearKeepaliveDeadline();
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

  private installWakeListeners(): void {
    if (this.wake !== null) return;
    // Node / SSR / node-env tests: no browser globals, no shortcuts.
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (typeof window.addEventListener !== 'function') return;
    const wake = (): void => {
      // Back in the foreground with a socket that says open: ask it to prove
      // it. A phone that slept keeps the object, not the connection; the
      // deadline armed here is what finally says so (R2).
      if (this.currentStatus === 'open') {
        this.keepalive();
        return;
      }
      // Only while we are trying: an event while idle/error/closed is inert.
      if (this.currentStatus !== 'connecting' && this.currentStatus !== 'reconnecting') return;
      // A socket that started CONNECTING moments ago is probably the healthy
      // attempt the network's return just made possible — browsers fire
      // `online` late, and a tab can flip visible several times in a second.
      // Leave it alone; only a stalled one (black-holed on a dead route) is
      // worth aborting. A pending backoff timer is always fast-forwarded.
      if (
        this.reconnectTimer === null &&
        this.ws !== null &&
        Date.now() - this.connectingSince < WAKE_STALL_MS
      ) {
        return;
      }
      this.reconnectNow();
    };
    const visibility = (): void => {
      if (document.visibilityState === 'visible') wake();
    };
    // The browser says the network is gone: an open socket is dead even if
    // it has not noticed (its close can take tens of seconds, or — under
    // DevTools' offline emulation — never come). Drop it now, so the banner
    // says so at once and the `online` that follows reconnects straight away.
    const offline = (): void => this.dropDeadSocket();
    window.addEventListener('online', wake);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visibility);
    this.wake = { online: wake, offline, visibility };
  }

  private removeWakeListeners(): void {
    const w = this.wake;
    if (w === null) return;
    this.wake = null;
    window.removeEventListener('online', w.online);
    window.removeEventListener('offline', w.offline);
    document.removeEventListener('visibilitychange', w.visibility);
  }

  /**
   * An open socket the browser (or the keepalive deadline) says is dead:
   * detach it so its eventual close never routes through the loop next to
   * the replacement, and reconnect now.
   */
  private dropDeadSocket(): void {
    if (this.currentStatus !== 'open' || this.ws === null) return;
    this.clearKeepaliveDeadline();
    const dead = this.ws;
    dead.onopen = null;
    dead.onmessage = null;
    dead.onerror = null;
    dead.onclose = null;
    this.ws = null;
    try {
      dead.close();
    } catch {
      // Ignore — it may already be gone.
    }
    this.scheduleReconnect();
  }

  private clearKeepaliveDeadline(): void {
    if (this.keepaliveDeadline !== null) {
      clearTimeout(this.keepaliveDeadline);
      this.keepaliveDeadline = null;
    }
  }

  private attemptConnect(): void {
    if (this.intentionalClose) return;
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(this.url);
    this.ws = ws;
    this.connectingSince = Date.now();

    ws.onopen = () => {
      this.hasConnectedOnce = true;
      this.reconnectAttempts = 0;
      this.abortedThisAttempt = false;
      this.lastCloseInfo = null;
      this.setStatus('open');
      if (this.openResolvers !== null) {
        const { resolve } = this.openResolvers;
        this.openResolvers = null;
        resolve();
      }
    };

    ws.onmessage = (event) => {
      // Any frame proves the socket alive.
      this.clearKeepaliveDeadline();
      const data = typeof event.data === 'string' ? event.data : '';
      if (!data || data === KEEPALIVE_RESPONSE) return;
      const result = decodeServer(data);
      if (result.ok) {
        for (const h of this.messageHandlers) h(result.value);
        return;
      }
      // A frame this client cannot decode is dropped — the protocol is
      // server-trusted, so it is a wire bug (or a server running another
      // version), not something the client can recover from. Say so in
      // development, where it is usually a half-deployed change (E4).
      if (import.meta.env?.DEV) {
        console.warn('[remoteTransport] dropped an undecodable server frame', result.code, result.message);
      }
    };

    ws.onerror = () => {
      // We don't emit 'error' here directly — the onclose that follows
      // will route through scheduleReconnect (or, if we never opened,
      // reject the pending open() promise).
    };

    ws.onclose = (event) => {
      this.ws = null;
      this.clearKeepaliveDeadline();
      if (this.intentionalClose) return;
      const code = typeof event?.code === 'number' ? event.code : 0;
      const reason = typeof event?.reason === 'string' ? event.reason : '';
      this.lastCloseInfo = { code, reason };
      if (code === SUPERSEDED_CLOSE_CODE) {
        // Another socket is this player now (a second tab, an invite
        // reopened from a messaging app while this one lived). Reconnecting
        // would supersede it right back, and the two would take turns
        // every backoff — and burn the household's upgrade budget doing it.
        // Stop; the consumer offers "take over here" (reconnectNow).
        const err = new Error(`superseded by another connection: ${reason || 'code 4000'}`);
        if (this.openResolvers !== null) {
          const { reject } = this.openResolvers;
          this.openResolvers = null;
          reject(err);
        }
        this.setStatus('error', err);
        return;
      }
      // Never opened: the open() promise is still pending and the retry (or
      // the give-up, with a finite maxAttempts) settles it. Opened before:
      // reconnecting. Either way the loop decides.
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
    // Clamp the exponent: 2 ** 1024 is Infinity and 0 * Infinity is NaN →
    // setTimeout(NaN) is a tight loop. With unlimited attempts the counter
    // really does climb that high on a long outage.
    const exponent = Math.min(this.reconnectAttempts, 30);
    const base = Math.min(this.reconnect.maxDelayMs, this.reconnect.initialDelayMs * 2 ** exponent);
    const jitter = base * this.reconnect.jitter * (Math.random() * 2 - 1);
    const delay = Math.max(0, Math.round(base + jitter));
    this.reconnectAttempts += 1;
    this.abortedThisAttempt = false; // a new attempt: it may be aborted once
    // Force the notification even when the status string is unchanged: the
    // hook reads `attempt` on every notification to show "attempt n".
    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting', undefined, true);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.attemptConnect();
    }, delay);
  }

  private setStatus(s: TransportStatus, err?: Error, force = false): void {
    if (!force && this.currentStatus === s) return;
    this.currentStatus = s;
    for (const h of this.statusHandlers) h(s, err);
  }
}
