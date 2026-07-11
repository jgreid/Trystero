// Versioned localStorage persistence.
//
// One key, one blob: `trystero:v1`. The shape is:
//
//   {
//     version: 1,
//     settings: SettingsSnapshot,
//     game?: { match: MatchState; hand: HandState }
//   }
//
// If the version doesn't match (future schema bump), the slate gets wiped and
// the user starts fresh.

import type { HandState, MatchState } from '../../core/types.js';
import { GAMES } from '../../games/index.js';
import type { GameId } from './gameCatalog.js';
import { BOT_SPEED_MS, type BotSpeed } from './names.js';

export const STORAGE_KEY = 'trystero:v1';
const SCHEMA_VERSION = 1;

export type SeatStrategyId =
  | 'human'
  | 'random'
  | 'saboteur'
  | 'tactician'
  | 'specialist'
  | 'forecaster'
  | 'strategist';

export type Theme = 'night' | 'light';

/**
 * Match driver mode.
 *   - 'local': useMatch runs the engine locally; bots are policies in this tab.
 *   - 'remote': useRemoteMatch consumes a server-authoritative wire transport.
 *
 * Defaults to 'local'. Switch via Settings → Network; the user supplies a
 * WebSocket URL pointing at a deployed worker (see worker/ + STAGE3_PROTOCOL).
 */
export type MatchMode = 'local' | 'remote';

export interface SettingsSnapshot {
  readonly gameId: GameId;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly targetScore?: number;
  readonly botSpeed: BotSpeed;
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  readonly showAllHands: boolean;
  readonly showBotReasoning: boolean;
  readonly showBotSpeech: boolean;
  /**
   * Observation-mode pause flag. When true and seat 0 is a bot, the bot turn
   * driver is gated until the user clicks Step or Resume. Ignored when seat 0
   * is human.
   */
  readonly paused: boolean;
  /** Local engine vs. server-authoritative wire mode. Defaults to 'local'. */
  readonly mode: MatchMode;
  /** WebSocket URL for remote mode. Empty string when unset. */
  readonly remoteUrl: string;
  /**
   * Lobby server address for create-match (the deployed Worker's origin,
   * e.g. "http://127.0.0.1:8787"). Empty string when unset.
   */
  readonly lobbyUrl: string;
}

export interface MatchSnapshot {
  readonly match: MatchState;
  readonly hand: HandState;
}

export interface PersistedState {
  readonly version: typeof SCHEMA_VERSION;
  readonly settings: SettingsSnapshot;
  readonly game?: MatchSnapshot;
}

/**
 * Per-game recommended bot for the non-human seats. Most games play well with
 * the rule-based Tactician; Bridge rewards real calculation, so it recommends
 * the Strategist (double-dummy PIMC card play). Switching games upgrades any
 * seat still on the previous game's recommendation to the new one, so picking
 * Bridge gives strong opponents out of the box without clobbering a seat the
 * user set on purpose. See SettingsModal.setGameId.
 */
export const RECOMMENDED_BOT: Readonly<Record<GameId, SeatStrategyId>> = {
  sloppySeconds: 'tactician',
  whist: 'tactician',
  ohHell: 'tactician',
  hearts: 'tactician',
  wizard: 'tactician',
  diminishingWhist: 'tactician',
  spades: 'tactician',
  bridge: 'strategist',
  bridgeImps: 'strategist',
};

/**
 * Switch the selected game, upgrading bot seats still on the *previous* game's
 * recommended bot to the new game's recommendation. Human seats and bots the
 * user deliberately set to something else are left untouched. This is what
 * makes Bridge default to the Strategist's double-dummy play without clobbering
 * an explicit choice. Used by every game-switch path (Welcome modal, Settings).
 */
export function withGameSwitch(settings: SettingsSnapshot, gameId: GameId): SettingsSnapshot {
  const prevRec = RECOMMENDED_BOT[settings.gameId];
  const nextRec = RECOMMENDED_BOT[gameId];
  const seats = settings.seats.map((s) =>
    s !== 'human' && s === prevRec ? nextRec : s,
  ) as [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  return { ...settings, gameId, seats };
}

export const DEFAULT_SETTINGS: SettingsSnapshot = {
  gameId: 'whist',
  seats: ['human', 'tactician', 'tactician', 'tactician'],
  botSpeed: 'normal',
  theme: 'night',
  reducedMotion: false,
  showAllHands: false,
  showBotReasoning: false,
  showBotSpeech: true,
  paused: false,
  mode: 'local',
  remoteUrl: '',
  lobbyUrl: '',
};

// ─── I/O ────────────────────────────────────────────────────────────────────

export function loadState(): PersistedState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPersisted(parsed)) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    // The GAME snapshot is validated strictly above (reject → fresh deal),
    // but SETTINGS skew is repaired field-by-field instead: a save from an
    // older/renamed build with an unshipped gameId, unknown seat strategy, or
    // bad botSpeed would otherwise crash at mount (GAME_CATALOG[gameId].def,
    // resolveBot throw) or silently misbehave (NaN bot delay) — and rejecting
    // the whole blob would throw away a healthy match over a cosmetic field.
    return { ...parsed, settings: sanitizeSettings(parsed.settings) };
  } catch (err) {
     
    console.warn('[persistence] failed to load; resetting', err);
    return null;
  }
}

