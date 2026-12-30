// Persistence round-trip.
//
// The UI persists a SettingsSnapshot plus an in-progress MatchSnapshot to
// localStorage under `trystero:v1`. A reload-equivalent should restore the
// state and let play continue without invariant violations.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  withGameSwitch,
  sanitizeSettings,
  BOTS_REVISION,
  RECOMMENDED_BOT,
  DEFAULT_SETTINGS,
  loadState,
  migrate,
  STORAGE_KEY,
  saveState,
  type PersistedState,
  type SettingsSnapshot,
} from '../src/ui/data/persistence.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { ALL_GAMES, whist, hearts, bridge, spades, ohHell } from '../src/games/index.js';
import { tacticianBot } from '../src/bots/index.js';
import { randomBot } from '../src/bots/random.js';
import { botMove, standardRngPool } from '../src/sim/runner.js';
import { chairCount, fillSeats } from '../src/core/types.js';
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
  // The module reads the global `localStorage` (data/browserStore.ts); the
  // cases below reach the same store as `window.localStorage`.
  for (const [name, value] of [['localStorage', storage], ['window', { localStorage: storage }]] as const) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
});

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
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

  it('remoteName (R23): saved as typed, defaulted when missing, cut at 64, never a non-string', () => {
    saveState({ version: 1, settings: { ...DEFAULT_SETTINGS, remoteName: 'Ada' } });
    expect(loadState()!.settings.remoteName).toBe('Ada');
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!) as { settings: Record<string, unknown> };
    delete raw.settings['remoteName'];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    expect(loadState()!.settings.remoteName).toBe('');
    raw.settings['remoteName'] = 'x'.repeat(100);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    expect(loadState()!.settings.remoteName).toBe('x'.repeat(64));
    raw.settings['remoteName'] = 42;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    expect(loadState()!.settings.remoteName).toBe('');
  });

  it('ignores a blob from a newer build without deleting it', () => {
    const newer = JSON.stringify({ version: 999, settings: DEFAULT_SETTINGS });
    window.localStorage.setItem('trystero:v1', newer);
    expect(loadState()).toBeNull();
    // A downgrade leaves the newer save alone; the next save overwrites it.
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(newer);
  });

  it('rejects a blob with no usable version', () => {
    for (const version of [undefined, 0, 1.5, '1']) {
      window.localStorage.setItem('trystero:v1', JSON.stringify({ version, settings: DEFAULT_SETTINGS }));
      expect(loadState()).toBeNull();
    }
  });

  it('a localStorage getter that throws (site data blocked) reads as no save and saves nowhere, without throwing', () => {
    // Chrome and Firefox raise SecurityError on the getter itself when the
    // site's data is blocked; before the guard this was a white page (R13).
    Object.defineProperty(globalThis, 'window', {
      value: {
        get localStorage(): Storage {
          throw new Error('SecurityError: access denied');
        },
      },
      configurable: true,
      writable: true,
    });
    expect(loadState()).toBeNull();
    expect(() => saveState({ version: 1, settings: DEFAULT_SETTINGS })).not.toThrow();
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

  it('drops a game blob with a malformed hand but keeps the settings', () => {
    const match = makeMatch(whist, { targetScore: 30 });
    const settings: SettingsSnapshot = { ...DEFAULT_SETTINGS, lobbyUrl: 'https://lobby.example', theme: 'light' };
    const badBlob = {
      version: 1,
      settings,
      game: { match, hand: { handNumber: 1 } /* missing phase */ },
    };
    window.localStorage.setItem('trystero:v1', JSON.stringify(badBlob));
    const restored = loadState();
    // K12: this used to wipe the whole blob, lobby address and all.
    expect(restored?.settings).toEqual(settings);
    expect(restored?.game).toBeUndefined();
  });

  it('drops a game blob with an out-of-range deal seed but keeps the settings', () => {
    const match = makeMatch(whist, { targetScore: 30 });
    const hand = dealHand(whist, match, mulberry32(1));
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 1, settings: DEFAULT_SETTINGS, game: { match, hand, dealSeed: -3 } }),
    );
    const restored = loadState();
    expect(restored?.settings).toEqual(DEFAULT_SETTINGS);
    expect(restored?.game).toBeUndefined();
  });

  it('rejects a game blob whose defId names a game we no longer ship', () => {
    // Version skew: a save from a build with a game that has since been removed
    // or renamed. Shape is otherwise valid, but useMatch looks the def up by id
    // and would crash on undefined — so load must reject it and start fresh.
    const state = dealHand(whist, makeMatch(whist, { targetScore: 30 }), mulberry32(1));
    const staleBlob = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      game: { match: { ...makeMatch(whist), defId: 'canasta' /* not in GAMES */ }, hand: state },
    };
    window.localStorage.setItem('trystero:v1', JSON.stringify(staleBlob));
    const restored = loadState();
    expect(restored?.settings).toEqual(DEFAULT_SETTINGS);
    expect(restored?.game).toBeUndefined();
  });
});

