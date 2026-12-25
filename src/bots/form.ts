// A regular's worst games (Jeff, 2026-12-24: "do it").
//
// The regulars are not equally good at everything. Each of the six kinds of
// regular (drawn from the name's nerve and aim, as its temperament and its
// voice are) has games that do not suit it, and there it plays one level
// below the one the table was set to: an Expert seat plays Standard, a
// Standard seat plays Beginner. Nobody ever plays above the level chosen.
//
// What this is not: an adjustment to the player. It never reads a score, a
// record or how anyone is doing. The same name is weak at the same games at
// every table and every visit, so a player who meets it often can find it
// out (Jeff, 2026-12-12: temperament "should be something you discover";
// the framework's rule against hidden difficulty adjustment stands). Settings
// says once that regulars have games they are weaker at, not who or which.
//
// Who is spared:
//   - a bot that partners a person: your partner always plays the level you
//     chose (the same rule as the Bridge styles, tableStyles.ts);
//   - the player's Coach, who has to be good at every game (the local table
//     names the seat; a friends' table does not know who anyone's Coach is);
//   - a seat that does not play by a regular's name (a seeded table, a guided
//     hand, the daily boards and their fields: a daily table's seats wear
//     regulars' names, the villain's among them, and all play the same even
//     game, so the comparison with the field and with friends stays fair).
//
// A game is on a list only where the Arena found the step down at both
// levels (lab/bot-experiments.md, 2026-12-24); the pairings that did not show
// are named there and left off. This is a table of the cast's weaknesses,
// read by game id as the bot kits are: the engine still asks a `GameDef`
// questions and knows nothing of it.

import type { Partnerships, SeatIndex } from '../core/types.js';
import { temperamentOf } from './temperament.js';

/** The six kinds of regular, by nerve then aim (wire/regulars.ts gives each its voice). */
export type RoleId = 'philosopher' | 'bookkeeper' | 'quiet-one' | 'host' | 'gambler' | 'needler';

const ROLE_GRID: readonly (readonly RoleId[])[] = [
  // nerve < 0 (cautious): aim < 0, aim = 0, aim > 0
  ['philosopher', 'philosopher', 'bookkeeper'],
  // nerve = 0
  ['quiet-one', 'host', 'bookkeeper'],
  // nerve > 0 (bold)
  ['gambler', 'gambler', 'needler'],
];

const sign = (x: number): 0 | 1 | 2 => (x < 0 ? 0 : x > 0 ? 2 : 1);

/** The kind of regular `name` is: the same at every table and every visit. */
export function roleIdOf(name: string): RoleId {
  const t = temperamentOf(name);
  return ROLE_GRID[sign(t.nerve ?? 0)]![sign(t.aim ?? 0)]!;
}

/**
 * The games each kind of regular plays a level down. The Host has none: it
 * is the yardstick the others are measured against.
 */
export const OFF_GAMES: Readonly<Record<RoleId, readonly string[]>> = {
  gambler: ['bridge', 'bridgeImps'],
  needler: ['whist', 'bidWhist'],
  philosopher: ['euchre', 'pitch'],
  bookkeeper: ['hearts', 'blackMaria'],
  'quiet-one': ['fiveHundred', 'bidWhist'],
  host: [],
};

/** Whether `gameId` is one of the games a regular of this name is weaker at. */
export const offGame = (name: string, gameId: string): boolean => OFF_GAMES[roleIdOf(name)].includes(gameId);

/** The bot one level below `strategyId` on the player's ladder, or null where there is none (the Beginner, a test bot). */
export function stepDown(strategyId: string): 'tactician' | 'novice' | null {
  if (strategyId === 'forecaster' || strategyId === 'strategist') return 'tactician';
  if (strategyId === 'tactician') return 'novice';
  return null;
}

/**
 * Whether the bot in `seat` plays a level down at this table. Every driver
 * (the local table, the server's bots) asks this of what all of them can see:
 * the seats' names and which seats are bots.
 */
export function playsDown(
  gameId: string,
  names: readonly (string | null | undefined)[] | null | undefined,
  isBot: (seat: SeatIndex) => boolean,
  partnerships: Partnerships | undefined,
  seat: SeatIndex,
): boolean {
  const name = names?.[seat];
  if (typeof name !== 'string' || name === '' || !isBot(seat) || !offGame(name, gameId)) return false;
  const pair = partnerships?.find((p) => p.includes(seat));
  return pair === undefined || pair.every((s) => isBot(s));
}
