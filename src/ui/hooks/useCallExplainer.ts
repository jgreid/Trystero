// The Bridge call explanations, loaded on first use (bundle budget: they are
// Bridge-only and off the first-paint path). Returns `describeCall` once its
// chunk has arrived, null before that (the auction shows no explanations for
// that beat) or if it failed to load (it stays without them).

import { useEffect, useState } from 'react';
import type { describeCall } from '../../bots/bridgeExplain.js';

type Describe = typeof describeCall;

let loaded: Describe | null = null;
let pending: Promise<Describe> | null = null;

/** `wanted` false (a game with its own `describeBid`) loads nothing and returns null. */
export function useCallExplainer(wanted = true): Describe | null {
  const [fn, setFn] = useState<Describe | null>(() => loaded);
  useEffect(() => {
    if (fn !== null || !wanted) return;
    let live = true;
    pending ??= import('../../bots/bridgeExplain.js').then((m) => (loaded = m.describeCall));
    pending.then(
      (f) => {
        if (live) setFn(() => f);
      },
      () => {
        pending = null; // a later mount may try again
      },
    );
    return () => {
      live = false;
    };
  }, [fn, wanted]);
  return wanted ? fn : null;
}
