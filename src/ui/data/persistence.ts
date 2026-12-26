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
// The key never changes: a schema bump adds a step to MIGRATIONS, and load
// walks an older blob up to SCHEMA_VERSION one version at a time (E7). A blob
// from a newer build, or one with no migration path, is ignored (the next save
// overwrites it). Validation is split: settings are repaired field-by-field,
// and a game snapshot that fails its shape check is dropped on its own, so a
// corrupt match never costs the player their settings or lobby address.

import type { BiddingSystemId as BridgeSystemId } from '../../core/types.js';
import type { GameDef, HandState, MatchState, SeatCount } from '../../core/types.js';
import { GAMES, gameById, isGameId } from '../../games/index.js';
import { atSeats, chairCount, recommendedBot, seatChoices } from '../../core/types.js';
import type { GameId } from './gameCatalog.js';
import { BOT_SPEED_MS, type BotSpeed } from './names.js';

export const STORAGE_KEY = 'trystero:v1';
export const SCHEMA_VERSION = 1;

export type SeatStrategyId =
  | 'human'
  | 'random'
  | 'novice'
  | 'saboteur'
  | 'tactician'
  | 'specialist'
  | 'forecaster'
  | 'strategist';

export type Theme = 'night' | 'light';
/**
 * The table's look (docs/DESIGN_ETHOS.md): Parlor is the standing table;
 * Ledger and Theatre restyle it (styles/looks.css). The player knows them by
 * city (4.2): Paris (parlor), New York (ledger), London (theatre). The ids are
 * what a save holds, so they keep their first names.
 */
export const LOOKS = ['parlor', 'ledger', 'theatre'] as const;
export type Look = (typeof LOOKS)[number];
/**
 * Looks that left on 2026-12-21, when six became three (each did a job another
 * look already did). Shanghai was Paris in other colours and opens as Paris.
 * Berlin (compass) and Tokyo were ink on cream paper, as Paris by day is, so a
 * save that holds one opens as Paris with the light theme.
 */
const RETIRED_LIGHT_LOOKS: readonly unknown[] = ['compass', 'tokyo'];

/**
 * Match driver mode.
 *   - 'local': useMatch runs the engine locally; bots are policies in this tab.
 *   - 'remote': useRemoteMatch consumes a server-authoritative wire transport.
 *
 * Defaults to 'local'. Switch via Settings → Network; the user supplies a
 * WebSocket URL pointing at a deployed worker (see worker/ + STAGE3_PROTOCOL).
 */
