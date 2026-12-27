// Today's puzzles on the home screen: the daily Bridge board and The Muted
// Horn's daily lot as one set. For each, whether today's is played and how it
// went, and one streak for the set: a day counts when either was played, so
// the number says "you came by", whichever puzzle it was for.
//
// Read from what the daily pages already keep (one result a day each), so
// there is no second record to drift. This file loads with the home screen:
// it imports no game, and reads the lot's results by the key's own text
// (hornDaily.ts, which owns the key, deals cards). A test holds the two equal.

import { DAILY_RESULTS_KEY, computeStreak, type Streak } from './dailyStreak.js';

/** `DISPATCH_RESULTS_KEY` of hornDaily.ts. */
export const LOT_RESULTS_KEY = 'trystero:dispatch:results';

export interface TodayPuzzle {
  readonly href: string;
  /** The card's name, and the link's whole name. */
  readonly name: string;
  readonly label: string;
  /** How today's went, in a few words; null while it waits to be played. */
  readonly result: string | null;
}

export interface Today {
  readonly puzzles: readonly TodayPuzzle[];
  readonly streak: Streak;
}

type Stored = Record<string, { readonly imps?: unknown; readonly delivered?: unknown } | null>;

function read(storage: Pick<Storage, 'getItem'> | null, key: string): Stored {
  try {
    const raw = JSON.parse(storage?.getItem(key) ?? '{}') as unknown;
    return typeof raw === 'object' && raw !== null ? (raw as Stored) : {};
  } catch {
    return {};
  }
}

/** Today's set as of the day `today` (`YYYY-MM-DD`, dailyKey). */
export function todaysPuzzles(storage: Pick<Storage, 'getItem'> | null, today: string): Today {
  const boards = read(storage, DAILY_RESULTS_KEY);
  const lots = read(storage, LOT_RESULTS_KEY);
  const imps = boards[today]?.imps;
  const lot = lots[today];
  const tried = lot?.delivered;
  const puzzles: TodayPuzzle[] = [
    {
      href: '?daily',
      name: 'Bridge',
      label: "Today's Bridge board",
      result: typeof imps === 'number' ? `${imps > 0 ? '+' : imps < 0 ? '−' : ''}${Math.abs(imps)} IMP${Math.abs(imps) === 1 ? '' : 's'}` : null,
    },
    {
      href: '?daily=horn',
      name: 'Muted Horn',
      label: "Today's Muted Horn lot",
      result: lot == null ? null : typeof tried === 'number' ? `In ${tried} ${tried === 1 ? 'try' : 'tries'}` : 'Returned',
    },
  ];
  const days: Record<string, number> = {};
  for (const [k, v] of Object.entries(boards)) if (typeof v?.imps === 'number') days[k] = 1;
  for (const [k, v] of Object.entries(lots)) if (v != null) days[k] = 1;
  return { puzzles, streak: computeStreak(days, today) };
}
