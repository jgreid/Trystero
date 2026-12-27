// MatchRoom — Durable Object that owns one trick-taking match.
//
// Wraps InProcessServer behind the WebSocket Hibernation API
// (see "Hibernation (D9)" below): while the room is awake the
// InProcessServer's match state (current hand, scores, seat bindings,
// stateVersion) lives in memory and broadcasts reach every connected client
// through sinks that are real closures; between messages the object may
// sleep, and a wake rebuilds all of that from the record and the attached
// sockets.
//
// One MatchRoom per (gameId, matchId). The Worker (./app.ts) routes
// /match/:gameId/:matchId/ws → idFromName(`${gameId}:${matchId}`).
//
// State persistence model: the match lives in memory while the room is
// active AND is snapshotted to Durable Object storage on every committed
// change (InProcessServer `onCommit` → `snapshot()`), under one key. A DO
// restart — a deploy, a runtime eviction, the idle sweep below — no longer
// loses the table: the next `fetch` restores the room from storage before
// serving (`restoreRoom`), the server-side bots re-seat with their original
// ids via `rejoin`, and browsers reconnect with `rejoin` (or a `join` from a
// bound id, which the reducer routes to rejoin). The PRNG state word is part
// of the snapshot, so a restored room deals the cards it WOULD have dealt —
// it never re-deals ones players already saw.
//
// Lifecycle of the record: written on every commit; kept through idle
// eviction (the alarm releases the live room — sockets, bots, timers — but
// leaves the snapshot so returning players resume); deleted only once the
// room has been silent for PURGE_AFTER_MS (an abandoned match must not
// persist forever). A finished match (played out or abandoned) deletes the
// record at once and releases the live room POST_MATCH_RELEASE_MS later, so
// the room URL can host a new match. Idle eviction keys off the runtime's auto-response timestamp, so
// browser clients send a periodic keepalive `ping` (see useRemoteMatch).
//
// Absent players: a seated human whose socket drops keeps the seat (a
// `rejoin` resumes it) and the table sees the seat as `away`. A seat steward
// (src/server/seatSteward.ts) gives them AWAY_GRACE_MS to come back, then a
// stand-in bot (the game's recommended bot, serverBots.ts) takes the seat under the same playerId so the other
// three can keep playing; the human's return supersedes it. After a restart
// every human is away until they reconnect, so the steward is re-armed for
// all of them and the ones who come back cancel it.
//
// Hibernation (D9): sockets are accepted through the WebSocket Hibernation
// API (`state.acceptWebSocket`), so a room whose table is quiet — a human
// thinking, everyone gone to dinner with tabs open — is evicted from memory
// while its sockets stay connected, and is billed for none of that time.
// Each socket carries a small attachment (who it is, how it came in, when it
// was last heard from) that survives the eviction. The next event on any
// socket, or the alarm, wakes the object in a fresh instance: `wake()`
// restores the room from its record exactly as a restart does, then
// re-attaches every open socket from its attachment — no handshake, no
// message to the clients. The keepalive is a constant text pair
// (KEEPALIVE_REQUEST → KEEPALIVE_RESPONSE) that the runtime answers itself
// (`setWebSocketAutoResponse`), so it never wakes the room.
//
// The room's timers — paced bot moves, the hand-summary pause, the steward's
// grace, the post-match release — stay ordinary `setTimeout`s: a pending
// timer keeps the object from hibernating, and all of them are short. If the
// runtime evicts the object anyway (a deploy, a restart), the wake re-derives
// them: the restore re-arms a pending hand-summary hold, the bots resume on
// their rejoin, every human without an open socket gets a fresh grace, and a
// socket of a finished match is closed as the post-match release would have.

import { InProcessServer, type ServerSnapshot } from '../../src/server/InProcessServer.js';
import { fillSeatsWithBots, mintBotIds, type BotFillHandle } from '../../src/server/botFill.js';
import { attachSeatSteward, type SeatStewardHandle } from '../../src/server/seatSteward.js';
import { serverBotFor, serverBotSearch } from '../../src/server/serverBots.js';
import {
  decodeClient,
  encodeServer,
  KEEPALIVE_REQUEST,
  KEEPALIVE_RESPONSE,
  MAX_WIRE_BYTES,
} from '../../src/wire/serialize.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { gameById } from '../../src/games/index.js';
import { atSeats, seatChoices } from '../../src/core/types.js';
import { decodeHouseRules, encodeHouseRules } from '../../src/core/houseRulesText.js';
import type { SeatCount } from '../../src/core/types.js';
import type { GameDef } from '../../src/core/types.js';
import type { ServerMessage } from '../../src/wire/types.js';
import { errorMessage, logError, logEvent, playerTag } from './log.js';

/**
 * Parse a `bots` query value into a seat count. Anything that isn't an
 * integer 0–5 collapses to the nearest sane value: non-numeric → 0,
 * out-of-range clamps. Shared by the lobby (create-match echoes it into the
 * room URL) and the DO (reads it at boot).
 */
export function parseBotCount(raw: string | null): number {
  if (raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n)) return 0;
  return Math.max(0, Math.min(5, n));
}

/**
 * Parse a `seats` query value into the table size of a room: 3, 5 or 6 when
 * the game offers it, otherwise undefined (the game's own size). Shared by
 * the lobby and the DO like `parseBotCount`.
 */
export function parseSeats(gameId: string, raw: string | null): number | undefined {
  const def = gameById(gameId);
  const n = Number(raw);
  if (def === null || raw === null || !Number.isInteger(n)) return undefined;
  return n !== (def.seatCount ?? 4) && seatChoices(def).includes(n as SeatCount) ? n : undefined;
}

/**
 * Parse a `rules` query value into the house rules a room plays, as the same
 * short text put in order (`encodeHouseRules`): only rules the game declares,
 * only where they differ from its own. Undefined for the game as shipped.
 * Shared by the lobby and the DO like `parseSeats`.
 */
export function parseRules(gameId: string, raw: string | null): string | undefined {
  const def = gameById(gameId);
  if (def === null) return undefined;
  const text = encodeHouseRules(def, decodeHouseRules(def, raw));
  return text === '' ? undefined : text;
}

/** The game a room plays: the registry's, at the room's table size. */
const roomDef = (gameId: string, seats: number | undefined): GameDef | null => {
  const def = gameById(gameId);
  return def === null ? null : atSeats(def, seats);
};


/**
 * Socket ceilings (D5), split by the role the socket declared at the upgrade
 * (`?role=spectator`): watchers can fill their own allowance but never the
 * players', so a link shared widely cannot lock a late friend out of a seat.
 * A reconnect for an id that already has a socket supersedes it and is exempt.
 */
export const MAX_PLAYER_SOCKETS = 32;
export const MAX_SPECTATOR_SOCKETS = 32;

/**
 * Per-socket message budget (D4): a token bucket of MESSAGE_BURST that refills
 * at MESSAGE_RATE per second. A real client sends a handful of messages a
 * minute (moves, a 45 s keepalive); a socket that empties the bucket is
 * flooding and is closed with 1008.
 */
