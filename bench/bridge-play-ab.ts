// Bridge card play head to head: PIMC over the DDS WebAssembly solver (search
// on every decision) against PIMC over the in-house solver (search only in the
// last seven cards, the Tactician's card before that). A duplicate teams match:
// the same deals, the same auctions (the plain Standard American bidder, no simulation, for every
// seat, so both tables bid alike), each team playing North-South at one table
// and East-West at the other. Reports IMPs a board for the DDS team with a 95 %
// interval, and the time a decision takes on each side.
//
//   tsx bench/bridge-play-ab.ts            # 100 boards, 20 worlds a decision
//   tsx bench/bridge-play-ab.ts 300 --worlds=10 --seed=7
//   tsx bench/bridge-play-ab.ts 300 --auction   # both DDS: layouts that fit the
//                                                # auction (bridgeInference.ts) vs auction-blind
//   --draws=N --repairs=M   the auction-aware side's sampler (default 4 draws, 300 swaps)
//   tsx bench/bridge-play-ab.ts 150 --worlds-ab=60 # shipped config; 60 layouts a decision vs --worlds
//   tsx bench/bridge-play-ab.ts 150 --features=rebid,infer,signal
//                                                # both auction-aware; the candidate adds the
//                                                # re-bid check / play inference / signals

// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { bridge } from '../src/games/bridge.js';
import { plainBridgeBidder as bridgeBidder } from '../src/bots/bridgeBidder.js';
import { DEFAULT_PIMC_CONFIG, pimcChooseCard, type PimcConfig } from '../src/bots/bridgePlay.js';
import { loadDdsSolver } from '../src/modules/ddsSolver.js';
import { mulberry32 } from '../src/modules/prng.js';
import { impsFromDiff } from '../src/modules/scoring.js';
import { controllerOf } from '../src/core/types.js';

const args = process.argv.slice(2);
const boards = Number(args.find((a) => /^\d+$/.test(a)) ?? 100);
const seed0 = Number(args.find((a) => a.startsWith('--seed='))?.slice(7) ?? 1);
const worlds = Number(args.find((a) => a.startsWith('--worlds='))?.slice(9) ?? 20);

const auctionMode = args.includes('--auction');
const features = (args.find((a) => a.startsWith('--features='))?.slice(11) ?? '').split(',').filter(Boolean);
const draws = Number(args.find((a) => a.startsWith('--draws='))?.slice(8) ?? 4);
const repairs = Number(args.find((a) => a.startsWith('--repairs='))?.slice(10) ?? 300);
const base: PimcConfig = { maxWorlds: worlds, ddMaxCards: 7, nodeCap: 600_000, ddsMaxCards: 13 };
// Candidate ("DDS" side) and baseline ("old" side). In --auction mode both use
// DDS and differ only in whether the imagined layouts must fit the auction.
const DDS: PimcConfig = auctionMode ? { ...base, useDds: true, auctionDraws: draws, auctionRepairs: repairs } : { ...base, useDds: true };
const OLD: PimcConfig = auctionMode ? { ...base, useDds: true, auctionDraws: 1, auctionRepairs: 0 } : { ...base, useDds: false };
if (features.length > 0) {
  const aware: PimcConfig = { ...base, useDds: true, auctionDraws: draws, auctionRepairs: repairs };
  Object.assign(OLD, aware);
  Object.assign(DDS, aware, {
    ...(features.includes('rebid') ? { rebidAttempts: Number(args.find((a) => a.startsWith('--rebids='))?.slice(9) ?? 40) } : {}),
    ...(features.includes('infer') ? { playInference: true } : {}),
    ...(features.includes('signal') ? { signals: true } : {}),
  });
}
// --worlds-ab=N: both sides play the shipped configuration; the candidate
// imagines N layouts a decision, the baseline `--worlds`.
const worldsAb = Number(args.find((a) => a.startsWith('--worlds-ab='))?.slice(12) ?? 0);
if (worldsAb > 0) {
  const { timeBudgetMs: _b, ...shipped } = DEFAULT_PIMC_CONFIG;
  Object.assign(OLD, shipped, { maxWorlds: worlds });
  Object.assign(DDS, shipped, { maxWorlds: worldsAb });
}
const time = { dds: 0, old: 0, ddsN: 0, oldN: 0 };

/** Play a deal; the DDS team holds the seats of side `ddsSide`. Returns N-S's raw score. */
function playTable(dealSeed: number, ddsSide: 0 | 1): number {
  const match = makeMatch(bridge);
  let state: HandState = dealHand(bridge, match, mulberry32(dealSeed));
  const rng = mulberry32(dealSeed * 31 + ddsSide);
  for (let guard = 0; state.phase.kind !== 'scoring' && guard < 300; guard++) {
    if (state.phase.kind === 'auction') {
      const seat = state.phase.toCall;
      state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng }) });
      continue;
    }
    if (state.phase.kind !== 'playing') break;
    const seat = state.phase.currentPlayer;
    // The dummy's cards are chosen by declarer, so the controller's team decides.
    const actor: SeatIndex = controllerOf(state, seat);
    const isDds = actor % 2 === ddsSide;
    const t = performance.now();
    const card = pimcChooseCard({ state, def: bridge, seat, rng }, isDds ? DDS : OLD);
    const dt = performance.now() - t;
    if (isDds) { time.dds += dt; time.ddsN++; } else { time.old += dt; time.oldN++; }
    state = applyMove(bridge, state, { kind: 'play', seat, card });
  }
  const s = bridge.scoring(state);
  return (s.handScores[0] ?? 0) - (s.handScores[1] ?? 0);
}

async function main(): Promise<void> {
  if (!(await loadDdsSolver())) throw new Error('DDS failed to load');
  const imps: number[] = [];
  for (let b = 0; b < boards; b++) {
    const d = seed0 + b;
    const diff = playTable(d, 0) - playTable(d, 1); // DDS team: N-S at table 1, E-W at table 2
    imps.push(Math.sign(diff) * impsFromDiff(diff));
  }
  const n = imps.length;
  const mean = imps.reduce((a, x) => a + x, 0) / n;
  const sd = Math.sqrt(imps.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, n - 1));
  const half = (1.96 * sd) / Math.sqrt(n);
  const [cand, basel] = worldsAb > 0 ? [`${worldsAb} layouts`, `${worlds} layouts`] : features.length > 0 ? [`auction-aware + ${features.join('+')}`, 'auction-aware'] : auctionMode ? [`auction-aware (${draws} draws, ${repairs} swaps)`, 'auction-blind'] : ['PIMC+DDS', 'PIMC (in-house endgame)'];
  console.log(`${cand} vs ${basel} — ${n} boards, ${worlds} worlds, seed ${seed0}`);
  console.log(`  IMPs a board for ${cand}: ${mean.toFixed(3)} ± ${half.toFixed(3)} (95 % CI); boards that swung: ${imps.filter((x) => x !== 0).length}`);
  console.log(`  ms a decision: candidate ${(time.dds / time.ddsN).toFixed(1)}, baseline ${(time.old / time.oldN).toFixed(1)}`);
}

void main();
