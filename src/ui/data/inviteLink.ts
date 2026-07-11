// Invite links — a shareable URL that drops a friend straight into a remote
// match. The link is the app's own address with a `#join` fragment carrying
// the match's WebSocket URL and game id:
//
//   https://app.example/#join?ws=<encoded room url>&game=hearts
//
// App.tsx parses the fragment once at mount, applies it to settings
// (mode=remote, remoteUrl, gameId), and strips it from the address bar so a
// reload doesn't re-apply a stale invite. A fragment (not a query string) so
// any static host serves the SPA without a rewrite rule and the room URL
// never reaches server logs.

export interface InvitePayload {
  /** The room's WebSocket URL (ws:// or wss://), without any playerId. */
  readonly wsUrl: string;
  /** Game id the joiner's client should render with (e.g. 'hearts'). */
  readonly gameId: string;
}

/** Build an invite link on top of `appHref` (any existing fragment is replaced). */
export function buildInviteLink(appHref: string, invite: InvitePayload): string {
  const base = appHref.split('#')[0]!;
  const params = new URLSearchParams({ ws: invite.wsUrl, game: invite.gameId });
  return `${base}#join?${params.toString()}`;
}

/**
 * Parse a location fragment into an invite, or null if it isn't one.
 *
 * Defensive on both fields: the fragment is attacker-suppliable (anyone can
 * craft a link), so the ws URL must actually parse as ws:/wss: — nothing
 * else ever reaches `new WebSocket` — and the game id must be a plain
 * catalog-shaped token. Callers still confirm the id exists in the catalog.
 */
export function parseInviteHash(hash: string): InvitePayload | null {
  if (!hash.startsWith('#join?')) return null;
  const params = new URLSearchParams(hash.slice('#join?'.length));
  const wsUrl = params.get('ws') ?? '';
  const gameId = params.get('game') ?? '';
  if (!/^[a-zA-Z0-9_-]+$/.test(gameId)) return null;
  try {
    const u = new URL(wsUrl);
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return null;
  } catch {
    return null;
  }
  return { wsUrl, gameId };
}
