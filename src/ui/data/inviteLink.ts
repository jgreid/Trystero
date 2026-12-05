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

import { sanitizeDisplayName } from '../../wire/displayName.js';

export interface InvitePayload {
  /** The room's WebSocket URL (ws:// or wss://), without any playerId. */
  readonly wsUrl: string;
  /** Game id the joiner's client should render with (e.g. 'hearts'). */
  readonly gameId: string;
  /**
   * `'spectator'` for a read-only link: the opener subscribes with `spectate`
   * instead of taking a seat. Absent (the default) means join as a player.
   */
  readonly role?: 'spectator';
  /**
   * The inviting player's display name, for the friend's join card ("Ada
   * invited you"). Cosmetic and attacker-suppliable: sanitized on parse and
   * only ever rendered as text.
   */
  readonly from?: string;
}

/** Build an invite link on top of `appHref` (any existing fragment is replaced). */
export function buildInviteLink(appHref: string, invite: InvitePayload): string {
  const base = appHref.split('#')[0]!;
  const params = new URLSearchParams({ ws: invite.wsUrl, game: invite.gameId });
  if (invite.role === 'spectator') params.set('role', 'spectator');
  if (invite.from !== undefined && invite.from !== '') params.set('from', invite.from);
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
  // `role` is optional: absent or `seated` means take a seat, `spectator`
  // means watch. Anything else is a malformed (or tampered) link, not a seat.
  const role = params.get('role');
  if (role !== null && role !== 'seated' && role !== 'spectator') return null;
  const from = sanitizeDisplayName(params.get('from') ?? '') ?? undefined;
  return {
    wsUrl,
    gameId,
    ...(role === 'spectator' ? { role } : {}),
    ...(from !== undefined ? { from } : {}),
  };
}
