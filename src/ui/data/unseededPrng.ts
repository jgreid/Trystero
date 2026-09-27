// The one sanctioned Math.random in the product: a fresh, unseeded PRNG for
// the UI's own play (a new deal, a bot's stream when no seed is pinned).
//
// It lives here, in src/ui, because CLAUDE.md forbids Math.random in core,
// modules, games, bots and server. Everything below the UI takes a `PRNG`;
// the Node WsClient seeds its default from crypto.getRandomValues instead.

import { mulberry32, type SeedablePRNG } from '../../modules/prng.js';

/** A `mulberry32` seeded from Math.random — for the UI's non-test code paths. */
export function unseededPrng(): SeedablePRNG {
  return mulberry32(Math.floor(Math.random() * 2 ** 31));
}
