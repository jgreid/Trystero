// Playtest feedback, the browser side: where the thumbs go, who is voting (an
// anonymous per-browser id), and the send itself. The payload's shape and its
// validation live in src/wire/feedback.ts, shared with the Worker.
//
// Feedback goes to the same Worker as remote play: the lobby this build was
// deployed with (VITE_LOBBY_URL, or the tester's own Settings → Network
// address), or at a remote table the room's own Worker. A local build with no
// lobby has nowhere to send, and the prompt does not show.

import { mintPlayerId } from './identity.js';
import { BUILD } from './diagnostics.js';
import type { FeedbackSubmission } from '../../wire/feedback.js';

export const TESTER_KEY = 'trystero:tester';

/**
 * The feedback endpoint for a lobby address (a remote table passes its room's
 * Worker, lobby.ts lobbyBaseForRoom), or null when there is none. Reads the
 * address the way lobby.ts normalizeLobbyBase does (http(s), ws(s) or a bare
 * host); not imported from there because lobby.ts stays off the main chunk
 * (App loads it lazily) and this runs on every hand summary.
 */
export function feedbackEndpoint(lobby: string): string | null {
  let candidate = lobby.trim();
  if (candidate === '') return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `${/^(localhost|127\.0\.0\.1)/.test(candidate) ? 'http' : 'https'}://${candidate}`;
  }
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (u.protocol === 'ws:') u.protocol = 'http:';
  else if (u.protocol === 'wss:') u.protocol = 'https:';
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}/api/feedback`;
}

let memoryTester: string | null = null;

/**
 * This browser's anonymous tester id: random, kept in localStorage, never
 * tied to a name unless the tester set one. Lets the read side tell "five
 * people liked it" from "one person tapped five times".
 */
export function testerId(): string {
  try {
    const saved = window.localStorage.getItem(TESTER_KEY);
    if (saved !== null && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
    const fresh = `t-${mintPlayerId().slice(2, 22)}`;
    window.localStorage.setItem(TESTER_KEY, fresh);
    return fresh;
  } catch {
    memoryTester ??= `t-${mintPlayerId().slice(2, 22)}`;
    return memoryTester;
  }
}

/** A fresh entry id. A second send with it (the note after the thumb) updates the entry. */
export const newFeedbackId = (): string => `f-${mintPlayerId().slice(2)}`;

/** The build line every entry carries. */
export const buildTag = (): string => `${BUILD.version} (${BUILD.sha})`;

/**
 * Post one submission. Never throws: feedback is best effort, and a failed
 * send must not disturb the table. `keepalive` lets a send that is still in
 * flight when the summary closes (Next Hand) finish anyway.
 */
export async function sendFeedback(
  endpoint: string,
  submission: FeedbackSubmission,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}
