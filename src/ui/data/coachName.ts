// The name of the player's Coach, read on its own so the table can ask it
// without loading the regulars' talk (regularsTalk.ts keeps it, under the same
// key, once a Coach has sat down with the Claude-powered regulars on). The
// Coach plays at the full level in every game (bots/form.ts).

import { readJson } from './browserStore.js';

/** Where the regulars' notebooks, greetings and the Coach's name are kept. */
export const REGULARS_KEY = 'trystero:regulars:v1';

export function coachName(): string | undefined {
  const coach = readJson<{ coach?: unknown } | null>(REGULARS_KEY)?.coach;
  return typeof coach === 'string' ? coach : undefined;
}