export const MESSAGE_RATE = 20;
export const MESSAGE_BURST = 40;
// Inbound frame cap: the shared wire cap (MAX_WIRE_BYTES, imported above).
/**
 * Close a socket silent this long — no message and no keepalive (the browser
 * sends one every 45 s) — and release a room with no socket left once it
 * has been quiet this long (cost/leak guard).
 */
export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
/**
 * Pause before each server-side bot move. Purely pacing: without it every
 * bot reply lands in the same push burst as the human's own move and the
 * table reads as teleporting. Long enough to register as a beat, short
 * enough that three bot turns stay under ~2s.
 */
const BOT_MOVE_DELAY_MS = 650;

/**
 * How long a scored hand stays on the table before the next deal is dealt and
 * pushed (InProcessServer `handSummaryMs`). The browser spends the first
 * ~1.4 s of it holding the final trick on the felt and then shows the hand
 * summary, so this leaves about five seconds to read the scores — long enough
 * for a scoreboard, short enough that a bots-only stretch doesn't drag. Bots
 * never act on a `scoring` state, so the pause costs no extra timers.
 */
const HAND_SUMMARY_MS = 6500;

/**
 * How long an away seat waits for its player before a stand-in bot takes it
 * (see the header). Long enough to lock a phone, switch networks or reload;
 * short enough that three friends are not held hostage by a fourth's dinner.
 */
export const AWAY_GRACE_MS = 90 * 1000;

/**
 * How long a finished match (played out or abandoned) stays live before the
 * room is released: long enough to read the result and press "Play again";
 * after it the sockets close and the room URL hosts a fresh match — the live
 * server would otherwise keep four bound seats, and the 45 s keepalive would
 * keep it from ever idling out (K9).
 */
export const POST_MATCH_RELEASE_MS = 60 * 1000;

/**
 * Storage key for the issued marker (D3): create-match writes it through
 * `POST /issue` before handing out the room URL, and a room with neither a
 * marker nor a saved match refuses to boot, so no URL spawns a room that
 * create-match did not mint. It carries the bot count the room was created
 * with — the URL's `bots` param is only a hint once a marker exists.
 */
export const ISSUED_STORAGE_KEY = 'issued';

export interface IssuedRoom {
  readonly version: 1;
  readonly gameId: string;
  readonly matchId: string;
  readonly botCount: number;
  /** The table size, when it is not the game's own (a room of five or six, or three). */
  readonly seats?: number;
  /** The house rules the table plays, where they are not the game's own (`parseRules`). */
  readonly rules?: string;
  /** Issue time, then refreshed whenever a match in the room ends; drives the purge. */
  readonly lastUsed: number;
}

/** The DO's view of the Worker env: the dev switch and the bot search switch (see app.ts). */
export interface RoomEnv {
  readonly DEV_MODE?: string;
  readonly BOT_SEARCH?: string;
}

/** Storage key for the room record; one record per DO. */
export const ROOM_STORAGE_KEY = 'room';
/**
 * A room silent this long is forgotten: its record is deleted and the next
 * connection starts a fresh match. Well beyond any plausible "back after
 * dinner"; well short of storage accumulating every match ever created.
 */
export const PURGE_AFTER_MS = 24 * 60 * 60 * 1000;

/** The persisted room: the server snapshot plus what `fetch` needs to rebuild it. */
export interface PersistedRoom {
  readonly version: 1;
  readonly gameId: string;
  readonly matchId: string;
  readonly botCount: number;
  /** The table size, when it is not the game's own (a room of five or six, or three). */
  readonly seats?: number;
  /** The house rules the table plays, where they are not the game's own (`parseRules`). */
  readonly rules?: string;
  /** Ids of the server-side bots already bound to seats (resume via `rejoin`). */
  readonly botIds: readonly string[];
  /**
   * Seated humans whose away grace has run out (a stand-in plays the seat,
   * or the takeover waits for an audience): a restore takes those seats over
   * again at once instead of waiting a fresh grace after every eviction.
   * Absent in records written before it existed.
   */
  readonly standIns?: readonly string[];
  /** Last inbound activity (ms epoch) at the time of the write; drives the purge. */
  readonly lastActivity: number;
  readonly snapshot: ServerSnapshot;
}

/**
 * What a socket carries through hibernation (`serializeAttachment`, well
 * under its 2 KB cap). Enough to re-attach it to a rebuilt room without a
 * handshake, and for the idle sweep to judge it.
 */
export interface SocketAttachment {
  readonly v: 1;
  readonly playerId: string;
  /** Came in with `?role=spectator` (D5's separate allowance). */
  readonly spectator: boolean;
  /** Has an accepted `spectate` subscription to restore on wake. */
  readonly watching: boolean;
  /** Last inbound message (ms epoch); keepalives are the runtime's timestamp. */
  readonly lastSeen: number;
  /** The match this socket saw has ended: a wake closes it (post-match release). */
  readonly over: boolean;
  /** The room closed it (a release): its late close event must not wake the room. */
  readonly released: boolean;
  /**
   * Its player sent `leave` and it has not identified itself since: it holds
   * no sink, and a wake must not hand it one (the seat may be a stand-in's).
   * Absent in attachments written before it existed.
   */
  readonly left?: boolean;
  /** The room, for a wake with neither a record nor a marker (DEV_MODE). */
  readonly gameId: string;
  readonly matchId: string;
  readonly botCount: number;
  /** The table size, when it is not the game's own (a room of five or six, or three). */
  readonly seats?: number;
  /** The house rules the table plays, where they are not the game's own (`parseRules`). */
  readonly rules?: string;
}

function attachmentOf(ws: WebSocket): SocketAttachment | null {
  try {
    const a = ws.deserializeAttachment() as SocketAttachment | null;
    return a !== null && typeof a === 'object' && a.v === 1 ? a : null;
  } catch {
    return null;
  }
}

function updateAttachment(ws: WebSocket, patch: Partial<SocketAttachment>): void {
  const a = attachmentOf(ws);
  if (a === null) return;
  try {
    ws.serializeAttachment({ ...a, ...patch });
  } catch {
    /* socket already gone */
  }
}

