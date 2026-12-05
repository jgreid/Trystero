// "Copy diagnostics" (V3_HARDENING_PLAN E5): one plain-text block a tester
// pastes into an issue, identifying the build, the mode and where the match
// was. The same builder serves remote Diagnostics, local Diagnostics
// (Settings → Rules) and the crash screen, so every report has the same shape.
//
// No secrets: a remote player id is shown as the same 8-hex tag the Worker
// logs (docs/RUNBOOK.md), so a report can be matched to `wrangler tail`
// without pasting the id — the id is the player's only credential.

export type DiagnosticValue = string | number | boolean | null | undefined;

/** The build this page came from. */
export const BUILD = {
  version: __APP_VERSION__,
  sha: __GIT_SHA__,
} as const;

/** The Worker's player tag (worker/src/log.ts `playerTag`), duplicated so the UI needs no Worker import. */
export function playerTag(playerId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < playerId.length; i++) {
    h ^= playerId.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Render diagnostics as `key: value` lines, build first, user agent and time
 * last. `null` / `undefined` values are skipped.
 */
export function formatDiagnostics(fields: Readonly<Record<string, DiagnosticValue>>): string {
  const lines = [`trystero: ${BUILD.version} (${BUILD.sha})`];
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined || v === '') continue;
    lines.push(`${k}: ${String(v)}`);
  }
  // The page's origin (never its path or hash, which can hold an invite):
  // the Worker admits only exact origins, so a preview or old address shows here.
  if (typeof window !== 'undefined') lines.push(`page: ${window.location.origin}`);
  if (typeof navigator !== 'undefined') lines.push(`agent: ${navigator.userAgent}`);
  if (typeof window !== 'undefined') lines.push(`viewport: ${window.innerWidth}x${window.innerHeight}`);
  lines.push(`time: ${new Date().toISOString()}`);
  return lines.join('\n');
}
