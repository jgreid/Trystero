// This hand's points as they reached the match total, per seat. Usually the
// scored points; two games adjust them when the match is finalized (Five
// Hundred's 490 cap, Hearts' moon), and the summary must show what was added,
// or its sums do not add up.

import type { HandScoreResult, MatchState } from '../../../core/types.js';
import { fiveHundredHandRow } from './FiveHundredBreakdown.js';
import { heartsHandRow } from './HeartsBreakdown.js';

export function handRow(gameId: string, result: HandScoreResult, match: MatchState): readonly number[] {
  if (gameId === 'fiveHundred') return fiveHundredHandRow(result, match);
  if (gameId === 'hearts') return heartsHandRow(result, match);
  return result.handScores;
}
