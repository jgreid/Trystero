// Bridge bidding systems head to head: a duplicate teams match.
//
// Team A plays `--candidate` (default: the Forcing 1♣), team B Standard
// American. Every deal is played twice: at table 1 team A sits North-South, at
// table 2 East-West, with the same cards, so the luck of the deal cancels and
// what is left is the difference the systems make. Each board's swing is
// converted to IMPs (impsFromDiff, which is unsigned: the sign is put back), and the report gives the mean IMPs a board
// for team A with a 95 % interval over the boards.
//
// Card play is the same for both teams: the Tactician by default (fast), or the
// Strategist's double-dummy PIMC with --pimc (slow; a few hundred boards).
//
//   tsx bench/bridge-systems.ts                 # 2000 boards, Tactician play
//   tsx bench/bridge-systems.ts 300 --pimc      # PIMC play
//   tsx bench/bridge-systems.ts 2000 --seed=7   # another deal stream

// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { BiddingAgreements, BiddingSystemId, HandState } from '../src/core/types.js';
import type { BotStrategy } from '../src/bots/types.js';
import { botMove, standardRngPool } from '../src/sim/runner.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import { tacticianBot } from '../src/bots/tactician.js';
import { strategistBot } from '../src/bots/strategist.js';
import { loadBridgePlay } from '../src/bots/bridgePlayLoader.js';
import { mulberry32 } from '../src/modules/prng.js';
import { impsFromDiff } from '../src/modules/scoring.js';

const args = process.argv.slice(2);
const boards = Number(args.find((a) => /^\d+$/.test(a)) ?? 2000);
const seed0 = Number(args.find((a) => a.startsWith('--seed='))?.slice(7) ?? 1);
const pimc = args.includes('--pimc');
const candidate = (args.find((a) => a.startsWith('--candidate='))?.slice(12) ?? 'forcingClub') as BiddingSystemId;
const player = pimc ? strategistBot : tacticianBot;

/** Play one table: `agreements` give each side's system. Returns N-S's raw score and the contract. */
function playTable(dealSeed: number, agreements: BiddingAgreements): { ns: number; contract: string } {
  const match = makeMatch(bridge);
  const bot: BotStrategy = { ...player, chooseCall: (ctx) => bridgeBidder({ ...ctx, agreements }) };
  const bots = [bot, bot, bot, bot];
  const rng = standardRngPool(dealSeed);
  let state: HandState = dealHand(bridge, match, mulberry32(dealSeed));
  for (let guard = 0; state.phase.kind !== 'scoring' && guard < 500; guard++) {
    state = applyMove(bridge, state, botMove(bridge, bots, state, rng));
  }
  const scored = bridge.scoring(state);
  const c = state.contract;
  const contract = c ? `${c.level}${c.strain}${c.doubling === 'none' ? '' : 'x'}` : 'pass';
  return { ns: (scored.handScores[0] ?? 0) - (scored.handScores[1] ?? 0), contract };
}

async function main(): Promise<void> {
  if (pimc) await loadBridgePlay();
  const imps: number[] = [];
  let differentContract = 0;
  for (let b = 0; b < boards; b++) {
    const dealSeed = seed0 + b;
    // Table 1: team A (candidate) North-South. Table 2: team A East-West.
    const t1 = playTable(dealSeed, { systems: [candidate, 'sa'] });
    const t2 = playTable(dealSeed, { systems: ['sa', candidate] });
    // Team A's net: its N-S score at table 1 minus team B's N-S score at table 2.
    const diff = t1.ns - t2.ns;
    imps.push(Math.sign(diff) * impsFromDiff(diff));
    if (t1.contract !== t2.contract) differentContract++;
  }
  const n = imps.length;
  const mean = imps.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(imps.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  const half = (1.96 * sd) / Math.sqrt(n);
  console.log(`${candidate} vs Standard American — ${n} boards, ${pimc ? 'PIMC' : 'Tactician'} play, seed ${seed0}`);
  console.log(`  boards where the contracts differ: ${differentContract} (${((100 * differentContract) / n).toFixed(1)} %)`);
  console.log(`  IMPs a board for ${candidate}: ${mean.toFixed(3)} ± ${half.toFixed(3)} (95 % CI)`);
  console.log(`  per 16-board match: ${(mean * 16).toFixed(2)} ± ${(half * 16).toFixed(2)} IMPs`);
}

void main();
