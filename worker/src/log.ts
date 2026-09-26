// Structured logs (V3_HARDENING_PLAN D6). One JSON object per line on
// `console.log`, which Workers forwards to `wrangler tail` and Workers Logs
// (`[observability]` in wrangler.toml). Every line has an `evt` name; room
// events carry `room` (`gameId:matchId`) so a tail can be filtered to one
// match with `wrangler tail --search <matchId>`.
//
// Player ids are the only credential a player has (STAGE3_PROTOCOL "Known
// limitations"), so they are never logged: `playerTag` is a short, stable,
// non-reversible tag that still lets you follow one player through a tail.

export type LogFields = Readonly<Record<string, string | number | boolean | null | undefined>>;

export function logEvent(evt: string, fields: LogFields = {}): void {
  console.log(JSON.stringify({ evt, ...fields }));
}

export function logError(evt: string, fields: LogFields = {}): void {
  console.error(JSON.stringify({ evt, level: 'error', ...fields }));
}

/** An 8-hex-digit FNV-1a tag for a player id: stable across lines, useless as a credential. */
export function playerTag(playerId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < playerId.length; i++) {
    h ^= playerId.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The error's message, for a log field. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
