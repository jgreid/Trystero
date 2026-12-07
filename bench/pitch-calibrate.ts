// Pitch: check the bidder's point estimate (bots/pitchBot.ts pitchExpectation)
// against play. For each deal every seat in turn is made the pitcher (it bids
// 4, the others pass), the bots play the hand out, and the points the
// pitching side won are tabulated against what the hand expected.
//
//   npx tsx bench/pitch-calibrate.ts [deals=3000] [bot=tactician]

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { SeatIndex } from '../src/core/types.js';
import { teamOf } from '../src/core/types.js';
import { pitch } from '../src/games/pitch.js';
import { BOTS } from '../src/bots/index.js';
import { bestPitch } from '../src/bots/pitchBot.js';
import { PITCH_PARTNERS, pitchPoints } from '../src/modules/pitch.js';
import { mulberry32 } from '../src/modules/prng.js';
import { playOut, standardRngPool } from '../src/sim/runner.js';

const deals = Number(process.argv[2] ?? 3000);
const bot = BOTS[process.argv[3] ?? 'tactician'];
if (!bot) throw new Error(`no bot ${process.argv[3]}`);
const bots = [bot, bot, bot, bot];

interface Bucket { n: number; sum: number; ge: number[]; parts: number[] }
const buckets = new Map<number, Bucket>();
for (let d = 0; d < deals; d++) {
  const dealt = dealHand(pitch, makeMatch(pitch), mulberry32(210_000 + d));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    let st = dealt;
    while (st.phase.kind === 'auction') {
      const who = st.phase.toCall;
      st = applyMove(pitch, st, { kind: 'call', seat: who, call: who === seat ? { kind: 'bid', level: 4, strain: 'notrump' } : { kind: 'pass' } });
    }
    const end = playOut(pitch, bots, st, standardRngPool(d * 41 + seat * 7));
    const won = pitchPoints(end);
    const side = teamOf(PITCH_PARTNERS, seat);
    const points = won.points[side];
    const key = Math.round(bestPitch(dealt.hands[seat]).expected * 4) / 4;
    const b = buckets.get(key) ?? { n: 0, sum: 0, ge: [0, 0, 0], parts: [0, 0, 0, 0] };
    b.n++;
    b.sum += points;
    for (let k = 2; k <= 4; k++) if (points >= k) b.ge[k - 2]!++;
    [won.high, won.low, won.jack, won.game].forEach((w, i) => { if (w === side) b.parts[i]!++; });
    buckets.set(key, b);
  }
}
const pct = (a: number, n: number) => `${((100 * a) / n).toFixed(0)}%`.padStart(5);
console.log('expect      n   mean   >=2   >=3   >=4 | high   low  jack  game');
for (const [key, b] of [...buckets.entries()].sort((a, c) => a[0] - c[0])) {
  console.log(
    `${key.toFixed(2).padStart(6)} ${String(b.n).padStart(6)} ${(b.sum / b.n).toFixed(2).padStart(6)} ${b.ge.map((g) => pct(g, b.n)).join(' ')} | ${b.parts.map((p) => pct(p, b.n)).join(' ')}`,
  );
}