/** A per-socket token bucket (see MESSAGE_RATE). */
class MessageBudget {
  private tokens = MESSAGE_BURST;
  private last = Date.now();
  /** Spend one token; false when the bucket is empty. */
  take(now = Date.now()): boolean {
    this.tokens = Math.min(MESSAGE_BURST, this.tokens + ((now - this.last) / 1000) * MESSAGE_RATE);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

export class MatchRoom implements DurableObject {
  private server: InProcessServer | null = null;
  private matchKey: string | null = null;
  private gameId: string | null = null;
  private matchId: string | null = null;
  private def: GameDef | null = null;
  /**
   * Ids of the server-side bots bound to seats — what the record carries so a
   * restore can re-seat them. Set BEFORE the bots join or rejoin, because
   * their own handshakes commit (and persist) the record.
   */
  private botIds: readonly string[] = [];
  /**
   * Seats reserved for server-side bots, from the room URL's `bots` param
   * (minted by the lobby's create-match, read once at boot). Bots are seated
   * lazily on the first human `join` — not at boot — so the creating human
   * lands at seat 0 and `4 - botCount` seats stay open for further humans.
   */
  private botCount = 0;
  /** The room's table size when it is not the game's own; fixed when the room is issued. */
  private seats: number | undefined = undefined;
  /** The room's house rules (`parseRules`); undefined for the game as shipped. */
  private rules: string | undefined = undefined;
  private botFill: BotFillHandle | null = null;
  /** Grace timers and stand-ins for away seats; lives and dies with the live room. */
  private steward: SeatStewardHandle | null = null;
  /**
   * The currently-active socket per playerId. A reconnect (second socket for
   * the same id) supersedes the first; without tracking this, the *first*
   * socket's later `close` would call `server.disconnect(playerId)` and wipe
   * the sink the *second* socket just registered, silently muting the live
   * client. Mirrors the supersede guard in src/server/transport/WsServer.ts.
   */
  private readonly socketsByPlayer = new Map<string, WebSocket>();
  /** Ids whose current socket declared `?role=spectator` (D5's separate allowance). */
  private readonly spectatorSockets = new Set<string>();
  /** Per-socket message budgets; a woken instance starts every socket afresh. */
  private readonly budgets = new WeakMap<WebSocket, MessageBudget>();
  private readonly state: DurableObjectState;
  /** Last time any socket connected or sent a message (ms); drives idle eviction. */
  private lastActivity = 0;
  /** Armed once the match is over; releases the live room (see POST_MATCH_RELEASE_MS). */
  private postMatchTimer: ReturnType<typeof setTimeout> | null = null;

  /** DEV_MODE: boot rooms create-match never issued (a URL typed against `wrangler dev`). */
  private readonly adHocRooms: boolean;
  /** BOT_SEARCH is not "0": each game seats its recommended, searching bot (serverBots.ts); "0" seats the Tactician. */
  private readonly botSearch: boolean;

  constructor(state: DurableObjectState, env: RoomEnv | undefined) {
    this.state = state;
    this.adHocRooms = env?.DEV_MODE === '1';
    this.botSearch = env?.BOT_SEARCH !== '0';
    // The runtime answers the keepalive itself, without waking the room.
    if (typeof WebSocketRequestResponsePair !== 'undefined') {
      state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE));
    }
  }

  /**
   * Accepts the WebSocket upgrade and wires it to the in-memory
   * InProcessServer. The Worker must pre-validate gameId in the URL
   * query string so we don't spawn a DO for a typo.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/issue') return this.issue(url);
    if (request.method === 'POST' && url.pathname === '/purge') return this.purge();
    const gameId = url.searchParams.get('gameId') ?? '';
    const matchId = url.searchParams.get('matchId') ?? '';
    const playerId = url.searchParams.get('playerId') ?? '';

    if (!gameId || !matchId || !playerId) {
      return new Response('missing gameId/matchId/playerId query params', {
        status: 400,
      });
    }
    if (gameById(gameId) === null) {
      return new Response('unknown gameId', { status: 404 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected WebSocket upgrade', { status: 426 });
    }

    // Boot the server lazily on first request — from the persisted record
    // when this room has one (a restart mid-match), else fresh. matchKey is
    // sticky for the lifetime of this DO instance; a second request to a
    // different (gameId, matchId) would be a routing bug upstream and we
    // reject it. The first connection's `bots` param fixes the room's
    // bot-fill config — later connections carry the same invite URL, and a
    // divergent hand-crafted value is simply ignored.
    // A hibernated room still has sockets: wake it before counting them.
    if (this.server === null) await this.wakeIfHibernated();
    if (this.server === null) {
      // The boot awaits storage; `blockConcurrencyWhile` holds every other
      // request and event until it is done, so two first connections cannot
      // both boot the room (D7, S7) — the input gate alone only covers the
      // storage reads themselves, not any future await between them.
      const refused = await this.state.blockConcurrencyWhile(() => this.boot(url, gameId, matchId));
      if (refused !== null) return refused;
    } else {
      const expected = `${gameId}:${matchId}`;
      if (this.matchKey !== expected) {
        return new Response(
          `match key mismatch: room is ${this.matchKey}, request asked for ${expected}`,
          { status: 409 },
        );
      }
    }

    // Per-room connection ceiling. Without it, an attacker could attach
    // thousands of spectator sockets (each with a distinct ?playerId=) to one
    // room, amplifying every broadcast into thousands of encode+send calls and
    // holding that many live sockets — a memory/CPU DoS scoped to the room.
    // A reconnect for a playerId already in the map supersedes its old socket
    // (net size change: zero), so it is exempt — otherwise a seated player
    // whose connection half-opened could be locked out of a spectator-full
    // room until the stale socket's close finally fired.
    // A fill bot's id is the credential for its seat (the server routes a
    // `rejoin` for it as a resume); it never leaves this object, so a
    // request carrying one is not the bot.
    if (this.botIds.includes(playerId)) {
      logEvent('room-refused', { room: this.matchKey, reason: 'bot id', player: playerTag(playerId) });
      return new Response('forbidden', { status: 403 });
    }
    const asSpectator = url.searchParams.get('role') === 'spectator';
    if (!this.socketsByPlayer.has(playerId)) {
      const spectators = this.spectatorSockets.size;
      // Sockets whose player left the table stay open until their client
      // closes them (or the sweep does); they hold no sink but still count.
      const players = this.socketsByPlayer.size - spectators + this.leftSockets().length;
      if (asSpectator ? spectators >= MAX_SPECTATOR_SOCKETS : players >= MAX_PLAYER_SOCKETS) {
        logEvent('room-full', { room: this.matchKey, role: asSpectator ? 'spectator' : 'player' });
        return new Response(asSpectator ? 'too many spectators' : 'room full', { status: 503 });
      }
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Hibernatable: the runtime holds the socket while this object is
    // evicted, and delivers its events to webSocketMessage / webSocketClose.
    this.state.acceptWebSocket(server);
    const attachment: SocketAttachment = {
      v: 1,
      playerId,
      spectator: asSpectator,
      watching: false,
      lastSeen: Date.now(),
      over: false,
      released: false,
      left: false,
      gameId,
      matchId,
      botCount: this.botCount,
      ...(this.seats !== undefined ? { seats: this.seats } : {}),
      ...(this.rules !== undefined ? { rules: this.rules } : {}),
    };
    server.serializeAttachment(attachment);
    this.openSocket(server, playerId, asSpectator);

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Boot the room for its first connection: restore the saved match, or
   * start a fresh one if the room was issued (or DEV_MODE). Returns a refusal
   * to send instead, or null. Runs under `blockConcurrencyWhile`, and re-checks
   * because a request that queued behind another's boot finds the room up.
   */
  private async boot(url: URL, gameId: string, matchId: string): Promise<Response | null> {
    if (this.server !== null) return null;
    const saved = await this.state.storage.get<PersistedRoom>(ROOM_STORAGE_KEY);
    if (
      saved !== undefined &&
      saved.version === 1 &&
      saved.gameId === gameId &&
      saved.matchId === matchId &&
      !this.restoreRoom(saved)
    ) {
      // Unreadable record (a game we no longer ship, a snapshot the server
      // rejects): forget it and start over rather than wedge the room.
      await this.state.storage.delete(ROOM_STORAGE_KEY);
    }
    if (this.server === null) {
      // A fresh match needs the room to have been issued (D3); the marker's
      // bot count is the room's. Only DEV_MODE boots an unissued room.
      const issued = await this.state.storage.get<IssuedRoom>(ISSUED_STORAGE_KEY);
      if (issued !== undefined && issued.gameId === gameId && issued.matchId === matchId) {
        this.botCount = issued.botCount;
        this.seats = issued.seats;
        this.rules = issued.rules;
      } else if (this.adHocRooms) {
        this.botCount = parseBotCount(url.searchParams.get('bots'));
        this.seats = parseSeats(gameId, url.searchParams.get('seats'));
        this.rules = parseRules(gameId, url.searchParams.get('rules'));
      } else {
        logEvent('room-refused', { room: `${gameId}:${matchId}`, reason: 'not issued' });
        return new Response('unknown room', { status: 404 });
      }
      this.bootServer(gameId, matchId);
    }
    return null;
  }

