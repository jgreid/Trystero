// Persistence round-trip.
//
// The UI persists a SettingsSnapshot plus an in-progress MatchSnapshot to
// localStorage under `trystero:v1`. A reload-equivalent should restore the
// state and let play continue without invariant violations.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadState,
  saveState,
  type PersistedState,
  type SettingsSnapshot,
} from '../src/ui/data/persistence.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { whist, hearts, bridge, spades } from '../src/games/index.js';
import { tacticianBot } from '../src/bots/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState, MatchState, Move, SeatIndex } from '../src/core/types.js';

// ─── localStorage shim ─────────────────────────────────────────────────────

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
}

beforeEach(() => {
  const storage = new MemoryStorage();
  // Persistence module branches on `typeof window === 'undefined'`, so we
  // stub `window` minimally (only the `localStorage` it actually reads).
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storage },
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

// ─── Helpers ───────────────────────────────────────────────────────────────

function botPolicies() {
  return [tacticianBot, tacticianBot, tacticianBot, tacticianBot];
}

function playOneMove(
  def: typeof whist,
  state: HandState,
  rng: ReturnType<typeof mulberry32>,
): { state: HandState; move: Move } {
  const bots = botPolicies();
  if (state.phase.kind === 'bidding') {
    const seat = state.phase.bidder;
    const bot = bots[seat]!;
    const ctx = { state, def, seat, rng };
    const bid = bot.chooseBid ? bot.chooseBid(ctx) : 0;
    const move: Move = { kind: 'bid', seat, bid };
    return { state: applyMove(def, state, move), move };
  }
  if (state.phase.kind === 'passing') {
    const next = state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex;
    const bot = bots[next]!;
    const ctx = { state, def, seat: next, rng };
    const cards = bot.choosePass!(ctx);
    const move: Move = { kind: 'passSelect', seat: next, cards };
    return { state: applyMove(def, state, move), move };
  }
  if (state.phase.kind === 'playing') {
    const seat = state.phase.currentPlayer;
    const bot = bots[seat]!;
    const ctx = { state, def, seat, rng };
    const card = bot.chooseCard(ctx);
    const move: Move = { kind: 'play', seat, card };
    return { state: applyMove(def, state, move), move };
  }
  throw new Error(`unexpected phase: ${state.phase.kind}`);
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe('persistence: settings round-trip', () => {
  it('saves and reloads the default settings unchanged', () => {
    const blob: PersistedState = { version: 1, settings: DEFAULT_SETTINGS };
    saveState(blob);
    const restored = loadState();
    expect(restored).not.toBeNull();
    expect(restored?.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('saves and reloads custom settings unchanged', () => {
    const custom: SettingsSnapshot = {
      ...DEFAULT_SETTINGS,
      gameId: 'hearts',
      seats: ['human', 'strategist', 'tactician', 'forecaster'],
      targetScore: 50,
      botSpeed: 'fast',
      theme: 'light',
      reducedMotion: true,
      showAllHands: true,
      showBotReasoning: true,
      showBotSpeech: false,
    };
    saveState({ version: 1, settings: custom });
    expect(loadState()?.settings).toEqual(custom);
  });

  it('rejects mismatched schema versions', () => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 999, settings: DEFAULT_SETTINGS }),
    );
    expect(loadState()).toBeNull();
  });

  it('survives malformed JSON without throwing', () => {
    window.localStorage.setItem('trystero:v1', '{not valid json');
    expect(loadState()).toBeNull();
  });
});

describe('persistence: in-progress match round-trip', () => {
  it('preserves a mid-trick Whist hand exactly', () => {
    const rng = mulberry32(12345);
    let match: MatchState = makeMatch(whist, { targetScore: 30 });
    let hand = dealHand(whist, match, rng);
    // Play a handful of bot moves to land mid-hand.
    for (let i = 0; i < 10; i++) {
      ({ state: hand } = playOneMove(whist, hand, rng));
    }
    expect(hand.phase.kind).toBe('playing');

    const blob: PersistedState = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      game: { match, hand },
    };
    saveState(blob);
    const restored = loadState();
    expect(restored?.game).not.toBeUndefined();
    expect(restored?.game?.match).toEqual(match);
    expect(restored?.game?.hand).toEqual(hand);

    // The restored hand should accept the next bot move identically to the
    // pre-save hand. If serialization stripped anything important, applyMove
    // would diverge.
    const fresh = playOneMove(whist, hand, mulberry32(67890));
    const reloaded = playOneMove(whist, restored!.game!.hand, mulberry32(67890));
    expect(reloaded.state).toEqual(fresh.state);
  });

  it('preserves a mid-passing Hearts hand', () => {
    const rng = mulberry32(54321);
    const match = makeMatch(hearts, { targetScore: 100 });
    const dealt = dealHand(hearts, match, rng);
    // Hearts opens in passing phase (when direction != 'hold').
    expect(['passing', 'playing']).toContain(dealt.phase.kind);
    const blob: PersistedState = {
      version: 1,
      settings: { ...DEFAULT_SETTINGS, gameId: 'hearts' },
      game: { match, hand: dealt },
    };
    saveState(blob);
    const restored = loadState();
    expect(restored?.game?.hand.phase.kind).toBe(dealt.phase.kind);
    expect(restored?.game?.hand).toEqual(dealt);
  });

  it('preserves a mid-auction Bridge hand (the auction phase is a valid persisted shape)', () => {
    // Regression: VALID_PHASE_KINDS once omitted 'auction', so reloading the
    // page mid-auction wiped the board and re-dealt. A persisted auction-phase
    // HandState must round-trip intact.
    const rng = mulberry32(98765);
    const match = makeMatch(bridge, { targetScore: 500 });
    let hand = dealHand(bridge, match, rng);
    expect(hand.phase.kind).toBe('auction');
    // Make a couple of real calls so the auction is genuinely in progress.
    if (hand.phase.kind === 'auction') {
      const opener = hand.phase.toCall;
      hand = applyMove(bridge, hand, {
        kind: 'call',
        seat: opener,
        call: { kind: 'bid', level: 1, strain: 'clubs' },
      } as Move);
      const next = ((opener + 1) % 4) as SeatIndex;
      hand = applyMove(bridge, hand, { kind: 'call', seat: next, call: { kind: 'pass' } } as Move);
    }
    expect(hand.phase.kind).toBe('auction');

    saveState({
      version: 1,
      settings: { ...DEFAULT_SETTINGS, gameId: 'bridge' },
      game: { match, hand },
    });
    const restored = loadState();
    expect(restored?.game).not.toBeUndefined();
    expect(restored?.game?.hand.phase.kind).toBe('auction');
    expect(restored?.game?.hand).toEqual(hand);
  });

  it('preserves the Spades sandbag accumulator (MatchState.aux) across reload', () => {
    const rng = mulberry32(7);
    const match = { ...makeMatch(spades, { targetScore: 500 }), aux: { bags: [7, 3] } };
    const hand = dealHand(spades, match, rng);
    saveState({
      version: 1,
      settings: { ...DEFAULT_SETTINGS, gameId: 'spades' },
      game: { match, hand },
    });
    const restored = loadState();
    expect(restored?.game?.match).toEqual(match);
    expect((restored?.game?.match.aux as { bags?: number[] }).bags).toEqual([7, 3]);
  });

  it('rejects a game blob with a malformed hand', () => {
    const match = makeMatch(whist, { targetScore: 30 });
    const badBlob = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      game: { match, hand: { handNumber: 1 } /* missing phase */ },
    };
    window.localStorage.setItem('trystero:v1', JSON.stringify(badBlob));
    expect(loadState()).toBeNull();
  });

  it('rejects a game blob whose defId names a game we no longer ship', () => {
    // Version skew: a save from a build with a game that has since been removed
    // or renamed. Shape is otherwise valid, but useMatch looks the def up by id
    // and would crash on undefined — so load must reject it and start fresh.
    const state = dealHand(whist, makeMatch(whist, { targetScore: 30 }), mulberry32(1));
    const staleBlob = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      game: { match: { ...makeMatch(whist), defId: 'euchre' /* not in GAMES */ }, hand: state },
    };
    window.localStorage.setItem('trystero:v1', JSON.stringify(staleBlob));
    expect(loadState()).toBeNull();
  });
});

