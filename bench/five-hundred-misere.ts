// Five Hundred: how often a misère comes home, by how dangerous the hand
// looked before the kitty (`misereDangerCount`). The second caller is made
// to bid misère over a forced 7♠ on every deal; everything after (the kitty
// discard, the play, the defence) is the bots'. Prints the made rate per
// danger count: the table behind `MISERE_MAKE` in bots/fiveHundredBidder.ts.
// Beside it, how many of those hands could be beaten with every card seen
// (bots/misereSolver.ts): the most any defence could do.
//
//   npx tsx bench/five-hundred-misere.ts [deals=4000] [--open] [--bot=forecaster]
//     --defence=rules   the defenders play the Tactician's rule alone (no solving): the defence before 2026-12-11
//     --declarer=rules  the declarer plays the Tactician's rule alone: the declarer before 2026-12-12
//     --table [--nerve=N]  no forced bid: N hands as the bots bid them; prints how many are played at misère and made
//     --from=N          start at deal N (fresh deals for a confirming run)
//     --max-danger=N    only hands with at most N dangerous cards (the ones a bot might bid on)

import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import type { SeatIndex } from '../src/core/types.js';
import { fiveHundred } from '../src/games/index.js';
import { MISERE_CALL, OPEN_MISERE_CALL } from '../src/modules/fiveHundred.js';
import { mulberry32 } from '../src/modules/prng.js';
import { BOTS } from '../src/bots/index.js';
import { withTemperament } from '../src/bots/types.js';
import '../src/bots/allBotKits.js';
import { misereDangerCount } from '../src/bots/fiveHundredBidder.js';
import { misereBeatableFrom } from '../src/bots/misereDefence.js';
import { tacticianPlayoutCard } from '../src/bots/tactician.js';

const deals = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 4000);
const open = process.argv.includes('--open');
const botName = process.argv.find((a) => a.startsWith('--bot='))?.slice(6) ?? 'tactician';
const bot = BOTS[botName];
if (!bot) throw new Error(`no bot ${botName}`);

const rulesDefence = process.argv.includes('--defence=rules');
const rulesDeclarer = process.argv.includes('--declarer=rules');
const from = Number(process.argv.find((a) => a.startsWith('--from='))?.slice(7) ?? 0);
const maxDanger = Number(process.argv.find((a) => a.startsWith('--max-danger='))?.slice(13) ?? 99);

if (process.argv.includes('--table')) {
  const nerve = Number(process.argv.find((a) => a.startsWith('--nerve='))?.slice(8) ?? 0);
  const seatBot = withTemperament(bot, { nerve });
  let played = 0;
  let home = 0;
  let openPlayed = 0;
  for (let i = from; i < from + deals; i++) {
    let s = dealHand(fiveHundred, { ...makeMatch(fiveHundred), dealer: (i % 4) as SeatIndex }, mulberry32(60_000 + i));
    const rng = mulberry32(95_000 + i);
    let guard = 400;
    while (s.phase.kind !== 'scoring' && guard-- > 0) {
      const seat: SeatIndex | undefined =
        s.phase.kind === 'auction' ? s.phase.toCall : s.phase.kind === 'trumpSelection' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : undefined;
      if (seat === undefined) break;
      const move = chooseMoveForPhase(seatBot, { state: s, def: fiveHundred, seat, rng });
      if (!move) throw new Error('no move');
      s = applyMove(fiveHundred, s, move);
    }
    const c = s.contract;
    if (s.phase.kind !== 'scoring' || !c?.misere) continue;
    played++;
    if (c.misere === 'open') openPlayed++;
    if (s.completedTricks.every((t) => t.winner !== c.declarer)) home++;
  }
  console.log(`${deals} hands, ${botName} at every seat, nerve ${nerve}: ${played} misères (${openPlayed} open), ${home} made`);
  console.log(`TABLE ${JSON.stringify({ deals, played, openPlayed, home })}`);
  process.exit(0);
}

const made: number[] = [];
const tried: number[] = [];
const beatable: number[] = [];
for (let i = from; i < from + deals; i++) {
  let s = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(40_000 + i));
  if (s.phase.kind !== 'auction') throw new Error('expected an auction');
  const first = s.phase.toCall;
  const bidder = ((first + 1) % 4) as SeatIndex;
  const danger = Math.min(6, misereDangerCount(s.hands[bidder]));
  if (danger > maxDanger) continue;
  s = applyMove(fiveHundred, s, { kind: 'call', seat: first, call: { kind: 'bid', level: 7, strain: 'spades' } });
  s = applyMove(fiveHundred, s, { kind: 'call', seat: bidder, call: open ? OPEN_MISERE_CALL : MISERE_CALL });
  while (s.phase.kind === 'auction') s = applyMove(fiveHundred, s, { kind: 'call', seat: s.phase.toCall, call: { kind: 'pass' } });
  const rng = mulberry32(90_000 + i);
  let guard = 200;
  let faceUp: boolean | null | undefined;
  while (s.phase.kind !== 'scoring' && guard-- > 0) {
    if (s.phase.kind === 'playing' && faceUp === undefined) faceUp = misereBeatableFrom(s);
    const seat: SeatIndex =
      s.phase.kind === 'trumpSelection' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : bidder;
    const move =
      s.phase.kind === 'playing' && (seat === bidder ? rulesDeclarer : rulesDefence)
        ? { kind: 'play' as const, seat, card: tacticianPlayoutCard({ state: s, def: fiveHundred, seat, rng }) }
        : chooseMoveForPhase(bot, { state: s, def: fiveHundred, seat, rng });
    if (!move) throw new Error('no move');
    s = applyMove(fiveHundred, s, move);
  }
  if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
  tried[danger] = (tried[danger] ?? 0) + 1;
  if (faceUp) beatable[danger] = (beatable[danger] ?? 0) + 1;
  if (s.completedTricks.every((t) => t.winner !== bidder)) made[danger] = (made[danger] ?? 0) + 1;
}
console.log(`${open ? 'Open misère' : 'Misère'}, ${deals} deals, ${botName} at every seat${rulesDefence ? ', defenders on the rule alone' : ''}${rulesDeclarer ? ', declarer on the rule alone' : ''}`);
let all = 0;
let allMade = 0;
let allBeatable = 0;
tried.forEach((n, d) => {
  const m = made[d] ?? 0;
  all += n;
  allMade += m;
  allBeatable += beatable[d] ?? 0;
  const p = m / n;
  console.log(
    `  ${d}${d === 6 ? '+' : ' '} dangerous cards: ${String(n).padStart(5)} hands, made ${(100 * p).toFixed(1)}% ± ${(196 * Math.sqrt((p * (1 - p)) / n)).toFixed(1)}%` +
      ` (safe with every card seen: ${(100 - (100 * (beatable[d] ?? 0)) / n).toFixed(0)}%)`,
  );
});
const pm = allMade / all;
console.log(`  all: made ${(100 * pm).toFixed(1)}% ± ${(196 * Math.sqrt((pm * (1 - pm)) / all)).toFixed(1)}% (safe with every card seen: ${(100 - (100 * allBeatable) / all).toFixed(1)}%)`);
console.log(`RAW ${JSON.stringify({ tried, made, beatable })}`);