  /**
   * Idle sweep, in two stages:
   *
   *   1. Every socket silent for IDLE_TIMEOUT_MS — no message and no
   *      keepalive — is closed (a tab that died without a close frame). Once
   *      no socket is left and the room has been quiet that long, the live
   *      room (bots, timers, the in-memory server) is released. The persisted
   *      record STAYS, so a returning player's next connection restores the
   *      table exactly where it was. A room whose tabs are open costs nothing
   *      while it hibernates, so it is not evicted for being quiet.
   *   2. After PURGE_AFTER_MS: delete the record. An abandoned match must not
   *      persist forever.
   *
   * The alarm may fire on a fresh instance: a hibernated room with open
   * sockets is woken first; one with none judges the purge by the record's
   * own clock.
   */
  async alarm(): Promise<void> {
    await this.wakeIfHibernated();
    const now = Date.now();
    if (this.server !== null) {
      let nextCheck = Infinity;
      for (const [playerId, ws] of [...this.socketsByPlayer]) {
        const seen = this.lastHeard(ws);
        if (now - seen >= IDLE_TIMEOUT_MS) this.dropSilentSocket(ws, playerId);
        else nextCheck = Math.min(nextCheck, seen + IDLE_TIMEOUT_MS);
      }
      // A socket whose player left holds no sink, so it is not a seat going
      // away; it is just closed once silent, like any other.
      for (const ws of this.leftSockets()) {
        const seen = this.lastHeard(ws);
        if (now - seen >= IDLE_TIMEOUT_MS) {
          updateAttachment(ws, { released: true });
          try {
            ws.close(1001, 'idle timeout');
          } catch {
            /* already closing/closed */
          }
        } else nextCheck = Math.min(nextCheck, seen + IDLE_TIMEOUT_MS);
      }
      if (this.socketsByPlayer.size > 0 || this.leftSockets().length > 0) {
        await this.state.storage.setAlarm(nextCheck);
        return;
      }
      const idleFor = now - this.lastActivity;
      if (idleFor < IDLE_TIMEOUT_MS) {
        // The last socket went recently — re-arm for the remaining window.
        await this.state.storage.setAlarm(now + (IDLE_TIMEOUT_MS - idleFor));
        return;
      }
      // Write the record once more so its activity clock reflects the last
      // message or close (only commits persist otherwise), then release.
      this.persist();
      this.releaseRoom();
      await this.state.storage.setAlarm(this.lastActivityOr(now) + PURGE_AFTER_MS);
      return;
    }
    // Already released (or a fresh instance woken just for this alarm): the
    // only remaining question is the purge, judged by the record's own clock.
    const saved = await this.state.storage.get<PersistedRoom>(ROOM_STORAGE_KEY);
    const issued = await this.state.storage.get<IssuedRoom>(ISSUED_STORAGE_KEY);
    // The room was last used at its record's activity clock, else (no match
    // saved: never played, or finished) at the marker's.
    const lastUsed = saved?.lastActivity ?? issued?.lastUsed;
    if (lastUsed === undefined) return; // nothing to sweep
    const idleFor = now - lastUsed;
    if (idleFor >= PURGE_AFTER_MS) {
      // Record and marker go together: the URL stops working.
      await this.state.storage.delete([ROOM_STORAGE_KEY, ISSUED_STORAGE_KEY]);
      logEvent('room-purged', { room: saved ? `${saved.gameId}:${saved.matchId}` : issued ? `${issued.gameId}:${issued.matchId}` : null });
      return;
    }
    await this.state.storage.setAlarm(now + (PURGE_AFTER_MS - idleFor));
  }

  /** The room's activity clock, or `fallback` before anything happened. */
  private lastActivityOr(fallback: number): number {
    return this.lastActivity > 0 ? this.lastActivity : fallback;
  }

  /** When `ws` was last heard from: its last message or the runtime's last keepalive. */
  private lastHeard(ws: WebSocket): number {
    const message = attachmentOf(ws)?.lastSeen ?? 0;
    let keepalive = 0;
    try {
      keepalive = this.state.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    } catch {
      /* not a hibernatable socket */
    }
    return Math.max(message, keepalive);
  }

  /**
   * Close a socket the sweep found silent. Its player is away (a seated
   * human's grace starts), but a server-side close is not activity: the
   * room's clock and the record stay where the player left them.
   */
  private dropSilentSocket(ws: WebSocket, playerId: string): void {
    this.socketsByPlayer.delete(playerId);
    this.spectatorSockets.delete(playerId);
    this.server?.disconnect(playerId);
    this.steward?.noteDisconnect(playerId);
    logEvent('socket-idle', { room: this.matchKey, player: playerTag(playerId) });
    try {
      ws.close(1001, 'idle timeout');
    } catch {
      /* already closing/closed */
    }
  }

  // ─── Hibernation ─────────────────────────────────────────────────────────

  /**
   * Rebuild a room evicted while its sockets stayed open (see the header).
   * A no-op when the room is live or no socket is open. Runs under
   * `blockConcurrencyWhile`, like the boot, so the events queued behind it
   * find the room up.
   */
  private async wakeIfHibernated(also?: WebSocket): Promise<void> {
    if (this.server !== null) return;
    const sockets = this.state.getWebSockets();
    if (also !== undefined && !sockets.includes(also)) sockets.push(also);
    if (sockets.length === 0) return;
    await this.state.blockConcurrencyWhile(() => this.wake(sockets));
  }

