// The bots' names as the interface uses them: the pool itself is
// bots/regulars.ts (a server names its bots from it too).
import { mulberry32 } from '../../modules/prng.js';
import { PYNCHON_NAMES } from '../../bots/regulars.js';

export { PYNCHON_NAMES };

/**
 * The regular who sits on the player's left at every daily table (Jeff,
 * 2026-12-24: the shared villain is the Needler). One name, the same for
 * everyone and every day, so friends who play the day's deal have all lost to
 * the same person. The name is one whose dials make it a needler
 * (`roleOf`, wire/regulars.ts; a test holds it to that).
 */
export const DAILY_VILLAIN = 'Vibe';


/**
 * Pick 4 distinct names. Pass a seeded PRNG if you want determinism;
 * otherwise this uses Math.random (matches the Stage 1 artifact's per-session behavior).
 */
export function pickRandomBotNames(rng: () => number = Math.random): readonly [string, string, string, string] {
  const pool = [...PYNCHON_NAMES];
  const picked: string[] = [];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rng() * pool.length);
    const [name] = pool.splice(idx, 1);
    picked.push(name!);
  }
  return [picked[0]!, picked[1]!, picked[2]!, picked[3]!] as const;
}

/**
 * A daily table's names, from the day's deal: the same three regulars for
 * everyone who plays it. With `villain`, the seat on the player's left is
 * always `DAILY_VILLAIN` (an opponent at every game dealt daily); a table of
 * partners (The Muted Horn) seats none.
 */
export function dailyNames(seed: number, villain = true): readonly [string, string, string, string] {
  const rng = mulberry32(seed);
  const drawn = pickRandomBotNames(() => rng.next());
  if (!villain) return ['You', drawn[1], drawn[2], drawn[3]];
  // The draw's first name is spare (the player's own chair): it stands in where the day drew the villain elsewhere.
  const other = (name: string): string => (name === DAILY_VILLAIN ? drawn[0] : name);
  return ['You', DAILY_VILLAIN, other(drawn[2]), other(drawn[3])];
}

/**
 * Names for a table of more than four: the four given, then others from the
 * list in its own order, so the same four always bring the same two with them.
 */
export function namesForTable(four: readonly string[], chairs: number): readonly string[] {
  if (chairs <= four.length) return four;
  const spare = PYNCHON_NAMES.filter((n) => !four.includes(n));
  return [...four, ...spare.slice(0, chairs - four.length)];
}

/**
 * The four names a key always gives (a remote room's URL): everyone at a
 * table with friends reads the same name over the same bot. A server names
 * its own bots now (`regularFor`, on the wire as `seatNames`); this is the
 * fallback for a bot seated before that, whose seat name is still null.
 */
export function botNamesFor(key: string): readonly [string, string, string, string] {
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  const rng = mulberry32(h);
  // Six, for a table of five or six: the first four are the four a smaller table reads.
  const four = pickRandomBotNames(() => rng.next());
  return namesForTable(four, 6) as unknown as readonly [string, string, string, string];
}

/**
 * Bot-speed → ms-per-bot-action map. Verbatim from artifact line 57.
 */
export const BOT_SPEED_MS = { fast: 400, normal: 850, slow: 1500 } as const;
export type BotSpeed = keyof typeof BOT_SPEED_MS;