describe('persistence: migrate() walks older blobs up the version chain', () => {
  const v1 = { version: 1, settings: { gameId: 'whist', speed: 'fast' } };
  // A hypothetical v2 that renamed settings.speed → settings.botSpeed.
  const migrations = {
    1: (blob: Record<string, unknown>) => {
      const { speed, ...rest } = blob.settings as Record<string, unknown>;
      return { ...blob, settings: { ...rest, botSpeed: speed } };
    },
  };

  it('upgrades v1 → v2 through the step and stamps the new version', () => {
    expect(migrate(v1, migrations, 2)).toEqual({
      version: 2,
      settings: { gameId: 'whist', botSpeed: 'fast' },
    });
  });

  it('passes a current blob through untouched', () => {
    expect(migrate({ version: 2, settings: {} }, migrations, 2)).toEqual({ version: 2, settings: {} });
  });

  it('returns null for a gap in the chain, a newer blob, or a non-object', () => {
    expect(migrate(v1, migrations, 3)).toBeNull(); // no step 2 → 3
    expect(migrate({ version: 4 }, migrations, 3)).toBeNull();
    expect(migrate('nope', migrations, 2)).toBeNull();
    expect(migrate(null, migrations, 2)).toBeNull();
  });

  it('is the identity at the shipped schema version', () => {
    const blob = { version: 1, settings: DEFAULT_SETTINGS };
    expect(migrate(blob)).toEqual(blob);
  });
});