  private async wake(sockets: WebSocket[]): Promise<void> {
    if (this.server !== null) return;
    const live: [WebSocket, SocketAttachment][] = [];
    for (const ws of sockets) {
      const a = attachmentOf(ws);
      if (a !== null && a.released) continue; // closing already
      if (a === null) {
        // Not one of ours (or unreadable): it cannot be re-attached.
        try {
          ws.close(1011, 'internal error');
        } catch {
          /* already closed */
        }
      } else if (a.over) {
        // The match it watched ended and the post-match release was lost
        // with the eviction: do what it would have done.
        try {
          ws.close(1000, 'match over');
        } catch {
          /* already closed */
        }
      } else {
        live.push([ws, a]);
      }
    }
    const first = live[0]?.[1];
    if (first === undefined) return;
    // A socket whose player left the table (and has not identified itself
    // since) helps decide which room to rebuild, but gets no sink: the seat
    // may be a stand-in's now, and a sink would stand it down for nobody.
    const attachable = live.filter(([, a]) => a.left !== true);
    const saved = await this.state.storage.get<PersistedRoom>(ROOM_STORAGE_KEY);
    const restored =
      saved !== undefined &&
      saved.version === 1 &&
      saved.gameId === first.gameId &&
      saved.matchId === first.matchId &&
      this.restoreRoom(saved);
    if (!restored) {
      // No usable record: nobody held a seat (only watchers, or a socket that
      // never joined). The sockets were admitted, so no marker check.
      this.botCount = first.botCount;
      this.seats = first.seats;
      this.rules = first.rules;
      this.bootServer(first.gameId, first.matchId);
    }
    // (`this.server` was set by the restore or the boot above.)
    const server = this.server as InProcessServer | null;
    for (const [, a] of live) this.lastActivity = Math.max(this.lastActivity, a.lastSeen);
    for (const [ws, a] of attachable) {
      this.attachSink(ws, a.playerId, a.spectator);
      if (a.watching) server?.resubscribe(a.playerId);
    }
    logEvent('room-woken', { room: this.matchKey, sockets: attachable.length, restored });
  }

