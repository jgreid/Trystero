// Server-side bot fill — seat bot-driven LocalClients on an InProcessServer
// so a partial table (a lone browser, or two friends) can play immediately.
//
// The reference server deals only when all four seats are bound; without
// fill, a single human waits at "table filling" forever. Deployments call
// `fillSeatsWithBots` once a human has joined (worker/src/MatchRoom.ts does
// this on the first `join`) to top the table up.
//
// Bot moves go out through a one-slot timer per bot rather than synchronously:
//   - pacing: an instant reply erases the "opponent is thinking" beat and
//     lands three cards at once in the human's UI;
//   - coalescing: a newer push can land before the timer fires (LocalClient
//     skips a repeat of the version it already acted on, but a real change
//     can still arrive first). The one-slot timer keeps only the latest
//     decision instead of sending a move the server would bounce as
//     stale-state (harmless, but noisy).
// `join` is sent synchronously so seat assignment is deterministic for the
// caller. A server throw while handling a bot message is contained and
// reported via `onError` — a bot must never take the transport layer down.
//
// Workers note: this module must stay importable without Node built-ins or
// the `ws` package (MatchRoom imports it directly, not via server/index.ts).

import type { GameDef, PRNG } from '../core/types.js';
import { withTemperament, type BotStrategy } from '../bots/types.js';
import { regularFor } from '../bots/regulars.js';
import { tacticianBot } from '../bots/tactician.js';
import { noviceBot } from '../bots/novice.js';
import { stepDown } from '../bots/form.js';
import { temperamentOf } from '../bots/temperament.js';
import { mulberry32 } from '../modules/prng.js';
import type { ClientMessage, PlayerId } from '../wire/types.js';
import type { InProcessServer } from './InProcessServer.js';
import { LocalClient } from './LocalClient.js';

export interface BotFillOptions {
  readonly def: GameDef;
  /**
   * How many bots to seat. Joins beyond the free-seat count bounce off the
   * server as `table-full` (contained); callers that care should clamp to
   * `server.tableSize() - server.seatedCount()` first.
   */
  readonly count: number;
  /** Seeds the bots' decision RNGs (one derived stream per bot). */
  readonly seed: number;
  /**
   * Bot policy for every filled seat. Defaults to the Tactician: cheap
   * enough for a Workers CPU budget, competent in every game in the registry, and it
   * carries a Bridge `chooseCall`.
   */
  readonly strategy?: BotStrategy;
  /**
   * Delay before each bot move is sent. Defaults to 0, which still defers
   * to a timer tick (the coalescing above needs the deferral either way).
   */
  readonly moveDelayMs?: number;
  /** Called when the server throws while handling a bot message. */
  readonly onError?: (err: unknown, botId: PlayerId) => void;
  /**
   * Use these exact ids instead of minting them (`count` is then the list's
   * length). A host that persists the room mints them up front with
   * `mintBotIds` so the record its bots' own joins commit already carries
   * them.
   */
  readonly ids?: readonly PlayerId[];
  /**
   * Re-seat bots on a server restored from a snapshot: the ids are already
   * bound to seats, so each bot `rejoin`s instead of `join`ing. Implies
   * `ids`.
   */
  readonly resume?: readonly PlayerId[];
}

/**
 * Bot playerIds for `fillSeatsWithBots`. A random suffix so a client can't
 * pre-claim (or later impersonate) a bot seat by guessing a predictable id —
 * not a credential (the reference deployment has none), just not an
 * invitation.
 */
export function mintBotIds(count: number, seed: number): PlayerId[] {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, (_, i) =>
    `bot-${i + 1}-${Math.floor(rng.next() * 36 ** 6)
      .toString(36)
      .padStart(6, '0')}`,
  );
}

export interface BotFillHandle {
  readonly botIds: readonly PlayerId[];
  /**
   * Cancel any scheduled bot move and stop scheduling new ones (idle
   * teardown). Seats stay bound — the room is being evicted anyway.
   */
  stop(): void;
}

export interface PacedBotClientOptions {
  readonly playerId: PlayerId;
  /** The name the bot joins under (bot fill names its bots; a stand-in keeps its player's). */
  readonly name?: string;
  readonly strategy: BotStrategy;
  /** The bot one level below `strategy`, for a regular in one of its worst games (LocalClient `lower`). */
  readonly lower?: BotStrategy;
  readonly rng: PRNG;
  readonly def: GameDef;
  /** Delay before each move is sent (0 still defers to a timer tick). */
  readonly moveDelayMs: number;
  readonly onError?: (err: unknown, playerId: PlayerId) => void;
}

export interface PacedBotClient {
  readonly client: LocalClient;
  /** Cancel a scheduled move and ignore everything from now on. */
  stop(): void;
}

