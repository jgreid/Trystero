// Lazy loader for the Bridge card-play engine (PIMC over the double-dummy
// solver). `bridgePlay.ts` and `doubleDummy.ts` are ~750 lines that only a game
// with `botHints.useDoubleDummy` ever runs, so the Strategist reaches them
// through a dynamic import — the bundler splits them into their own chunk, off
// the first-paint path — instead of a static one.
//
// Loading is asynchronous and bot moves are not, so a driver that can wait
// calls `BotStrategy.prepare(def)` (which lands here) before the first move.
// A caller that cannot wait still gets a legal move: until the module is in,
// the Strategist plays the Tactician's card for a double-dummy game.

// The DDS WebAssembly solver (modules/ddsSolver.ts) loads alongside: the
// module counts as loaded once both have arrived, or DDS has failed (PIMC
// then keeps the in-house endgame solver).

// A type-only import is erased at build time, so it adds no static edge.
import type * as BridgePlay from './bridgePlay.js';
import { loadDdsSolver } from '../modules/ddsSolver.js';

type BridgePlayModule = typeof BridgePlay;

let loaded: BridgePlayModule | null = null;
let pending: Promise<BridgePlayModule> | null = null;
let failed = false;

/** The module if it has finished loading, else null. */
export function bridgePlayIfLoaded(): BridgePlayModule | null {
  return loaded;
}

/**
 * Load the module once; concurrent callers share one import. A failed import
 * (a stale chunk after a redeploy, a dropped connection) is remembered, so a
 * driver waiting on `prepare` is not handed a fresh rejection on every turn —
 * the Strategist keeps playing its fallback and a reload picks up the new build.
 */
export function loadBridgePlay(): Promise<BridgePlayModule> {
  if (loaded) return Promise.resolve(loaded);
  if (!pending) {
    pending = Promise.all([import('./bridgePlay.js'), loadDdsSolver()]).then(
      ([mod]) => {
        loaded = mod;
        return mod;
      },
      (err: unknown) => {
        failed = true;
        throw err;
      },
    );
  }
  return pending;
}

/** True once a load has been attempted and failed. */
export function bridgePlayLoadFailed(): boolean {
  return failed;
}
