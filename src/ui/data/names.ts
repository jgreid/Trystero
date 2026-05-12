// Pynchon character pool. Ported verbatim from artifact/trystero.jsx:32-40.
// Curated for single-word names that fit in bot panels — drawn from V., Lot 49,
// Gravity's Rainbow, Vineland, Mason & Dixon, Against the Day, Inherent Vice,
// Bleeding Edge.

export const PYNCHON_NAMES = [
  'Slothrop', 'Pirate', 'Geli', 'Säure', 'Profane', 'Genghis', 'Yashmeen',
  'Fleetwood', 'Cyprian', 'Sportello', 'Bigfoot', 'Tchitcherine', 'Pökler',
  'Pudding', 'Bodine', 'Fallopian', 'Driblette', 'Cherrycoke', 'Maxine',
  'Mondaugen', 'Wolfmann', 'Harlingen', 'Sphere', 'Stencil', 'Sortilège',
  'Padzhitnoff', 'Werfner', 'Scarsdale', 'Frenesi', 'Prairie', 'Stray',
  'Merle', 'Counterfly', 'Noseworth', 'Blundell', 'Suckling', 'Marvy',
  'Mexico', 'Katje', 'Halfcourt', 'Vibe', 'Ölsch', 'Bummer', 'Etzel',
] as const;

export type PynchonName = (typeof PYNCHON_NAMES)[number];

/**
 * Pick 4 distinct names. Pass a seeded PRNG if you want determinism;
 * otherwise this uses Math.random (matches v3.0 per-session behavior).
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
 * Bot-speed → ms-per-bot-action map. Verbatim from artifact line 57.
 */
export const BOT_SPEED_MS = { fast: 400, normal: 850, slow: 1500 } as const;
export type BotSpeed = keyof typeof BOT_SPEED_MS;