export type MatchMode = 'local' | 'remote';
/** How a remote session attaches to its room: at a seat, or watching. */
export type RemoteRole = 'seated' | 'spectator';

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
  /** Join the remote room as a player or as a read-only spectator. */
  readonly remoteRole: RemoteRole;
  /** The name the others at a remote table see (R23); empty = "Seat N". Sent on join / rejoin. */
  readonly remoteName: string;
  /**
   * Bridge: the bidding system your partnership (South and North) plays at a
   * local table — the bots bid it and the auction explains it. East-West play
   * Standard American. Absent: the default, the Forcing 1♣
   * (DEFAULT_BRIDGE_SYSTEM in bidCardSeats.ts).
   */
  readonly bridgeSystem?: BridgeSystemId;
  /**
   * House rules chosen per game (game id → rule id → on/off) for local
   * tables; a rule left out plays its default. Absent in older saves.
   */
  readonly houseRules?: Readonly<Record<string, Readonly<Record<string, boolean>>>>;
  /**
   * 3.1 redesign interface density per game (game id → learn / play / expert, shown to players as Beginner / Normal / Expert). A game
   * with no entry asks "New to this game?" on its first run. Absent in older saves.
   */
  readonly density?: Readonly<Record<string, Density>>;
  /**
   * Players at the table per game (game id → 3, 5 or 6), for a game that
   * offers other sizes (`GameDef.seatOptions`). No entry: the game's own size.
   */
  readonly tableSize?: Readonly<Record<string, number>>;
  /**
   * A staged co-operative game (game id → where the table is): `at` is the
   * stage the next match starts at, `reached` the furthest stage ever opened.
   * No entry: the first stage.
   */
  readonly stages?: Readonly<Record<string, StagePlace>>;
  /**
   * How a tap plays a card (3.1 redesign): `confirm` raises it and a second tap plays
   * it, `tap` plays at once, `auto` (the default) is confirm on a touch
   * screen and tap with a mouse.
   */
  readonly cardPlay?: CardPlay;
  /** The table's look; absent means Parlor. */
  readonly look?: Look;
  /** The your-turn tick, the table's one sound (3.6): absent means off. */
  readonly sound?: boolean;
  /**
   * Comfort (4.8), each absent at its default. `textSize` is a step up on the
   * type scale the window already chose (styles/theme.css, `--t-type-user`);
   * `contrast` draws the quieter text and the rules at full strength;
   * `fourColour` gives each suit its own ink on the cards (clubs green,
   * diamonds blue). All three go on <html> (`applyComfort`).
   */
  readonly textSize?: TextSize;
  readonly contrast?: true;
  readonly fourColour?: true;
  /**
   * Anonymous error reports (4.6, data/errorReports.ts): absent means on;
   * `false` is the player's off switch (Settings → Network).
   */
  readonly errorReports?: boolean;
  /**
   * Claude-powered regulars (5.1, data/regularsTalk.ts): absent means off. On,
   * a finished match of Hearts or Spades is described to the Worker so a
   * regular can speak and keep its notebook. Off by default because playing
   * alone otherwise sends nothing anywhere.
   */
  readonly regulars?: true;
  /** The Claude seat (5.1), a novelty at Hearts: absent means off. On, Claude picks the cards one opponent plays. */
  readonly claudeSeat?: true;
  /** A guided hand in progress (4.0): the game being taught and the guided hands still to play. Absent: no lesson. */
  readonly guide?: { readonly game: string; readonly left: number; readonly moved?: boolean };
  /**
   * The revision of the recommended bots this save has met. 4.0 (revision 2)
   * made the Forecaster the bot every game but Bridge seats; a save from
   * before it has its Tactician seats moved up once, on load (`sanitizeSettings`).
   * Revision 3 put a real beginner (the Novice) where the Random bot was the
   * easy opponent: a saved Random seat moves to it once.
   */
  readonly bots?: typeof BOTS_REVISION;
}

export const BOTS_REVISION = 3;

/** A step up in type from the size the window chose; the standard size is the absent setting. */
export type TextSize = 'large' | 'largest';

/**
 * How far each step lifts the type scale the window chose (styles/theme.css,
 * `--t-type`): on a tablet or wider, and on a phone, where a line is short
 * and the hand must stay on the screen.
 */
export const TEXT_SIZE_FACTOR: Readonly<Record<TextSize, readonly [wide: number, phone: number]>> = { large: [1.12, 1.07], largest: [1.25, 1.14] };

/**
 * The comfort settings as CSS, keyed on <html>'s data attributes.
 *
 * Text size: one factor on the root font size, so everything set in rem
 * follows. The decision pickers (the bid numbers, the auction box, the trump
 * and pass pickers) are already the largest things on the table and are
 * fitted to the felt, so their contents are zoomed back to the standard size:
 * at Largest a bid picker otherwise ran off both edges of a phone. Cards are
 * sized from the window, not from the type, and are left alone.
 *
 * Stronger contrast: the quieter text tones become the full text colour and
 * each rule the next one up. It is set on every element, so a look or a panel
 * that repaints `--t-text` for its own ground is followed there too.
 *
 * Four-colour cards: the two inks `cardInk` (cardLabels.ts) reads.
 */