/**
 * A `LocalClient` wired to `server` whose moves go out through a one-slot
 * paced timer (see the module header) and whose server throws are contained.
 * Connects the client's sink; the caller sends the handshake (`join` for a
 * fresh seat, `rejoin` for one the server already holds). Shared by bot fill
 * and the seat steward's stand-ins.
 */
export function pacedBotClient(server: InProcessServer, opts: PacedBotClientOptions): PacedBotClient {
  let stopped = false;
  const deliver = (msg: ClientMessage): void => {
    if (stopped) return;
    try {
      server.handle(msg);
    } catch (err) {
      opts.onError?.(err, opts.playerId);
    }
  };

  // One-slot scheduler: at most one pending move per bot; a newer decision
  // replaces the queued one (they share the same basedOnStateVersion, so
  // only one can ever apply).
  let queued: ClientMessage | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const send = (msg: ClientMessage): void => {
    if (stopped) return;
    if (msg.kind !== 'move') {
      deliver(msg);
      return;
    }
    queued = msg;
    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        const next = queued;
        queued = null;
        if (next !== null) deliver(next);
      }, opts.moveDelayMs);
    }
  };

  const client = new LocalClient({
    playerId: opts.playerId,
    bot: opts.strategy,
    ...(opts.lower !== undefined ? { lower: opts.lower } : {}),
    send,
    rng: opts.rng,
    def: opts.def,
    ...(opts.name !== undefined ? { name: opts.name } : {}),
    // A strategy that throws plays the fallback move and is reported here.
    ...(opts.onError ? { onBotError: (err: unknown) => opts.onError?.(err, opts.playerId) } : {}),
  });
  // The presence mark precedes the sink and the handshake, so the table never
  // sees this id as a connected human.
  server.markBot(opts.playerId);
  server.connect(opts.playerId, (msg) => {
    if (stopped) return;
    if (msg.kind === 'error' && msg.code === 'table-full') {
      // The join bounced: this id never got a seat, so its mark and sink
      // would otherwise linger for the room's lifetime.
      stopped = true;
      server.detachBot(opts.playerId);
      return;
    }
    // The bot decides inside the server's broadcast: a throw here (the
    // strategy is caught by the client; this is a reconstruct or client bug)
    // must not escape into the reducer's loop, where it would cut the push
    // short for the seats after this one and surface as the sender's error.
    try {
      client.receive(msg);
    } catch (err) {
      opts.onError?.(err, opts.playerId);
    }
  });
  return {
    client,
    stop(): void {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      queued = null;
    },
  };
}

export function fillSeatsWithBots(
  server: InProcessServer,
  opts: BotFillOptions,
): BotFillHandle {
  const strategy = opts.strategy ?? tacticianBot;
  const below = stepDown(strategy.id);
  const lower = below === 'tactician' ? tacticianBot : below === 'novice' ? noviceBot : null;
  const moveDelayMs = opts.moveDelayMs ?? 0;
  const clients: PacedBotClient[] = [];

  const resume = opts.resume ?? null;
  const botIds: readonly PlayerId[] = resume ?? opts.ids ?? mintBotIds(opts.count, opts.seed);
  // Each bot is one of the regulars (bots/regulars.ts), drawn from its id,
  // and plays with the temperament that name has at every table
  // (bots/temperament.ts). The name rides to the screens as the seat's
  // display name. No two seats share a name: the names already at the table
  // are taken. A bot that resumes keeps the name the server holds for its
  // seat; one seated before bots had names has none, so it plays even.
  const taken = new Set<string>();
  for (const n of server.seatNames()) if (n !== null) taken.add(n);
  for (let i = 0; i < botIds.length; i++) {
    const botId = botIds[i]!;
    let name: string | undefined;
    if (resume !== null) {
      const seat = server.seatOf(botId);
      name = (seat !== undefined ? server.seatNames()[seat] : null) ?? undefined;
    } else {
      name = regularFor(botId, taken);
      taken.add(name);
    }
    const paced = pacedBotClient(server, {
      playerId: botId,
      ...(name !== undefined ? { name } : {}),
      strategy: name !== undefined ? withTemperament(strategy, temperamentOf(name)) : strategy,
      // In one of its worst games a regular plays a level down (bots/form.ts).
      ...(name !== undefined && lower !== null ? { lower: withTemperament(lower, temperamentOf(name)) } : {}),
      rng: mulberry32((opts.seed ^ ((i + 1) * 0x9e3779b9)) >>> 0),
      def: opts.def,
      moveDelayMs,
      ...(opts.onError ? { onError: opts.onError } : {}),
    });
    clients.push(paced);
    if (resume !== null) paced.client.rejoin();
    else paced.client.join();
  }

  return {
    botIds,
    stop(): void {
      for (const c of clients) c.stop();
    },
  };
}
