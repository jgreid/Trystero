// Node WebSocket client that drives a LocalClient over the wire.
//
// Use this for integration tests and the multiplayer demo
// (`bin/wsdemo.ts`). It is NOT the browser client — the React UI would
// instantiate WebSocket directly and feed the same wire layer.
//
// Lifecycle:
//   1. `new WsClient({ url, playerId, def, bot })` constructs but does NOT
//      open the socket. Call `open()` and await `connected()` to handshake.
//   2. On open: optionally `client.join()` or `client.spectate()`.
//      A bot-driven LocalClient picks up the welcome and starts acting.
//   3. On socket drop while the match is live: call `open()` again and
//      `rejoin()` ON THE SAME INSTANCE — the server resumes the seat binding.
//      Reuse matters: the bot driver (`this.bot`) and its per-client `seq`
//      cursor live on the instance, and the server's seq cursor persists
//      across a rejoin (only `leave` clears it). A brand-new WsClient would
//      start `seq` at 0 and have its first move rejected as `out-of-order-seq`,
//      so its bot would seat-but-never-act. `rejoin()` throws if called on a
//      bot client that never `join()`-ed, to surface that misuse loudly.

import { getRandomValues } from 'node:crypto';
import WebSocket from 'ws';
import type { GameDef, PRNG } from '../../core/types.js';
import type { BotStrategy } from '../../bots/index.js';
import { decodeServer, encodeClient } from '../../wire/serialize.js';
import { LocalClient } from '../LocalClient.js';
import type {
  ClientMessage,
  PlayerId,
  ServerMessage,
  WireVersion,
} from '../../wire/types.js';
import { WIRE_VERSION } from '../../wire/types.js';
import { mulberry32 } from '../../modules/prng.js';

export interface WsClientOptions {
  readonly url: string;
  readonly playerId: PlayerId;
  readonly def: GameDef;
  /** If supplied, the client plays as a seated bot. Omit for spectator-only. */
  readonly bot?: BotStrategy;
  /**
   * The bot's PRNG. Pass a seeded one (`mulberry32(seed)`) for a reproducible
   * run; omitted, it is a `mulberry32` seeded from `crypto.getRandomValues`
   * (never `Math.random`, which src/server does not use).
   */
  readonly rng?: PRNG;
  readonly displayName?: string;
  /** Called once when the match concludes (matchOver received). */
  readonly onMatchOver?: (final: Extract<ServerMessage, { kind: 'matchOver' }>) => void;
  /** Called on every inbound server message (for tracing). */
  readonly onMessage?: (msg: ServerMessage) => void;
  /** Called on transport-level errors / abnormal closures. */
  readonly onError?: (err: Error) => void;
}

/** A `mulberry32` seeded from the platform CSPRNG: the default bot stream. */
function cryptoSeededPrng(): PRNG {
  return mulberry32(getRandomValues(new Uint32Array(1))[0]!);
}

export class WsClient {
  private ws: WebSocket | null = null;
  private bot: LocalClient | null = null;
  private lastStateVersion = 0;
  private done = false;
  private readonly readyPromise: Promise<void>;
  private resolveReady: (() => void) | null = null;

  constructor(private readonly opts: WsClientOptions) {
    this.readyPromise = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });
  }

  /** Open the socket. Resolves once 'open' fires. */
  open(): Promise<void> {
    this.ws = new WebSocket(this.opts.url);
    this.ws.on('message', (data, isBinary) => {
      if (isBinary) {
        this.opts.onError?.(new Error('unexpected binary frame'));
        return;
      }
      const decoded = decodeServer(data.toString('utf-8'));
      if (!decoded.ok) {
        this.opts.onError?.(new Error(`decode failed: ${decoded.code}: ${decoded.message}`));
        return;
      }
      this.handleServerMessage(decoded.value);
    });
    this.ws.on('error', (err) => this.opts.onError?.(err));
    this.ws.on('close', () => {
      // Caller can detect via a fresh open() / rejoin() if they want.
    });
    return new Promise<void>((resolve, reject) => {
      this.ws!.once('open', () => resolve());
      this.ws!.once('error', (err) => reject(err));
    });
  }

  /** Send `join`. Configures the LocalClient driver if a bot was supplied. */
  join(): void {
    if (this.opts.bot) {
      this.bot = new LocalClient({
        playerId: this.opts.playerId,
        bot: this.opts.bot,
        send: (m: ClientMessage) => this.sendRaw(m),
        rng: this.opts.rng ?? cryptoSeededPrng(),
        def: this.opts.def,
      });
    }
    this.sendRaw({
      kind: 'join',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
      ...(this.opts.displayName !== undefined ? { displayName: this.opts.displayName } : {}),
    });
  }

  /**
   * Send `rejoin` after re-`open()`-ing this instance's socket post-drop. Must
   * be called on the SAME instance that `join()`-ed (see the lifecycle note in
   * the file header): the bot driver and seq cursor must survive the drop.
   */
  rejoin(): void {
    if (this.opts.bot && !this.bot) {
      throw new Error(
        'rejoin() called on a bot client that never join()-ed — reconnect must ' +
          'reuse the same WsClient instance so the bot driver and seq cursor survive.',
      );
    }
    this.sendRaw({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
      lastStateVersion: this.lastStateVersion,
      ...(this.opts.displayName !== undefined ? { displayName: this.opts.displayName } : {}),
    });
  }

  /** Send `spectate`. Client must NOT have a bot. */
  spectate(): void {
    if (this.opts.bot) {
      throw new Error('spectate(): client was configured with a bot; spectators cannot act');
    }
    this.sendRaw({
      kind: 'spectate',
      wireVersion: WIRE_VERSION satisfies WireVersion,
      playerId: this.opts.playerId,
      ...(this.opts.displayName !== undefined ? { displayName: this.opts.displayName } : {}),
    });
  }

  /** Send `leave`. Server releases the seat (no rejoin possible after this). */
  leave(): void {
    this.sendRaw({ kind: 'leave', playerId: this.opts.playerId });
  }

  /** Send `ping` for liveness checks / RTT. */
  ping(): void {
    this.sendRaw({ kind: 'ping', playerId: this.opts.playerId, timestamp: Date.now() });
  }

  /** Close the socket cleanly. Does NOT send `leave`. */
  close(): void {
    this.ws?.close(1000, 'client done');
  }

  /** Resolves when matchOver arrives. */
  done$(): Promise<void> {
    return this.readyPromise;
  }

  isDone(): boolean {
    return this.done;
  }

  // ─── Internal ──────────────────────────────────────────────────────────

  private handleServerMessage(msg: ServerMessage): void {
    this.opts.onMessage?.(msg);
    if (msg.kind === 'welcome' || msg.kind === 'state') {
      this.lastStateVersion = msg.stateVersion;
    }
    if (msg.kind === 'matchOver') {
      this.done = true;
      this.opts.onMatchOver?.(msg);
      this.resolveReady?.();
    }
    this.bot?.receive(msg);
  }

  private sendRaw(msg: ClientMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.opts.onError?.(new Error(`sendRaw: socket not open (kind=${msg.kind})`));
      return;
    }
    this.ws.send(encodeClient(msg));
  }
}