const COMFORT_CSS = [
  ...(['large', 'largest'] as const).map(
    (size) =>
      `html[data-type=${size}]{--t-user:${TEXT_SIZE_FACTOR[size][0]}}@media (max-width:767.98px){html[data-type=${size}]{--t-user:${TEXT_SIZE_FACTOR[size][1]}}}`,
  ),
  // The side column keeps its width, so the felt keeps the room its pickers were fitted to.
  'html[data-type]{font-size:calc(100% * var(--t-type) * var(--t-user));--t-log-w:calc(18rem / var(--t-user))}',
  'html[data-type] :is(.t-felt-trick,.t-dock-tray,.t-fan-dock) .rounded-xl:not(:has(.t-fan))>*{zoom:calc(1 / var(--t-user))}',
  // A phone's hand is seven cards a row. The stylesheet's widths allow for the page's margins in px or with a 44 px
  // floor, and the margins are in rem: with larger text only six fitted, and thirteen cards took three rows (the
  // table then scrolled by 130 px at 375 × 667). Here the row is measured as it is: margins, the fan's padding, gaps.
  '@media (max-width:767.98px) and (min-height:520px) and (max-height:699.98px){html[data-type] .t-fan{--t-card-w:clamp(36px,min((100vw - 2rem - 26px) / max(7,var(--t-fan-n,13) / 2 + .5),9.5dvh),112px)}}',
  '@media (max-width:767.98px) and (min-height:700px){html[data-type] .t-fan{--t-card-w:clamp(36px,(100vw - 4.5rem - 14px) / clamp(5,var(--t-fan-k,13),7),66px)}}',
  // The goal bar's chip ("YOUR BID") is already the largest type on a phone: grown again it took a line of its own.
  // Its type and padding are divided back, not zoomed: Safari wraps a zoomed flex item as if it had not shrunk.
  '@media (max-width:767.98px){html[data-type] .t-goal-bar>[role=status]{font-size:calc(.9rem / var(--t-user))!important;line-height:calc(1.25rem / var(--t-user));padding:calc(.25rem / var(--t-user)) calc(.75rem / var(--t-user))}html[data-type] .t-goal-bar h2{min-width:6rem!important}}',
  // Room given back on a phone: the gaps round the hand and the goal bar are in rem and grew with the type.
  '@media (max-width:767.98px){html[data-type] .t-fan-dock{margin-top:4px;gap:4px}html[data-type] .t-goal-bar{margin-bottom:4px}}',
  'html[data-contrast] *{--t-text-2:var(--t-text);--t-text-3:var(--t-text);--t-text-muted:var(--t-text);--t-border-soft:var(--t-border-mid);--t-border-mid:var(--t-border-strong)}',
  'html[data-deck]{--t-ink-clubs:#0b6b2e;--t-ink-diamonds:#0a56b0;--t-deck-d:var(--t-suit-spades)}',
  // Off the cards a suit's sign has a colour too (the trump badge, a bid's suit), and there diamonds were amber and
  // spades blue: beside a pack whose diamonds are blue, a blue spade read as a diamond. With the four-colour pack the
  // signs follow the cards: diamonds take the blue (each look's own, the one its spades had) and spades the text's colour.
  'html[data-deck] *{--t-suit-spades:currentColor;--t-suit-diamonds:var(--t-deck-d)}',
].join('');

/**
 * The comfort settings on <html>: before the first paint (main.tsx) and
 * whenever one changes (App). The rules ride in one <style> element written
 * here, not in the stylesheet: they cost the first-paint CSS nothing, a
 * player who never touches them never loads them, and they are in place with
 * no flash. With no stronger-contrast setting saved, a device that asks for
 * more contrast gets it.
 */
export function applyComfort(root: HTMLElement, s: Pick<SettingsSnapshot, 'textSize' | 'contrast' | 'fourColour'> | undefined, prefersMore = false): void {
  const set = (key: 'type' | 'contrast' | 'deck', value: string | undefined): void => {
    if (value === undefined) delete root.dataset[key];
    else root.dataset[key] = value;
  };
  set('type', s?.textSize);
  set('contrast', s?.contrast === true || prefersMore ? 'more' : undefined);
  set('deck', s?.fourColour === true ? 'four' : undefined);
  const doc = root.ownerDocument;
  const sheet = doc.getElementById('t-comfort');
  const wanted = root.dataset.type !== undefined || root.dataset.contrast !== undefined || root.dataset.deck !== undefined;
  if (wanted && !sheet) {
    const el = doc.createElement('style');
    el.id = 't-comfort';
    el.textContent = COMFORT_CSS;
    doc.head.appendChild(el);
  } else if (!wanted) {
    sheet?.remove();
  }
}

