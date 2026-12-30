// When a daily page's one hand is over: scored, and the last trick's beat held.

import { useEffect, useState } from 'react';

/**
 * True once the hand is scored and its last trick has been shown (useMatch's
 * trick hold). The hold starts an effect after the scoring state lands, so
 * "scoring and not held" is true for a moment before it: that moment is
 * waited out. It stays true: a daily table is mounted for one hand.
 */
export function useHandOver(scoring: boolean, trickHoldActive: boolean): boolean {
  const quiet = scoring && !trickHoldActive;
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!quiet) return;
    const t = setTimeout(() => setOver(true), 60);
    return () => clearTimeout(t);
  }, [quiet]);
  return over;
}