  /** Hibernation API: a message on one of this room's sockets. */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (this.server === null) await this.wakeIfHibernated(ws);
    this.onMessage(ws, message);
  }

  /** Hibernation API: the client closed its socket. */
  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // The close answering a release (idle, match over, purge) is not an
    // event for a room that no longer exists.
    const closing = attachmentOf(ws);
    if (this.server === null && closing?.released !== true && closing?.left !== true) await this.wakeIfHibernated(ws);
    const playerId = closing?.playerId ?? '';
    logEvent('socket-close', { room: this.matchKey, player: playerTag(playerId), code, reason });
    this.releaseSocket(ws, playerId);
    try {
      ws.close(code === 1005 ? 1000 : code, reason); // complete the closing handshake
    } catch {
      /* already closed */
    }
  }

  /** Hibernation API: the socket failed; the runtime follows up with a close. */
  async webSocketError(ws: WebSocket): Promise<void> {
    if (this.server === null && attachmentOf(ws)?.released !== true) await this.wakeIfHibernated(ws);
    this.releaseSocket(ws, attachmentOf(ws)?.playerId ?? '');
  }

  /** `POST /issue` from create-match: record that this room exists (D3). */
  private async issue(url: URL): Promise<Response> {
    const gameId = url.searchParams.get('gameId') ?? '';
    const matchId = url.searchParams.get('matchId') ?? '';
    if (gameById(gameId) === null || matchId === '') {
      return new Response('bad issue request', { status: 400 });
    }
    const marker: IssuedRoom = {
      version: 1,
      gameId,
      matchId,
      botCount: parseBotCount(url.searchParams.get('bots')),
      ...(parseSeats(gameId, url.searchParams.get('seats')) !== undefined ? { seats: parseSeats(gameId, url.searchParams.get('seats'))! } : {}),
      ...(parseRules(gameId, url.searchParams.get('rules')) !== undefined ? { rules: parseRules(gameId, url.searchParams.get('rules'))! } : {}),
      lastUsed: Date.now(),
    };
    await this.state.storage.put(ISSUED_STORAGE_KEY, marker);
    // An issued room nobody ever joins is swept like an idle one.
    await this.state.storage.setAlarm(Date.now() + PURGE_AFTER_MS);
    return new Response(null, { status: 204 });
  }

  /** `POST /purge` from the Worker's admin route: forget this room entirely. */
  private async purge(): Promise<Response> {
    const room = this.matchKey;
    this.releaseRoom(1000, 'room purged');
    await this.state.storage.delete([ROOM_STORAGE_KEY, ISSUED_STORAGE_KEY]);
    await this.state.storage.deleteAlarm();
    logEvent('room-purged', { room, reason: 'admin' });
    return new Response(null, { status: 204 });
  }

  /** Close sockets and drop the live room; the persisted record is untouched. */
  private releaseRoom(code = 1001, reason = 'idle timeout'): void {
    if (this.postMatchTimer !== null) {
      clearTimeout(this.postMatchTimer);
      this.postMatchTimer = null;
    }
    // Forget the sockets BEFORE closing them: their close events route through
    // releaseSocket, whose "still the active socket?" guard must fail here —
    // otherwise a server-initiated close would count as player activity and
    // push the record's clock (and the purge) out by a sweep interval.
    // Every open socket, including one a hibernated instance never re-attached.
    const sockets = [...new Set([...this.socketsByPlayer.values(), ...this.state.getWebSockets()])];
    this.socketsByPlayer.clear();
    this.spectatorSockets.clear();
    for (const ws of sockets) {
      updateAttachment(ws, { released: true });
      try {
        ws.close(code, reason);
      } catch {
        /* already closing/closed */
      }
    }
    this.botFill?.stop();
    this.botFill = null;
    this.botIds = [];
    this.steward?.stop();
    this.steward = null;
    this.server?.dispose();
    this.server = null;
    this.matchKey = null;
    this.gameId = null;
    this.matchId = null;
    this.def = null;
  }

  /** Record inbound activity (connect / message) for the idle sweep. */
  private markActivity(): void {
    this.lastActivity = Date.now();
  }

  // ─── Internals ───────────────────────────────────────────────────────────

  private bootServer(gameId: string, matchId: string): void {
    const def = roomDef(gameId, this.seats);
    if (def === null) {
      // Caller validated gameId in fetch(), so this should be unreachable.
      throw new Error(`MatchRoom.bootServer: unknown gameId ${gameId}`);
    }
    this.matchKey = `${gameId}:${matchId}`;
    this.gameId = gameId;
    this.matchId = matchId;
    this.def = def;
    this.server = new InProcessServer(this.serverOptions(def));
    this.steward = attachSeatSteward(this.server, this.stewardOptions(def));
  }

  /**
   * Rebuild the live room from its persisted record. Returns false if the
   * record can't be used (unknown game, snapshot rejected), leaving the
   * instance untouched so the caller can boot fresh.
   */
  private restoreRoom(saved: PersistedRoom): boolean {
    const def = roomDef(saved.gameId, saved.seats);
    if (def === null) return false;
    // A concluded match is not worth restoring: every seat is still bound, so
    // a friend reopening the invite link would get `table-full` for a day.
    // Boot fresh instead — the room URL becomes a new match, as it always did
    // once the old room had been evicted.
    if (saved.snapshot.match.winners !== null) return false;
    let server: InProcessServer;
    try {
      server = InProcessServer.restore(this.serverOptions(def), saved.snapshot);
    } catch (err) {
      logError('restore-failed', { room: `${saved.gameId}:${saved.matchId}`, err: errorMessage(err) });
      return false;
    }
    this.matchKey = `${saved.gameId}:${saved.matchId}`;
    this.gameId = saved.gameId;
    this.matchId = saved.matchId;
    this.def = def;
    this.botCount = saved.botCount;
    this.seats = saved.seats;
    this.rules = saved.rules;
    this.lastActivity = saved.lastActivity;
    this.server = server;
    this.botIds = saved.botIds;
    if (saved.botIds.length > 0) {
      this.botFill = fillSeatsWithBots(server, {
        ...this.botFillOptions(def),
        count: saved.botIds.length,
        resume: saved.botIds,
      });
    }
    // Every human is away until they reconnect: start their grace now. The
    // connection that triggered this restore cancels its own a moment later
    // (attachSink → noteReconnect). A seat whose grace had already run out
    // when the record was written is taken over again at once (R3).
    this.steward = attachSeatSteward(server, this.stewardOptions(def));
    this.steward.armAllAway(saved.standIns ?? []);
    logEvent('room-restored', {
      room: this.matchKey,
      stateVersion: saved.snapshot.stateVersion,
      seated: saved.snapshot.seatBindings.length,
      standIns: (saved.standIns ?? []).length,
    });
    return true;
  }

  private stewardOptions(def: GameDef) {
    return {
      def,
      strategy: serverBotFor(def, { search: this.botSearch }),
      awayGraceMs: AWAY_GRACE_MS,
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      moveDelayMs: BOT_MOVE_DELAY_MS,
      onError: (err: unknown, playerId: string) => {
        logError('stand-in-move-failed', { room: this.matchKey, player: playerTag(playerId), err: errorMessage(err) });
      },
      // Each is a change to what the record carries (`standIns`); the seat
      // itself may not commit anything for a while (a stand-in off turn).
      onTakeover: (playerId: string, seat: number) => {
        logEvent('stand-in', { room: this.matchKey, player: playerTag(playerId), seat });
        this.persist();
      },
      onStandDown: (playerId: string, seat: number) => {
        logEvent('stand-down', { room: this.matchKey, player: playerTag(playerId), seat });
        this.persist();
      },
      onDeferred: (playerId: string, seat: number) => {
        logEvent('stand-in-deferred', { room: this.matchKey, player: playerTag(playerId), seat });
        this.persist();
      },
    };
  }

  private serverOptions(def: GameDef) {
    // The deal seed must NOT be derivable from the match URL: the shuffle
    // (mulberry32 + dealHand) ships in the open-source client, so a seed
    // hashed from `${gameId}:${matchId}` (as an earlier version did) let any
    // participant recompute all four hands of every deal locally — defeating
    // the "PRNG seed: server-only" row of the STAGE3_PROTOCOL trust model.
    // On a restore the snapshot's own PRNG state takes precedence, so the
    // stream continues where it left off; this fresh seed only ever seeds a
    // brand-new room.
    return {
      def,
      rng: mulberry32(crypto.getRandomValues(new Uint32Array(1))[0]!),
      handSummaryMs: HAND_SUMMARY_MS,
      // A fresh room plays the house rules it was issued with; a restored one keeps its snapshot's.
      ...(this.rules !== undefined ? { houseRules: decodeHouseRules(def, this.rules) ?? {} } : {}),
      onCommit: () => {
        this.noteBotEngine(def);
        this.persist();
      },
      // A sink that throws (every socket sink guards its own send, so this
      // is a bot client's bug) is logged; the broadcast reaches the others.
      onSinkError: (err: unknown, playerId: string) => {
        logError('sink-threw', { room: this.matchKey, player: playerTag(playerId), err: errorMessage(err) });
      },
      // Players choose their chairs before the first deal, and a table two
      // people share waits for one of them to deal (wire v14). "Deal now" at
      // a table with open chairs seats bots in them.
      seating: true,
      onStartRequested: (free: number) => this.fillOpenChairs(free),
    };
  }

  /** The engine line has been logged for this live room. */
  private botEngineLogged = false;

  /**
   * Log, once per live room, what is choosing the searching bots' cards. A
   * room whose line reads `rules` or `in-house` has bots playing far below
   * strength (the solver did not load): docs/RUNBOOK.md.
   */
  private noteBotEngine(def: GameDef): void {
    if (this.botEngineLogged || !this.botSearch || !def.botHints.useDoubleDummy) return;
    const search = serverBotSearch();
    if (search === null) return;
    this.botEngineLogged = true;
    (search.engine === 'dds' ? logEvent : logError)('bot-engine', { room: this.matchKey, engine: search.engine, layouts: search.layouts });
  }

  private botFillOptions(def: GameDef) {
    return {
      def,
      // The bot the game recommends to a player alone (the Forecaster; Bridge: the
      // Strategist, not the rules), so a table here plays as one there does.
      strategy: serverBotFor(def, { search: this.botSearch }),
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      moveDelayMs: BOT_MOVE_DELAY_MS,
      onError: (err: unknown, botId: string) => {
        logError('bot-move-failed', { room: this.matchKey, bot: playerTag(botId), err: errorMessage(err) });
      },
    };
  }

  /**
   * Write the room record. Called by the server after every committed change
   * (synchronously, inside the reducer); the storage write is fire-and-forget
   * — Durable Object storage coalesces writes and the output gate holds
   * outbound messages until they're durable, so clients never observe a
   * state the record doesn't have.
   */
  private persist(): void {
    const server = this.server;
    if (server === null || this.gameId === null || this.matchId === null) return;
    const logFailure = (err: unknown): void => {
      logError('persist-failed', { room: this.matchKey, err: errorMessage(err) });
    };
    // A failed write means the record is behind what the clients were told
    // (D7, S6). Drop the live room: every socket closes 1011, the clients
    // reconnect, and the next connection restores from the last good record —
    // a short rewind everyone sees, rather than a table that silently cannot
    // survive a restart.
    const onWriteFailure = (err: unknown): void => {
      logFailure(err);
      if (this.server === server) this.releaseRoom(1011, 'storage unavailable');
    };
    if (server.isOver()) {
      // The match is done: the live instance still replays `matchOver` to
      // anyone who reconnects, but there is nothing to resume after a restart
      // (see restoreRoom). Drop the record so the room URL can host a new match.
      // One line per finished match, so the weekly tally (docs/RUNBOOK.md) can
      // count completed matches; an `abandon` has its own line just before.
      if (this.postMatchTimer === null) logEvent('match-over', { room: this.matchKey });
      this.state.storage.delete(ROOM_STORAGE_KEY).catch(logFailure);
      // The room was just used: the marker's clock moves, so the purge counts
      // from the end of this match, not from when the room was issued.
      void this.touchIssued().catch(logFailure);
      // And release the live room a minute from now, so the URL is free for a
      // new match even while the players' tabs stay open (their clients close
      // on this instead of reconnecting — useRemoteMatch).
      // A wake after an eviction closes these sockets instead (see wake()).
      for (const ws of this.socketsByPlayer.values()) updateAttachment(ws, { over: true });
      if (this.postMatchTimer === null) {
        this.postMatchTimer = setTimeout(() => {
          this.postMatchTimer = null;
          this.releaseRoom(1000, 'match over');
        }, POST_MATCH_RELEASE_MS);
      }
      return;
    }
    // Nobody holds a seat (a spectator-only room, or the last seat left
    // before the deal): there is nothing to resume, and a stored record would
    // re-bind whoever left. Keep storage empty instead.
    if (server.seatedCount() === 0) {
      this.state.storage.delete(ROOM_STORAGE_KEY).catch(logFailure);
      return;
    }
    const record: PersistedRoom = {
      version: 1,
      gameId: this.gameId,
      matchId: this.matchId,
      botCount: this.botCount,
      ...(this.seats !== undefined ? { seats: this.seats } : {}),
      ...(this.rules !== undefined ? { rules: this.rules } : {}),
      botIds: this.botIds,
      standIns: this.steward?.expiredAway() ?? [],
      lastActivity: this.lastActivity,
      snapshot: server.snapshot(),
    };
    this.state.storage.put(ROOM_STORAGE_KEY, record).catch(onWriteFailure);
  }

  /** Move the issued marker's `lastUsed` to now (when there is one). */
  private async touchIssued(): Promise<void> {
    const issued = await this.state.storage.get<IssuedRoom>(ISSUED_STORAGE_KEY);
    if (issued !== undefined) {
      await this.state.storage.put(ISSUED_STORAGE_KEY, { ...issued, lastUsed: Date.now() });
    }
  }

  /** A freshly upgraded socket: activity, the idle alarm, and its sink. */
  private openSocket(ws: WebSocket, playerId: string, asSpectator: boolean): void {
    if (this.server === null) return;
    // Record activity and (re-)arm the idle sweep. setAlarm overwrites any
    // pending alarm, so we arm on connect; the alarm handler re-arms itself
    // from the sockets' own clocks, so a busy match doesn't write storage on
    // every move.
    this.markActivity();
    void this.state.storage.setAlarm(Date.now() + IDLE_TIMEOUT_MS);
    logEvent('socket-open', {
      room: this.matchKey,
      player: playerTag(playerId),
      sockets: this.socketsByPlayer.size + (this.socketsByPlayer.has(playerId) ? 0 : 1),
    });
    this.attachSink(ws, playerId, asSpectator);
  }

  /**
   * Make `ws` the sink for `playerId`: at connect, on a wake, and again on
   * any identifying message (join / rejoin / spectate) that finds it is not —
   * a `leave` on this socket gave the sink up, and a `join` after it on the
   * same socket must get its welcome (K8; WsServer has always done this).
   */
  private attachSink(ws: WebSocket, playerId: string, asSpectator: boolean): void {
    const server = this.server;
    if (server === null) return;
    // If a previous socket is still bound to this playerId, evict it so the
    // new socket becomes the sole sink. Its `close` will fire later but the
    // guard in releaseSocket keeps it from disconnecting this one.
    const previous = this.socketsByPlayer.get(playerId);
    if (previous !== undefined && previous !== ws) {
      // Released, like a socket the room closed: a wake must never hand it a
      // sink again, and its late close must not wake the room (R1's server
      // half; the browser treats the 4000 as terminal on its side).
      updateAttachment(previous, { released: true });
      try {
        previous.close(4000, 'superseded by reconnect');
      } catch {
        /* already closing/closed */
      }
    }
    this.socketsByPlayer.set(playerId, ws);
    if (asSpectator) this.spectatorSockets.add(playerId);
    else this.spectatorSockets.delete(playerId);
    if (attachmentOf(ws)?.left === true) updateAttachment(ws, { left: false });

    // The player is back (or was never away): cancel a running grace or
    // stand the stand-in down BEFORE this socket becomes the sink.
    this.steward?.noteReconnect(playerId);

    // Sink: server → this WebSocket. The runtime owns ws.send; we just
    // adapt the typed ServerMessage.
    server.connect(playerId, (msg: ServerMessage) => {
      try {
        ws.send(encodeServer(msg));
      } catch (err) {
        // Socket is closing/closed — drop the sink so future sends
        // don't try again. Seat binding stays so rejoin works.
        // Log for observability: Workers' runtime forwards console.error
        // into `wrangler tail`. Includes the kind so a stuck or
        // over-broadcasting server is debuggable.
        logError('send-failed', {
          room: this.matchKey,
          player: playerTag(playerId),
          kind: msg.kind,
          err: errorMessage(err),
        });
        this.releaseSocket(ws, playerId);
      }
    });
  }

  /** Inbound: WebSocket → server.handle. */
  private onMessage(ws: WebSocket, data: string | ArrayBuffer): void {
    const server = this.server;
    const attachment = attachmentOf(ws);
    if (server === null || attachment === null) {
      try {
        ws.close(1011, 'internal error');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    const { playerId, spectator: asSpectator } = attachment;
    this.markActivity();
    updateAttachment(ws, { lastSeen: this.lastActivity });
    // The runtime answers the keepalive itself; this is the fallback for a
    // runtime (or a test) without auto-response. It costs no budget.
    if (data === KEEPALIVE_REQUEST) {
      try {
        ws.send(KEEPALIVE_RESPONSE);
      } catch {
        /* closing */
      }
      return;
    }
    let budget = this.budgets.get(ws);
    if (budget === undefined) {
      budget = new MessageBudget();
      this.budgets.set(ws, budget);
    }
    if (!budget.take()) {
      logError('rate-limited', { room: this.matchKey, player: playerTag(playerId) });
      try {
        ws.close(1008, 'too many messages');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    // Reject oversize frames at the transport boundary. Measure UTF-8 BYTES
    // for both branches: a string frame's UTF-16 `.length` UNDER-counts bytes
    // for multi-byte characters, so the old length check let oversized frames
    // through. ArrayBuffer.byteLength is already exact.
    const frameBytes =
      data instanceof ArrayBuffer
        ? data.byteLength
        : typeof data === 'string'
          ? new TextEncoder().encode(data).length
          : 0;
    if (frameBytes > MAX_WIRE_BYTES) {
      try {
        ws.close(1009, 'message too big');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    const raw =
      typeof data === 'string'
        ? data
        : data instanceof ArrayBuffer
          ? new TextDecoder().decode(data)
          : '';
    if (!raw) return;
    const decoded = decodeClient(raw);
    if (!decoded.ok) {
      logError('decode-failed', { room: this.matchKey, player: playerTag(playerId), code: decoded.code });
      // A handshake at another wire version gets told so before the close,
      // like WsServer: the browser maps `wire-version-mismatch` to "reload"
      // and stops reconnecting, where a bare 1003 close would have it retry
      // forever against a Worker it can no longer talk to (every deploy that
      // bumps WIRE_VERSION, and every rollback across one, hits this).
      if (decoded.code === 'wire-version-mismatch') {
        try {
          ws.send(encodeServer({ kind: 'error', code: 'wire-version-mismatch', message: decoded.message }));
        } catch {
          /* closing anyway */
        }
      }
      try {
        ws.close(1003, `decode failed: ${decoded.code}`);
      } catch {
        /* already closed */
      }
      return;
    }
    // Enforce socket identity: this socket connected as `playerId` (from the
    // URL), so it may only act as that id. The reducer keys seat lookup,
    // move authorization, and the seq cursor off the *message body's*
    // playerId — without this guard a connected client could forge
    // `playerId` to play another seat's cards, bid/pass on their behalf, or
    // `leave` their seat. Mirrors WsServer's one-socket-one-identity rule.
    if (decoded.value.playerId !== playerId) {
      logError('player-mismatch', {
        room: this.matchKey,
        player: playerTag(playerId),
        claimed: playerTag(decoded.value.playerId),
        kind: decoded.value.kind,
      });
      try {
        ws.close(1008, 'playerId mismatch');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    const kind = decoded.value.kind;
    // A socket that declared itself a spectator at the upgrade came in on
    // the spectator allowance; it may not take a seat (D5).
    if (asSpectator && (kind === 'join' || kind === 'rejoin')) {
      try {
        ws.close(1008, 'spectator socket cannot take a seat');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    if (
      (kind === 'join' || kind === 'rejoin' || kind === 'spectate') &&
      this.socketsByPlayer.get(playerId) !== ws
    ) {
      this.attachSink(ws, playerId, asSpectator);
    }
    // Contain a reducer throw to this socket. validateMove already converts an
    // InvalidMoveError into a wire error, but any OTHER engine throw (a
    // scoring / deal invariant during the hand-end transition) would escape
    // the handler uncaught and surface as an unhandled exception, tearing
    // down the connection/DO instead of a clean per-socket failure.
    try {
      server.handle(decoded.value);
    } catch (err) {
      logError('handle-threw', {
        room: this.matchKey,
        player: playerTag(playerId),
        kind: decoded.value.kind,
        stateVersion: server.snapshot().stateVersion,
        err: errorMessage(err),
      });
      try {
        ws.close(1011, 'internal error');
      } catch {
        /* already closing/closed */
      }
      return;
    }
    // Handshakes and exits, one line each: who, which seat it landed on.
    if (kind === 'join' || kind === 'rejoin' || kind === 'spectate' || kind === 'leave' || kind === 'abandon' || kind === 'sit' || kind === 'start') {
      const seat = server.seatOf(playerId);
      logEvent(kind, {
        room: this.matchKey,
        player: playerTag(playerId),
        seat: seat ?? null,
        seated: server.seatedCount(),
        over: server.isOver(),
      });
    }
    // Remember a watcher's subscription for a wake (it is not in the snapshot).
    if (kind === 'spectate' && server.seatOf(playerId) === undefined) {
      updateAttachment(ws, { watching: true });
    }
    // A `leave` gave up this socket's claim on the id: the server dropped
    // the sink, and mid-match a stand-in now owns it. Forget the socket so
    // its eventual close cannot disconnect the stand-in's sink.
    if (kind === 'leave' && this.socketsByPlayer.get(playerId) === ws) {
      this.socketsByPlayer.delete(playerId);
      this.spectatorSockets.delete(playerId);
      updateAttachment(ws, { watching: false, left: true });
    }
    // A human is seated — top the table up with the configured bots so the
    // match can deal without waiting for four real connections.
    if (kind === 'join') this.maybeFillBots();
  }

  /**
   * Seat the configured number of bots, once, after at least one human has
   * taken a seat. Clamped to the free seats so a room created with `bots=2`
   * still leaves a chair for a second human. Bots never fill an empty room:
   * a join that bounced (version mismatch, table full) leaves seatedCount at
   * zero and defers the fill to the next successful join.
   */
  private maybeFillBots(): void {
    const server = this.server;
    if (server === null || this.def === null) return;
    if (this.botFill !== null || this.botCount === 0) return;
    const seated = server.seatedCount();
    if (seated === 0) return;
    const count = Math.min(this.botCount, server.tableSize() - seated);
    if (count <= 0) return;
    const options = this.botFillOptions(this.def);
    this.botIds = mintBotIds(count, options.seed);
    this.botFill = fillSeatsWithBots(server, { ...options, count, ids: this.botIds });
  }

  /**
   * A player asked to deal with chairs still open: seat a bot in each. These
   * join the room's bots (`botIds`), so a restore resumes them with the rest.
   */
  private fillOpenChairs(free: number): void {
    const server = this.server;
    if (server === null || this.def === null || free <= 0) return;
    const options = this.botFillOptions(this.def);
    const taken = new Set(this.botIds);
    const ids = mintBotIds(free, options.seed).map((id, i) => (taken.has(id) ? `${id}-${i}` : id));
    const earlier = this.botFill;
    this.botIds = [...this.botIds, ...ids];
    this.botCount = this.botIds.length;
    const added = fillSeatsWithBots(server, { ...options, count: ids.length, ids });
    this.botFill = {
      botIds: this.botIds,
      stop: () => {
        earlier?.stop();
        added.stop();
      },
    };
    logEvent('fill-open-chairs', { room: this.matchKey, bots: ids.length });
  }

  /** Open sockets whose player sent `leave` and has not identified itself since. */
  private leftSockets(): WebSocket[] {
    const active = new Set(this.socketsByPlayer.values());
    return this.state.getWebSockets().filter((ws) => {
      if (active.has(ws)) return false;
      const a = attachmentOf(ws);
      return a !== null && a.left === true && !a.released;
    });
  }

  /**
   * Release `ws` as the sink for `playerId` — but only if it is still the
   * active socket. A superseded socket closing later must not tear down the
   * reconnecting socket's binding. The seat binding survives either way so a
   * `rejoin` can resume.
   */
  private releaseSocket(ws: WebSocket, playerId: string): void {
    if (this.socketsByPlayer.get(playerId) !== ws) return;
    this.socketsByPlayer.delete(playerId);
    this.spectatorSockets.delete(playerId);
    this.server?.disconnect(playerId);
    // A seated human's drop starts the away grace (spectators and bots: no-op).
    this.steward?.noteDisconnect(playerId);
    // Record the activity clock at the moment a player leaves: pings don't
    // persist, so without this a table that idled with tabs open would look
    // to the purge like it went silent at its last move.
    this.markActivity();
    this.persist();
  }
}