/** Interface density (3.1 redesign): how much the table explains. Independent of bot strength. */
export type Density = 'learn' | 'play' | 'expert';
export type CardPlay = 'auto' | 'confirm' | 'tap';
const DENSITIES: ReadonlySet<string> = new Set(['learn', 'play', 'expert']);

export interface MatchSnapshot {
  readonly match: MatchState;
  readonly hand: HandState;
  /** The seed the hand was dealt from (useMatch, E5). Absent in saves that predate it. */
  readonly dealSeed?: number;
}

export interface PersistedState {
  readonly version: typeof SCHEMA_VERSION;
  readonly settings: SettingsSnapshot;
  readonly game?: MatchSnapshot;
}

/**
 * Per-game recommended bot for the non-human seats, from each game's own
 * `botHints.recommended` (4.0: the Worker seats the same bot at a table with
 * friends, and the guided hand's coach asks it). Most games play well with
 * the rule-based Tactician; Bridge rewards real calculation, so it recommends
 * the Strategist (double-dummy PIMC card play); the games where the Arena
 * found the Forecaster ahead recommend it (lab/bot-experiments.md). Switching games upgrades any
 * seat still on the previous game's recommendation to the new one, so picking
 * Bridge gives strong opponents out of the box without clobbering a seat the
 * user set on purpose. See SettingsModal.setGameId.
 */
export const RECOMMENDED_BOT = Object.fromEntries(
  (Object.keys(GAMES) as GameId[]).map((id) => [id, recommendedBot(GAMES[id])]),
) as Readonly<Record<GameId, SeatStrategyId>>;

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
  seats: ['human', 'forecaster', 'forecaster', 'forecaster'],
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
  remoteRole: 'seated',
  remoteName: '',
  bots: BOTS_REVISION,
};

// ─── I/O ────────────────────────────────────────────────────────────────────

/**
 * `window.localStorage` itself, or null where there is none — including
 * where the getter throws (Chrome and Firefox raise `SecurityError` when the
 * site's data is blocked; before this guard that was a white page before the
 * error boundary existed, R13).
 */
function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadState(): PersistedState | null {
  const store = storage();
  if (store === null) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const migrated = migrate(JSON.parse(raw));
    if (migrated === null || !isObject(migrated.settings)) return null;
    // SETTINGS skew is repaired field-by-field: a save from an older/renamed
    // build with an unshipped gameId, unknown seat strategy, or bad botSpeed
    // would otherwise crash at mount (GAME_CATALOG[gameId].def, resolveBot
    // throw) or silently misbehave (NaN bot delay). The GAME snapshot is
    // validated strictly and dropped alone when it fails (reject → fresh deal).
    const settings = sanitizeSettings(migrated.settings);
    const game = migrated.game;
    if (game !== undefined && !isValidGame(game)) {
      console.warn('[persistence] saved match failed validation; starting a fresh deal');
      return { version: SCHEMA_VERSION, settings };
    }
    return { version: SCHEMA_VERSION, settings, ...(game !== undefined ? { game } : {}) };
  } catch (err) {
    console.warn('[persistence] failed to load; resetting', err);
    return null;
  }
}

/** Upgrades a blob of version `v` to `v + 1`. */
export type Migration = (blob: Record<string, unknown>) => Record<string, unknown>;

/**
 * `MIGRATIONS[v]` upgrades a version-`v` blob to version `v + 1`. Empty while
 * the schema is at its first version; a schema bump adds the step from the
 * previous version here rather than wiping the player's saved state.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/**
 * Walk `raw` up to `target` through `migrations`. Returns null for a
 * non-object, a non-integer version, a version newer than `target` (a
 * downgrade: leave it alone), or a gap in the chain.
 */
