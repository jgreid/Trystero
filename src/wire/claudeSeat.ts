// The Claude seat's two constants, apart from the rest of src/wire/regulars.ts
// (which re-exports them) so the table's first-paint code can name the seat
// without carrying the prompts.

/** The name the Claude seat sits under. Not one of the regulars' names. */
export const CLAUDE_SEAT_NAME = 'Claude';

/** The one game with a Claude seat. */
export const CLAUDE_SEAT_GAMES = ['hearts'] as const;
export type ClaudeSeatGame = (typeof CLAUDE_SEAT_GAMES)[number];
export const isClaudeSeatGame = (g: unknown): g is ClaudeSeatGame => typeof g === 'string' && (CLAUDE_SEAT_GAMES as readonly string[]).includes(g);
