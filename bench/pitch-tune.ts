// Pitch: A/B two sets of bidding constants (bots/pitchBot.ts PitchBidParams).
// Each deal is played twice with the sides swapped; the cards are played by
// the shared heuristic. Prints side A's mean score difference per hand.
//
//   npx tsx bench/pitch-tune.ts <deals> '<A json>' '<B json>'

import '../src/bots/allBotKits.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { pitch } from '../src/games/pitch.js';
import { DEFAULT_PITCH_BID, makePitchBidder, type PitchBidParams } from '../src/bots/pitchBot.js';
import { tacticianBot } from '../src/bots/tactician.js';
import type { BotStrategy } from '../src/bots/types.js';
import { pitchSeatReward } from '../src/modules/pitch.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';

const deals = Number(process.argv[2] ?? 2000);
const parse = (s: string | undefined): PitchBidParams => ({ ...DEFAULT_PITCH_BID, ...(s ? (JSON.parse(s) as Partial<PitchBidParams>) : {}) });
const bot = (p: PitchBidParams): BotStrategy => ({ ...tacticianBot, chooseCall: makePitchBidder(p) });
const a = bot(parse(process.argv[3]));
const b = bot(parse(process.argv[4]));

const diffs: number[] = [];
for (let d = 0; d < deals; d++) {
  const dealt = dealHand(pitch, { ...makeMatch(pitch), dealer: (d % 4) as 0 | 1 | 2 | 3 }, mulberry32(770_000 + d));
  const one = playOut(pitch, [a, b, a, b], dealt, standardRngPool(d));
  const two = playOut(pitch, [b, a, b, a], dealt, standardRngPool(d));
  diffs.push((pitchSeatReward(one, 0) + pitchSeatReward(two, 1)) / 2);
}
const mean = diffs.reduce((s, x) => s + x, 0) / diffs.length;
const sd = Math.sqrt(diffs.reduce((s, x) => s + (x - mean) ** 2, 0) / (diffs.length - 1));
console.log(`A − B per hand: ${mean.toFixed(3)} ± ${((1.96 * sd) / Math.sqrt(diffs.length)).toFixed(3)} (${deals} deals, both ways)`);