export function migrate(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): Record<string, unknown> | null {
  if (!isObject(raw)) return null;
  let blob = raw;
  let version = blob.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return null;
  if (version > target) return null;
  while (version < target) {
    const step: Migration | undefined = migrations[version];
    if (!step) return null;
    blob = { ...step(blob), version: version + 1 };
    version += 1;
  }
  return blob;
}

export function saveState(state: PersistedState): void {
  const store = storage();
  if (store === null) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
     
    console.warn('[persistence] save failed', err);
  }
}

// ─── Validation ────────────────────────────────────────────────────────────

function isValidGame(x: unknown): x is MatchSnapshot {
  // Garbage here would crash useMatch on the first applyMove, so reject early
  // and fall back to a fresh deal.
  if (!isObject(x)) return false;
  if (!isValidMatchShape(x.match)) return false;
  if (!isValidHandShape(x.hand)) return false;
  const seed = x.dealSeed;
  if (seed !== undefined && !(typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)) {
    return false;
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
  if (gameById(x.defId) === null) return false;
  if (typeof x.targetScore !== 'number') return false;
  if (!Array.isArray(x.cumulativeScores) || !isChairs(x.cumulativeScores.length)) return false;
  return true;
}

/** A seat index that indexes a 4-tuple safely: an integer in 0..3. */
function isSeat(x: unknown): boolean {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 5;
}

/**
 * Validate the phase's discriminated-union SHAPE — not just that `kind` is a
 * known string. A blob whose `kind` is valid but whose phase body is missing
 * its required fields (a 'playing' phase with no `trick`, a 'scoring' phase with
 * no `result`, an 'auction' with no `calls`) passes a kind-only check and then
 * crashes the first render or bot turn that reads those fields — the exact
 * "shape-valid but rule-inconsistent" resume-crash this guards against.
 *
 * Purely structural: every check here holds for *any* HandState the engine
 * produces, so a healthy save is never rejected. It deliberately does NOT
 * attempt full rule-consistency (e.g. that bids sum correctly, or that a trick's
 * plays follow suit) — that would mean re-running the engine and risks
 * false-rejecting good saves; a rule-inconsistent-but-shape-valid blob is
 * out of scope and still resumes.
 */
function isValidPhaseShape(phase: Record<string, unknown>): boolean {
  switch (phase.kind) {
    case 'bidding':
      // `bidder` indexes seat tuples; `bids` is iterated on resume.
      return isSeat(phase.bidder) && Array.isArray(phase.bids) && isChairs(phase.bids.length);
    case 'auction':
      // `toCall` indexes seat tuples; `calls` is read by snapshotKey and the UI.
      return isSeat(phase.toCall) && Array.isArray(phase.calls);
    case 'trumpSelection':
      // `toAct` indexes seat tuples; `passes` is read by snapshotKey and the picker.
      return isSeat(phase.toAct) && Array.isArray(phase.passes) && (phase.round === 1 || phase.round === 2);
    case 'briefing':
      // A co-operative hand's claims and signals (The Muted Horn): `toAct` indexes seat tuples.
      return isSeat(phase.toAct) && (phase.step === 'claim' || phase.step === 'signal');
    case 'passing': {
      // `pass.selections` (a 4-tuple) is iterated by snapshotKey and the UI.
      const pass = phase.pass;
      return (
        isObject(pass) && Array.isArray(pass.selections) && isChairs(pass.selections.length)
      );
    }
    case 'playing': {
      // `trick.plays` drives legalMoves + render; `currentPlayer` indexes seats.
      const trick = phase.trick;
      return isObject(trick) && Array.isArray(trick.plays) && isSeat(phase.currentPlayer);
    }
    case 'scoring': {
      // `result.handScores` (a 4-tuple) is read by the hand-summary modal.
      const result = phase.result;
      return (
        isObject(result) &&
        Array.isArray(result.handScores) &&
        isChairs(result.handScores.length)
      );
    }
    default:
      return false;
  }
}

function isValidHandShape(x: unknown): boolean {
  if (!isObject(x)) return false;
  if (typeof x.handNumber !== 'number') return false;
  // `dealer` indexes seat tuples across the engine and UI (turn order, badges);
  // an out-of-range value silently corrupts seat math rather than crashing loudly.
  if (!isSeat(x.dealer)) return false;
  if (!isObject(x.phase) || typeof x.phase.kind !== 'string') return false;
  if (!isValidPhaseShape(x.phase)) return false;
  if (!Array.isArray(x.hands) || !isChairs(x.hands.length)) return false;
  // Each seat's hand must itself be an array — a shape-valid-but-corrupt blob
  // with non-array entries would pass the length check and then crash the first
  // render on `hands[i].length`. Same for wonCards + completedTricks below.
  if (!x.hands.every(Array.isArray)) return false;
  // `wonCards` is a per-seat 4-tuple of arrays, read by the scoreboards and by
  // determinize (`state.wonCards.forEach`); a bad shape crashes on resume.
  if (!Array.isArray(x.wonCards) || !isChairs(x.wonCards.length)) return false;
  if (!x.wonCards.every(Array.isArray)) return false;
  // `trump` (.suit/.flippedCard) and `breakStatus` (.heartsBroken/…) are read by
  // legalMoves and determinize; a non-object here crashes the first bot turn.
  if (!isObject(x.trump)) return false;
  if (!isObject(x.breakStatus)) return false;
  if (!Array.isArray(x.completedTricks)) return false;
  // `bids` is a per-seat 4-tuple, iterated by useReplayRecorder.snapshotKey; a
  // non-array or wrong length would crash or misindex on resume.
  if (!Array.isArray(x.bids) || !isChairs(x.bids.length)) return false;
  return true;
}

const SEAT_STRATEGIES: ReadonlySet<string> = new Set<SeatStrategyId>([
  'human',
  'random',
  'novice',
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
    typeof merged.gameId === 'string' && isGameId(merged.gameId)
      ? merged.gameId
      : DEFAULT_SETTINGS.gameId;
  const savedSeats =
    Array.isArray(merged.seats) &&
    merged.seats.length === 4 &&
    merged.seats.every((s) => typeof s === 'string' && SEAT_STRATEGIES.has(s))
      ? (merged.seats as SettingsSnapshot['seats'])
      : DEFAULT_SETTINGS.seats;
  // A save from before 4.0 sat the Tactician wherever a game recommended it.
  // Those games now recommend the Forecaster, and a seat left on the Tactician
  // would never move up again (`withGameSwitch` follows the recommendation), so
  // it moves once here. A deliberate Random, Saboteur or Specialist is kept,
  // and so is a Tactician at Bridge, which was never Bridge's own choice.
  // A save from before revision 3 chose Random as the easy opponent: the
  // Novice is that level now, and Random is no longer offered.
  const met = typeof x.bots === 'number' ? x.bots : 1;
  const seats = savedSeats.map((s) =>
    met < 2 && s === 'tactician' && RECOMMENDED_BOT[gameId] === 'forecaster' ? 'forecaster' : met < 3 && s === 'random' ? 'novice' : s,
  ) as unknown as SettingsSnapshot['seats'];
  const botSpeed: BotSpeed =
    typeof merged.botSpeed === 'string' && merged.botSpeed in BOT_SPEED_MS
      ? (merged.botSpeed as BotSpeed)
      : DEFAULT_SETTINGS.botSpeed;
  const targetScore =
    typeof merged.targetScore === 'number' && Number.isFinite(merged.targetScore)
      ? merged.targetScore
      : undefined;
  const { targetScore: _dropped, bridgeSystem: rawSystem, houseRules: rawRules, density: rawDensity, tableSize: rawTableSize, stages: rawStages, cardPlay: rawCardPlay, look: rawLook, sound: rawSound, textSize: rawTextSize, contrast: rawContrast, fourColour: rawFourColour, errorReports: rawErrorReports, regulars: rawRegulars, claudeSeat: rawClaudeSeat, guide: rawGuide, bots: _bots, ...rest } = merged;
  const houseRules = sanitizeHouseRules(rawRules);
  const density = sanitizeDensity(rawDensity);
  const tableSize = sanitizeTableSize(rawTableSize);
  const stages = sanitizeStages(rawStages);
  void _dropped;
  void _bots;
  return {
    ...(rest as unknown as SettingsSnapshot),
    ...(RETIRED_LIGHT_LOOKS.includes(rawLook) ? { theme: 'light' as const } : {}),
    gameId,
    seats,
    bots: BOTS_REVISION,
    botSpeed,
    ...(targetScore !== undefined ? { targetScore } : {}),
    remoteUrl: typeof merged.remoteUrl === 'string' ? merged.remoteUrl : '',
    lobbyUrl: typeof merged.lobbyUrl === 'string' ? merged.lobbyUrl : '',
    // Remote mode needs a room: a saved remote mode with no room URL (the
    // Network tab once allowed it) would reopen as a table that can never
    // connect, so it loads as local.
    mode: merged.mode === 'remote' && typeof merged.remoteUrl === 'string' && merged.remoteUrl.trim() !== '' ? 'remote' : 'local',
    remoteRole: merged.remoteRole === 'spectator' ? 'spectator' : 'seated',
    remoteName: typeof merged.remoteName === 'string' ? merged.remoteName.slice(0, 64) : '',
    ...(rawSystem !== undefined ? { bridgeSystem: rawSystem === 'forcingClub' ? 'forcingClub' : 'sa' } : {}),
    ...(houseRules !== undefined ? { houseRules } : {}),
    ...(density !== undefined ? { density } : {}),
    ...(tableSize !== undefined ? { tableSize } : {}),
    ...(stages !== undefined ? { stages } : {}),
    ...(rawCardPlay === 'confirm' || rawCardPlay === 'tap' ? { cardPlay: rawCardPlay } : {}),
    ...(rawLook !== 'parlor' && LOOKS.includes(rawLook as Look) ? { look: rawLook as Look } : {}),
    ...(rawSound === true ? { sound: true } : {}),
    ...(rawTextSize === 'large' || rawTextSize === 'largest' ? { textSize: rawTextSize } : {}),
    ...(rawContrast === true ? { contrast: true as const } : {}),
    ...(rawFourColour === true ? { fourColour: true as const } : {}),
    ...(rawErrorReports === false ? { errorReports: false } : {}),
    ...(rawRegulars === true ? { regulars: true as const } : {}),
    ...(rawClaudeSeat === true ? { claudeSeat: true as const } : {}),
    ...(isObject(rawGuide) && typeof rawGuide.game === 'string' && gameById(rawGuide.game) !== null && typeof rawGuide.left === 'number' && rawGuide.left >= 1
      ? { guide: { game: rawGuide.game, left: Math.floor(rawGuide.left) } }
      : {}),
  };
}

/** `at`: the stage the next match starts at. `reached`: the first stage not yet cleared, so one past the last when every stage is. */
export interface StagePlace { readonly at: number; readonly reached: number }

/** Keep only staged games, and stages they have. */
function sanitizeStages(raw: unknown): SettingsSnapshot['stages'] {
  if (!isObject(raw)) return undefined;
  const out: Record<string, StagePlace> = {};
  for (const [game, place] of Object.entries(raw)) {
    const count = gameById(game)?.coop?.stages?.count;
    if (count === undefined || !isObject(place)) continue;
    const whole = (x: unknown, most: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(most, Math.max(1, Math.floor(x))) : 1);
    const reached = whole(place.reached, count + 1);
    const at = Math.min(whole(place.at, count), reached);
    if (reached > 1) out[game] = { at, reached };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Where the table is in a staged game: the first stage until one has been cleared. */
export const stagePlace = (settings: Pick<SettingsSnapshot, 'stages'>, gameId: string): StagePlace => settings.stages?.[gameId] ?? { at: 1, reached: 1 };

/** The settings with the next match of `gameId` starting at `at` (no further than the table has reached). */
export function withStageAt(settings: SettingsSnapshot, gameId: string, at: number): SettingsSnapshot {
  const place = stagePlace(settings, gameId);
  const next = Math.max(1, Math.min(place.reached, Math.floor(at)));
  return next === place.at ? settings : { ...settings, stages: { ...settings.stages, [gameId]: { at: next, reached: place.reached } } };
}

/** The settings after `stage` of `gameId` was cleared: the next stage is open, and the next match starts there. After the last, back to the first. */
export function withStageCleared(settings: SettingsSnapshot, gameId: string, stage: number, count: number): SettingsSnapshot {
  const place = stagePlace(settings, gameId);
  const at = stage >= count ? 1 : stage + 1;
  const reached = Math.max(place.reached, Math.min(count + 1, stage + 1));
  return at === place.at && reached === place.reached ? settings : { ...settings, stages: { ...settings.stages, [gameId]: { at, reached } } };
}

/** Keep only a size the game offers, other than its own. */
function sanitizeTableSize(raw: unknown): SettingsSnapshot['tableSize'] {
  if (!isObject(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [game, n] of Object.entries(raw)) {
    const def = gameById(game);
    if (def !== null && typeof n === 'number' && n !== (def.seatCount ?? 4) && seatChoices(def).includes(n as SeatCount)) out[game] = n;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The settings with `gameId` at a table of `n`. The match length goes back to
 * the game's own for that size (Wizard's rounds are 60 cards over the players).
 */
export function withTableSize(settings: SettingsSnapshot, gameId: GameId, n: number): SettingsSnapshot {
  const { tableSize, targetScore: _length, ...rest } = settings;
  const { [gameId]: _old, ...others } = tableSize ?? {};
  const def = GAMES[gameId];
  const next = n !== (def.seatCount ?? 4) && seatChoices(def).includes(n as SeatCount) ? { ...others, [gameId]: n } : others;
  return { ...rest, ...(Object.keys(next).length > 0 ? { tableSize: next } : {}) };
}

/** Whether a saved match was played at this def's table: the same chairs, and the same empty one. */
export function snapshotFits(def: GameDef, snap: MatchSnapshot): boolean {
  if (snap.match.defId !== def.id) return false;
  if (snap.hand.hands.length !== chairCount(def)) return false;
  if (!def.seatOptions) return true;
  return (def.seatCount === 3) === (snap.hand.seatsInPlay?.[3] === false);
}

/** The game the settings name, at the table size chosen for it. A guided hand is a set deal for the usual table. */
export const sizedDef = (settings: Pick<SettingsSnapshot, 'tableSize' | 'guide'>, gameId: GameId): GameDef =>
  settings.guide?.game === gameId ? GAMES[gameId] : atSeats(GAMES[gameId], settings.tableSize?.[gameId]);

/** Keep only shipped game ids mapping to a known density. */
function sanitizeDensity(raw: unknown): SettingsSnapshot['density'] {
  if (!isObject(raw)) return undefined;
  const out: Record<string, Density> = {};
  for (const [game, d] of Object.entries(raw)) {
    if (gameById(game) !== null && typeof d === 'string' && DENSITIES.has(d)) out[game] = d as Density;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Keep only shipped game ids mapping to { ruleId: boolean } (makeMatch drops rule ids the game lacks). */
function sanitizeHouseRules(raw: unknown): SettingsSnapshot['houseRules'] {
  if (!isObject(raw)) return undefined;
  const out: Record<string, Record<string, boolean>> = {};
  for (const [game, rules] of Object.entries(raw)) {
    if (gameById(game) === null || !isObject(rules)) continue;
    const kept = Object.fromEntries(Object.entries(rules).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean>;
    if (Object.keys(kept).length > 0) out[game] = kept;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** A table has four chairs, or five or six at a wider one. */
const isChairs = (n: number): boolean => n >= 4 && n <= 6;

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}
