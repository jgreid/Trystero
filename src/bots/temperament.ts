// A regular's temperament, drawn from its name: the same name sits down with
// the same disposition at every table and every visit, so a player who meets
// it often can come to know it. Nothing on the table says what it is (Jeff,
// 2026-12-12: "it should be something you discover").
//
// Temperament is not skill: it moves a bot only among plays its level already
// finds worth making (see `Temperament` in types.ts).

import type { Temperament } from './types.js';

/** The nerve a name can draw: two cautious, one even, two bold. */
export const NERVE_LEVELS: readonly number[] = [-1, -0.5, 0, 0.5, 1];

/** FNV-1a over the name's UTF-16 units: a fixed hash, the same in every runtime. */
function hash(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The temperament `name` plays with: its nerve, and its aim and its tempo on the same five steps, each drawn apart. */
export function temperamentOf(name: string): Temperament {
  const h = hash(name);
  const steps = NERVE_LEVELS.length;
  return { nerve: NERVE_LEVELS[h % steps]!, aim: NERVE_LEVELS[Math.floor(h / steps) % steps]!, tempo: NERVE_LEVELS[Math.floor(h / (steps * steps)) % steps]! };
}
