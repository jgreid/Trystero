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
import type { GameId } from './gameCatalog.js';
import type { BotSpeed } from './names.js';

const STORAGE_KEY = 'trystero:v1';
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

export const DEFAULT_SETTINGS: SettingsSnapshot = {
  gameId: 'whist',
  seats: ['human', 'tactician', 'tactician', 'tactician'],
  botSpeed: 'normal',
  theme: 'night',
  reducedMotion: false,
  showAllHands: false,
  showBotReasoning: false,
  showBotSpeech: true,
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
    return parsed;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[persistence] failed to load; resetting', err);
    return null;
  }
}

export function saveState(state: PersistedState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[persistence] save failed', err);
  }
}

export function clearMatchSnapshot(): void {
  const cur = loadState();
  if (cur === null) return;
  const { game: _game, ...rest } = cur;
  saveState({ ...rest, version: SCHEMA_VERSION });
}

// ─── Validation ────────────────────────────────────────────────────────────

function isValidPersisted(x: unknown): x is PersistedState {
  if (!isObject(x)) return false;
  if (x.version !== SCHEMA_VERSION) return false;
  if (!isObject(x.settings)) return false;
  // Coarse validation — the deeper shape is validated implicitly when we try
  // to dispatch on it. A more thorough check could mirror the engine types,
  // but that adds maintenance burden vs. the very low malicious-input surface
  // here (it's the user's own browser).
  return true;
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}