export function saveState(state: PersistedState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
     
    console.warn('[persistence] save failed', err);
  }
}

// ─── Validation ────────────────────────────────────────────────────────────

const VALID_PHASE_KINDS = new Set(['bidding', 'auction', 'passing', 'playing', 'scoring']);

function isValidPersisted(x: unknown): x is PersistedState {
  if (!isObject(x)) return false;
  if (x.version !== SCHEMA_VERSION) return false;
  if (!isObject(x.settings)) return false;
  // If game is present, verify the engine-state shape we care about. Garbage
  // here would crash useMatch on the first applyMove, so reject early and
  // fall back to a fresh deal.
  if (x.game !== undefined) {
    if (!isObject(x.game)) return false;
    if (!isValidMatchShape(x.game.match)) return false;
    if (!isValidHandShape(x.game.hand)) return false;
  }
  return true;
}

function isValidMatchShape(x: unknown): boolean {
  if (!isObject(x)) return false;
  if (typeof x.defId !== 'string') return false;
  // The defId must name a game we still ship. A save from an older/renamed build
  // (version skew) whose game no longer exists would otherwise pass shape
  // validation and then hard-crash useMatch, which looks the def up by id. Reject
  // it here so load() falls back to a fresh deal, exactly like a version mismatch.
  if (!(x.defId in GAMES)) return false;
  if (typeof x.targetScore !== 'number') return false;
  if (!Array.isArray(x.cumulativeScores) || x.cumulativeScores.length !== 4) return false;
  return true;
}

function isValidHandShape(x: unknown): boolean {
  if (!isObject(x)) return false;
  if (typeof x.handNumber !== 'number') return false;
  if (!isObject(x.phase) || typeof x.phase.kind !== 'string') return false;
  if (!VALID_PHASE_KINDS.has(x.phase.kind)) return false;
  if (!Array.isArray(x.hands) || x.hands.length !== 4) return false;
  // Each seat's hand must itself be an array — a shape-valid-but-corrupt blob
  // with non-array entries would pass the length check and then crash the first
  // render on `hands[i].length`. Same for completedTricks, read by scoreboards.
  if (!x.hands.every(Array.isArray)) return false;
  if (!Array.isArray(x.completedTricks)) return false;
  // `bids` is iterated by useReplayRecorder.snapshotKey; a non-array here would
  // crash on resume just like a bad `hands`.
  if (!Array.isArray(x.bids)) return false;
  return true;
}

const SEAT_STRATEGIES: ReadonlySet<string> = new Set<SeatStrategyId>([
  'human',
  'random',
  'saboteur',
  'tactician',
  'specialist',
  'forecaster',
  'strategist',
]);

/** Repair persisted settings field-by-field, falling back to defaults. */
export function sanitizeSettings(x: unknown): SettingsSnapshot {
  if (!isObject(x)) return DEFAULT_SETTINGS;
  const merged = { ...DEFAULT_SETTINGS, ...x };
  const gameId: GameId =
    typeof merged.gameId === 'string' && merged.gameId in GAMES
      ? (merged.gameId as GameId)
      : DEFAULT_SETTINGS.gameId;
  const seats =
    Array.isArray(merged.seats) &&
    merged.seats.length === 4 &&
    merged.seats.every((s) => typeof s === 'string' && SEAT_STRATEGIES.has(s))
      ? (merged.seats as SettingsSnapshot['seats'])
      : DEFAULT_SETTINGS.seats;
  const botSpeed: BotSpeed =
    typeof merged.botSpeed === 'string' && merged.botSpeed in BOT_SPEED_MS
      ? (merged.botSpeed as BotSpeed)
      : DEFAULT_SETTINGS.botSpeed;
  const targetScore =
    typeof merged.targetScore === 'number' && Number.isFinite(merged.targetScore)
      ? merged.targetScore
      : undefined;
  const { targetScore: _dropped, ...rest } = merged;
  void _dropped;
  return {
    ...(rest as unknown as SettingsSnapshot),
    gameId,
    seats,
    botSpeed,
    ...(targetScore !== undefined ? { targetScore } : {}),
    remoteUrl: typeof merged.remoteUrl === 'string' ? merged.remoteUrl : '',
    lobbyUrl: typeof merged.lobbyUrl === 'string' ? merged.lobbyUrl : '',
    mode: merged.mode === 'remote' ? 'remote' : 'local',
  };
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}