describe('persistence: settings version-skew is repaired, not crashed on', () => {
  // Regression: the game snapshot's defId was validated (reject → fresh deal)
  // but settings were accepted as any object — a persisted gameId for a
  // renamed/removed game crashed LocalApp at mount (GAME_CATALOG[gameId].def),
  // an unknown seat strategy threw in resolveBot, and a bad botSpeed made the
  // bot delay NaN. Skewed fields now fall back to defaults field-by-field.
  it('repairs an unshipped gameId to the default', () => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 1, settings: { ...DEFAULT_SETTINGS, gameId: 'canasta' } }),
    );
    expect(loadState()?.settings.gameId).toBe(DEFAULT_SETTINGS.gameId);
  });

  it('repairs unknown seat strategies and botSpeed while keeping healthy fields', () => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({
        version: 1,
        settings: {
          ...DEFAULT_SETTINGS,
          theme: 'light',
          seats: ['human', 'grandmaster', 'tactician', 'tactician'],
          botSpeed: 'ludicrous',
        },
      }),
    );
    const s = loadState()?.settings;
    expect(s?.seats).toEqual(DEFAULT_SETTINGS.seats);
    expect(s?.botSpeed).toBe(DEFAULT_SETTINGS.botSpeed);
    expect(s?.theme).toBe('light'); // untouched field survives the repair
  });

  it('drops a non-numeric targetScore instead of persisting it', () => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 1, settings: { ...DEFAULT_SETTINGS, targetScore: 'lots' } }),
    );
    expect(loadState()?.settings.targetScore).toBeUndefined();
  });

  it('falls back to defaults when settings is not an object at all', () => {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 1, settings: 42 }),
    );
    const restored = loadState();
    // Shape validation still accepts the blob only if settings is an object;
    // a non-object settings rejects the blob entirely (fresh start).
    expect(restored).toBeNull();
  });
});
