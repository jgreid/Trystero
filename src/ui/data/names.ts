// Pynchon character pool. Ported verbatim from the Stage 1 artifact.
// Curated for single-word names that fit in bot panels — drawn from V., Lot 49,
// Gravity's Rainbow, Vineland, Mason & Dixon, Against the Day, Inherent Vice,
// Bleeding Edge.
import { mulberry32 } from '../../modules/prng.js';

const PYNCHON_NAMES = [
  'Slothrop', 'Pirate', 'Geli', 'Säure', 'Profane', 'Genghis', 'Yashmeen',
  'Fleetwood', 'Cyprian', 'Sportello', 'Bigfoot', 'Tchitcherine', 'Pökler',
  'Pudding', 'Bodine', 'Fallopian', 'Driblette', 'Cherrycoke', 'Maxine',
  'Mondaugen', 'Wolfmann', 'Harlingen', 'Sphere', 'Stencil', 'Sortilège',
  'Padzhitnoff', 'Werfner', 'Scarsdale', 'Frenesi', 'Prairie', 'Stray',
  'Merle', 'Counterfly', 'Noseworth', 'Blundell', 'Suckling', 'Marvy',
  'Mexico', 'Katje', 'Halfcourt', 'Vibe', 'Ölsch', 'Bummer', 'Etzel',
] as const;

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
 * table with friends reads the same name over the same bot. The wire names
 * no bot (`seatNames` is null for one), so the name is the UI's to give.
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
