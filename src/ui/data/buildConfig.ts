// Deployment-time configuration, baked in by Vite from `VITE_*` environment
// variables (the deploy workflow sets them per environment; a local build
// leaves them unset).
//
//   VITE_LOBBY_URL — the Worker this build talks to (create-match and the
//     rooms it mints). With it set, "Create match" works without anyone
//     typing a server address; Settings → Network can still override it.

/** The lobby this build was deployed with, or '' for a local build. */
export const BUILT_IN_LOBBY_URL: string = (import.meta.env.VITE_LOBBY_URL ?? '').trim();

/** The lobby to use: the player's own setting when they typed one, else the built-in one. */
export function effectiveLobbyUrl(setting: string, builtIn: string = BUILT_IN_LOBBY_URL): string {
  const own = setting.trim();
  return own !== '' ? own : builtIn;
}
