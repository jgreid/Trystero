// The name of the player's Coach, read on its own so the table can ask it
// without loading the regulars' talk (regularsTalk.ts keeps it, under the same
// key, once a Coach has sat down with the Claude-powered regulars on). The
// Coach plays at the full level in every game (bots/form.ts).

/** Where the regulars' notebooks, greetings and the Coach's name are kept. */
export const REGULARS_KEY = 'trystero:regulars:v1';

export function coachName(): string | undefined {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(REGULARS_KEY);
    const coach: unknown = raw ? (JSON.parse(raw) as { coach?: unknown } | null)?.coach : undefined;
    return typeof coach === 'string' ? coach : undefined;
  } catch {
    return undefined;
  }
}