describe('persistence: deep hand-shape validation drops crash-inducing game blobs', () => {
  // The hand shape is validated beyond "phase.kind is a known string": a blob
  // whose phase body is missing its required fields, or whose seat-indexing
  // fields are out of range, passes a shallow check and then crashes on resume.
  // Each case below starts from a genuine dealt hand and corrupts ONE field, so
  // the rejection is attributable to that field alone.
  const match = makeMatch(whist, { targetScore: 30 });

  /** The restored hand, or null when the game was dropped (settings always survive). */
  function loadWithHand(hand: unknown): unknown {
    window.localStorage.setItem(
      'trystero:v1',
      JSON.stringify({ version: 1, settings: DEFAULT_SETTINGS, game: { match, hand } }),
    );
    const restored = loadState();
    expect(restored?.settings).toEqual(DEFAULT_SETTINGS);
    return restored?.game?.hand ?? null;
  }

  const whistHand = dealHand(whist, match, mulberry32(1)); // 'playing'
  const heartsHand = dealHand(hearts, makeMatch(hearts, { targetScore: 100 }), mulberry32(2)); // 'passing'
  const bridgeHand = dealHand(bridge, makeMatch(bridge, { targetScore: 500 }), mulberry32(3)); // 'auction'

  it('accepts a freshly dealt hand for every phase kind', () => {
    expect(whistHand.phase.kind).toBe('playing');
    expect(heartsHand.phase.kind).toBe('passing');
    expect(bridgeHand.phase.kind).toBe('auction');
    expect(loadWithHand(whistHand)).toEqual(whistHand);
    expect(loadWithHand(heartsHand)).toEqual(heartsHand);
    expect(loadWithHand(bridgeHand)).toEqual(bridgeHand);
    // A bidding-phase game too (Oh Hell opens in 'bidding').
    const ohHellHand = dealHand(ohHell, makeMatch(ohHell, { targetScore: 50 }), mulberry32(4));
    expect(ohHellHand.phase.kind).toBe('bidding');
    expect(loadWithHand(ohHellHand)).toEqual(ohHellHand);
  });

  it('accepts every state of every game at every table size: no phase a game can stop in is thrown away on reload', () => {
    // The list above was written by hand, and The Muted Horn's briefing was
    // missed for eleven releases: a reload there dealt a fresh hand. So play
    // each game out and reload at every step.
    const dropped = new Set<string>();
    for (const base of ALL_GAMES) {
      for (const n of base.seatOptions ?? [undefined]) {
        const def = n !== undefined && base.forSeats ? base.forSeats(n) : base;
        const bots = fillSeats(chairCount(def), () => randomBot);
        const rng = standardRngPool(9);
        let state = dealHand(def, makeMatch(def), mulberry32(9));
        for (;;) {
          window.localStorage.setItem('trystero:v1', JSON.stringify({ version: 1, settings: DEFAULT_SETTINGS, game: { match: makeMatch(def), hand: state } }));
          if (loadState()?.game === undefined) dropped.add(`${def.id} at ${chairCount(def)}: ${state.phase.kind}`);
          if (state.phase.kind === 'scoring') break;
          state = applyMove(def, state, botMove(def, bots, state, rng));
        }
      }
    }
    expect([...dropped]).toEqual([]);
  });

  it('rejects an out-of-range dealer', () => {
    expect(loadWithHand({ ...whistHand, dealer: 9 })).toBeNull();
    expect(loadWithHand({ ...whistHand, dealer: -1 })).toBeNull();
  });

  it('rejects a non-object trump or breakStatus', () => {
    expect(loadWithHand({ ...whistHand, trump: null })).toBeNull();
    expect(loadWithHand({ ...whistHand, breakStatus: 42 })).toBeNull();
  });

  it('rejects a malformed wonCards tuple', () => {
    expect(loadWithHand({ ...whistHand, wonCards: [[], [], []] })).toBeNull(); // wrong length
    expect(loadWithHand({ ...whistHand, wonCards: [[], [], [], 5] })).toBeNull(); // non-array entry
  });

  it('rejects a bids tuple of the wrong length', () => {
    expect(loadWithHand({ ...whistHand, bids: [null, null, null] })).toBeNull();
  });

  it('rejects a playing phase missing its trick or with a bad currentPlayer', () => {
    expect(loadWithHand({ ...whistHand, phase: { kind: 'playing', currentPlayer: 0, tricksPlayed: 0 } })).toBeNull();
    expect(loadWithHand({ ...whistHand, phase: { ...whistHand.phase, currentPlayer: 7 } })).toBeNull();
  });

  it('rejects a scoring phase with no result', () => {
    expect(loadWithHand({ ...whistHand, phase: { kind: 'scoring' } })).toBeNull();
  });

  it('rejects an auction phase with no calls array', () => {
    expect(loadWithHand({ ...bridgeHand, phase: { kind: 'auction', toCall: 0 } })).toBeNull();
  });

  it('rejects a passing phase with no selections tuple', () => {
    expect(loadWithHand({ ...heartsHand, phase: { kind: 'passing', pass: {} } })).toBeNull();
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

  it('repairs an unknown remoteRole to seated and keeps a valid spectator', () => {
    const base: PersistedState = { version: 1, settings: DEFAULT_SETTINGS };
    const bad = { ...base, settings: { ...DEFAULT_SETTINGS, remoteRole: 'dealer' } };
    window.localStorage.setItem('trystero:v1', JSON.stringify(bad));
    expect(loadState()?.settings.remoteRole).toBe('seated');
    const missing = { ...base, settings: { ...DEFAULT_SETTINGS, remoteRole: undefined } };
    window.localStorage.setItem('trystero:v1', JSON.stringify(missing));
    expect(loadState()?.settings.remoteRole).toBe('seated');
    const good = { ...base, settings: { ...DEFAULT_SETTINGS, remoteRole: 'spectator' } };
    window.localStorage.setItem('trystero:v1', JSON.stringify(good));
    expect(loadState()?.settings.remoteRole).toBe('spectator');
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

describe('persistence: switching games upgrades seats on the recommended bot', () => {
  it('every game but Bridge recommends the Forecaster; a deliberate choice and humans are kept', () => {
    expect(RECOMMENDED_BOT.whist).toBe('forecaster');
    expect(RECOMMENDED_BOT.bridge).toBe('strategist');
    const start = { ...DEFAULT_SETTINGS, gameId: 'whist' as const, seats: ['human', 'forecaster', 'random', 'tactician'] as const };
    const br = withGameSwitch({ ...start, seats: [...start.seats] }, 'bridge');
    expect(br.seats).toEqual(['human', 'strategist', 'random', 'tactician']);
    // And back: Strategist seats return to Whist's Forecaster.
    expect(withGameSwitch(br, 'whist').seats).toEqual(['human', 'forecaster', 'random', 'tactician']);
  });

  it('a save from before 4.0 has its Tactician seats moved up once, and never again', () => {
    const old = sanitizeSettings({ gameId: 'hearts', seats: ['human', 'tactician', 'saboteur', 'tactician'] });
    expect(old.seats).toEqual(['human', 'forecaster', 'saboteur', 'forecaster']);
    expect(old.bots).toBe(BOTS_REVISION);
    // The player then picks the Tactician on purpose: it is kept from then on.
    const chosen = sanitizeSettings({ ...old, seats: ['human', 'tactician', 'saboteur', 'forecaster'] });
    expect(chosen.seats).toEqual(['human', 'tactician', 'saboteur', 'forecaster']);
    // A Tactician at Bridge was a choice (Bridge already sat the Strategist): kept.
    expect(sanitizeSettings({ gameId: 'bridge', seats: ['human', 'tactician', 'strategist', 'tactician'] }).seats).toEqual(['human', 'tactician', 'strategist', 'tactician']);
  });

  it('a saved Random seat becomes the Novice once: from a 4.0 save its Tactician stays', () => {
    // Before 4.0 (no revision): both moves at once.
    expect(sanitizeSettings({ gameId: 'hearts', seats: ['human', 'random', 'tactician', 'random'] }).seats).toEqual(['human', 'novice', 'forecaster', 'novice']);
    // A 4.x save (revision 2): the Tactician there was chosen, only Random moves.
    const four = sanitizeSettings({ gameId: 'hearts', bots: 2, seats: ['human', 'random', 'tactician', 'forecaster'] });
    expect(four.seats).toEqual(['human', 'novice', 'tactician', 'forecaster']);
    expect(four.bots).toBe(BOTS_REVISION);
    // A current save keeps a Random seat (it is still a bot, though Settings no longer offers it).
    expect(sanitizeSettings({ ...four, seats: ['human', 'random', 'tactician', 'forecaster'] }).seats).toEqual(['human', 'random', 'tactician', 'forecaster']);
  });
});
