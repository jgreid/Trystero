// Bridge bot evaluation harness.
//
// Simulates N independent Bridge boards with the production bots and grades
// their AUCTION and their PLAY, to surface easily-fixable judgement errors and
// to validate that fixes actually help.
//
// Why not double-dummy par? The repo's solver (modules/doubleDummy.ts) is used
// only on ≤7-card endgames (that is what keeps PIMC snappy); a full-deal solve
// is astronomically expensive here (>1M nodes with no answer). So bidding is
// graded against the yardstick a strong human actually uses at the table:
// combined high-card points + the best trump fit → the contract the partnership
// *should* reach (partscore / game / slam). Play is graded empirically — the
// board is replayed with the real PIMC bot and we measure how often contracts
// make, how often hopeless contracts are set, and the overtrick distribution.
//
//   BIDDING (default, fast — N=1000): for every deal, the side with the values
//   ("owning side") is scored on whether it reached the level its combined
//   strength calls for. Underbidding (game/slam values stranded in a partscore,
//   or a passed-out board that belonged to someone) and overbidding are both
//   reported, bucketed by combined HCP so nothing is hidden behind a threshold.
//
//   PLAY (--play, N≈300): the board is played out with PIMC; we report contract
//   make-rate, defense set-rate on contracts that "should" fail, and the mean
//   result relative to the contract (+/- tricks).
//
//   A/B (--ab): head-to-head — the candidate bidder (seats 0,2) vs the current
//   bidder (seats 1,3), identical PIMC play, raw-point differential over N
//   boards. The clean economic proof that a bidding change is a net gain.
//
// Usage:
//   tsx bench/bridge-eval.ts                    # N=1000 bidding diagnostics
//   tsx bench/bridge-eval.ts 2000               # explicit N
//   tsx bench/bridge-eval.ts 300 --play         # + replay each board (PIMC)
//   tsx bench/bridge-eval.ts 400 --ab           # candidate vs current, head-to-head
//   tsx bench/bridge-eval.ts 1000 --examples=10 # show the worst underbid deals
//   tsx bench/bridge-eval.ts 1000 --seed=42     # change the deal stream

// Bots decide synchronously here: install every game's bot kit up front.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, makeBridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import { BRIDGE_PERSONAS, type BridgePersona } from '../src/bots/bridgePersona.js';
import { pimcChooseCard, type PimcConfig } from '../src/bots/bridgePlay.js';
import { mulberry32 } from '../src/modules/prng.js';
import { STANDARD_SUITS, teamOf } from '../src/core/types.js';
import type {
  Call,
  Card,
  Contract,
  HandState,
  SeatIndex,
  StandardSuit,
  Strain,
} from '../src/core/types.js';

type Side = 0 | 1;
const seatsOf = (side: Side): readonly [SeatIndex, SeatIndex] => (side === 0 ? [0, 2] : [1, 3]);
const seatName = (s: SeatIndex): string => ['N', 'E', 'S', 'W'][s]!;

const strainGlyph = (s: Strain): string =>
  s === 'notrump' ? 'NT' : s === 'clubs' ? '♣' : s === 'diamonds' ? '♦' : s === 'hearts' ? '♥' : '♠';

/** Lowest level that is "game" in a strain (3NT / 4M / 5m). */
function gameLevel(s: Strain): number {
  if (s === 'notrump') return 3;
  if (s === 'hearts' || s === 'spades') return 4;
  return 5;
}

// ─── Hand evaluation (the human yardstick) ────────────────────────────────────

const lengthIn = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

interface SideEval {
  readonly hcp: number;
  readonly bestMajorFit: number; // combined length in the better major
  readonly bestMajorSuit: StandardSuit | null;
  readonly bestFit: number; // combined length in the longest combined suit
  readonly bestFitSuit: StandardSuit;
}

function evalSide(hands: readonly (readonly Card[])[], side: Side): SideEval {
  const [a, b] = seatsOf(side);
  const combined = [...hands[a]!, ...hands[b]!];
  const hcp = highCardPoints(combined);
  let bestMajorFit = 0;
  let bestMajorSuit: StandardSuit | null = null;
  let bestFit = 0;
  let bestFitSuit: StandardSuit = 'clubs';
  for (const suit of STANDARD_SUITS) {
    const len = lengthIn(hands[a]!, suit) + lengthIn(hands[b]!, suit);
    if (len > bestFit) {
      bestFit = len;
      bestFitSuit = suit;
    }
    if ((suit === 'hearts' || suit === 'spades') && len > bestMajorFit) {
      bestMajorFit = len;
      bestMajorSuit = suit;
    }
  }
  return { hcp, bestMajorFit, bestMajorSuit, bestFit, bestFitSuit };
}

type Expect = 'part' | 'game' | 'slam' | 'grand';

/**
 * The contract level a strong human would expect this side to reach, from HCP +
 * fit. Deliberately CONSERVATIVE — only flags a shortfall when the values are
 * unambiguous, so "miss" counts are a floor, not an exaggeration.
 *   • 37+ combined              → grand slam zone
 *   • 33+                       → small slam zone
 *   • 26+  (or 25+ w/ 8+ major) → game zone
 *   • else                      → partscore
 */
function expectedLevel(e: SideEval): Expect {
  if (e.hcp >= 37) return 'grand';
  if (e.hcp >= 33) return 'slam';
  if (e.hcp >= 26) return 'game';
  if (e.hcp >= 25 && e.bestMajorFit >= 8) return 'game';
  return 'part';
}

const expectRank: Record<Expect, number> = { part: 0, game: 1, slam: 2, grand: 3 };

/** What level-class did this side actually reach as declarer? */
function reachedClass(c: Contract): Expect {
  if (c.level >= 7) return 'grand';
  if (c.level >= 6) return 'slam';
  if (c.level >= gameLevel(c.strain)) return 'game';
  return 'part';
}

// ─── Board driver ─────────────────────────────────────────────────────────────

type Bidder = (ctx: { state: HandState; def: typeof bridge; seat: SeatIndex; rng: ReturnType<typeof mulberry32> }) => Call;

interface Board {
  readonly seed: number;
  readonly dealer: SeatIndex;
  readonly hands: readonly (readonly Card[])[];
  readonly afterAuction: HandState;
  readonly contract: Contract | null;
  readonly auction: readonly { seat: SeatIndex; call: Call }[];
}

const callStr = (call: Call): string =>
  call.kind === 'pass' ? 'Pass' : call.kind === 'double' ? 'X' : call.kind === 'redouble' ? 'XX'
    : `${call.level}${strainGlyph(call.strain)}`;

/** Deal a board and run the auction with the given per-seat bidders. */
function dealAndBid(seed: number, boardNumber: number, dealer: SeatIndex, bidders: readonly Bidder[]): Board {
  const base = makeMatch(bridge);
  // dealHand bumps handNumber by 1, so pass boardNumber-1 to land on boardNumber
  // (matches tests/bridgeVulnerability.test.ts) — otherwise the stamped board
  // vulnerability, and thus declarerVulnerable in afterAuction scoring, is off by one.
  const match = { ...base, handNumber: boardNumber - 1, dealer: ((dealer - 1 + 4) % 4) as SeatIndex };
  let state = dealHand(bridge, match, mulberry32(seed));
  const hands = state.hands.map((h) => [...h]);

  const auction: { seat: SeatIndex; call: Call }[] = [];
  let safety = 80;
  while (state.phase.kind === 'auction' && safety-- > 0) {
    const seat = state.phase.toCall;
    const call = bidders[seat]!({ state, def: bridge, seat, rng: mulberry32(seed + seat) });
    auction.push({ seat, call });
    state = applyMove(bridge, state, { kind: 'call', seat, call });
  }
  return { seed, dealer, hands, afterAuction: state, contract: state.contract ?? null, auction };
}

function auctionStr(board: Board): string {
  return board.auction.map((c) => `${seatName(c.seat)}:${callStr(c.call)}`).join(' ');
}

// Deterministic (no wall-clock budget) so runs reproduce. Lighter than the
// interactive default (maxWorlds 20 / ddMaxCards 7) so a few-hundred-board
// replay finishes in bench time; still comfortably out-plays the heuristic.
// Set PIMC_STRONG=1 to replay with the full interactive strength (slower) — used
// to separate "declarer play" from "aggressive-but-correct bidding" in make-rate.
const PLAY_CONFIG: PimcConfig = process.env.PIMC_STRONG
  ? { maxWorlds: 20, ddMaxCards: 7, nodeCap: 600_000 }
  : { maxWorlds: 8, ddMaxCards: 6, nodeCap: 400_000 };
const tricksWon = (wc: readonly Card[]): number => Math.floor(wc.length / 4);

/** Replay the board's card play with PIMC; return final scoring state. */
function playOut(board: Board): HandState | null {
  if (!board.contract) return null;
  let state = board.afterAuction;
  const pool = new Map<SeatIndex, ReturnType<typeof mulberry32>>();
  for (const s of [0, 1, 2, 3] as SeatIndex[]) pool.set(s, mulberry32(board.seed + 1000 + s));
  let safety = 600;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    if (state.phase.kind !== 'playing') break;
    const seat = state.phase.currentPlayer;
    const card = pimcChooseCard({ state, def: bridge, seat, rng: pool.get(seat)! }, PLAY_CONFIG);
    state = applyMove(bridge, state, { kind: 'play', seat, card });
  }
  return state.phase.kind === 'scoring' ? state : null;
}

// ─── Formatting ───────────────────────────────────────────────────────────────

function handStr(hand: readonly Card[]): string {
  const rankCh = (r: number): string =>
    r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : r === 10 ? 'T' : String(r);
  return (['spades', 'hearts', 'diamonds', 'clubs'] as StandardSuit[])
    .map((s) => `${strainGlyph(s)}${hand.filter((c) => c.suit === s).map((c) => c.rank).sort((a, b) => b - a).map(rankCh).join('') || '-'}`)
    .join(' ');
}

const contractStr = (c: Contract | null): string =>
  c ? `${c.level}${strainGlyph(c.strain)} by ${seatName(c.declarer)}` : 'passed out';

function pct(n: number, d: number): string {
  return d === 0 ? '   n/a' : `${((100 * n) / d).toFixed(1).padStart(5)}%`;
}

// ─── Bidding diagnostics ──────────────────────────────────────────────────────

interface Bad {
  readonly seed: number;
  readonly kind: string;
  readonly detail: string;
  readonly severity: number;
}

function runBidding(N: number, baseSeed: number, numExamples: number, verboseMiss: number, persona: BridgePersona): void {
  console.log(`Trystero Bridge bidding diagnostics — N=${N} boards, seed=${baseSeed}, persona=${persona.name}`);
  console.log(`Yardstick: combined HCP + best fit → expected contract (the human table standard).`);
  console.log('─'.repeat(74));

  const dealerRng = mulberry32(baseSeed ^ 0xa11ce);
  const bidder = makeBridgeBidder(persona) as Bidder;
  const bidders: Bidder[] = [bidder, bidder, bidder, bidder];
  let missDumped = 0;

  let boards = 0;
  let passedOut = 0;
  let passedOutWithGame = 0;
  const owner = { game: 0, gameReached: 0, slam: 0, slamReached: 0, part: 0 };
  let outbidByOpp = 0; // owning side had game values but the OPPONENTS declared
  let overbid = 0; // reached ≥ game but combined HCP < 23 (thin)
  let contracts = 0;
  // Reached-level histogram for boards whose owning side has game values.
  const missByBucket = new Map<string, { total: number; reachedGame: number }>();
  const bad: Bad[] = [];

  for (let i = 0; i < N; i++) {
    const seed = baseSeed + i * 1009;
    const dealer = dealerRng.nextInt(4) as SeatIndex;
    const board = dealAndBid(seed, (i % 16) + 1, dealer, bidders);
    boards++;
    const c = board.contract;

    const evals = { 0: evalSide(board.hands, 0), 1: evalSide(board.hands, 1) };
    const exps = { 0: expectedLevel(evals[0]), 1: expectedLevel(evals[1]) };

    // The "owning side" = the side with the higher expectation (ties → more HCP).
    const owningSide: Side =
      expectRank[exps[0]] !== expectRank[exps[1]]
        ? (expectRank[exps[0]] > expectRank[exps[1]] ? 0 : 1)
        : (evals[0].hcp >= evals[1].hcp ? 0 : 1);
    const exp = exps[owningSide];
    const ev = evals[owningSide];

    const declSide: Side | null = c ? (teamOf(bridge.partnerships!, c.declarer) as Side) : null;
    const reached: Expect = c && declSide === owningSide ? reachedClass(c) : 'part';

    if (c === null) {
      passedOut++;
      if (exp !== 'part') passedOutWithGame++;
    } else {
      contracts++;
      const declEval = evals[declSide!];
      if (reachedClass(c) !== 'part' && declEval.hcp < 23) {
        overbid++;
        bad.push({ seed, kind: 'THIN GAME', detail: `${contractStr(c)} on ${declEval.hcp} HCP`, severity: (23 - declEval.hcp) * 30 });
      }
    }

    if (exp === 'game' || exp === 'slam' || exp === 'grand') {
      owner.game++;
      const gotGame = reached !== 'part';
      if (gotGame) owner.gameReached++;
      const bucket = `${Math.floor(ev.hcp / 2) * 2}-${Math.floor(ev.hcp / 2) * 2 + 1}`;
      const mb = missByBucket.get(bucket) ?? { total: 0, reachedGame: 0 };
      mb.total++;
      if (gotGame) mb.reachedGame++;
      missByBucket.set(bucket, mb);
      if (!gotGame) {
        if (c !== null && declSide !== owningSide) outbidByOpp++; // lost to competition, not underbid
        const [a, b] = seatsOf(owningSide);
        bad.push({
          seed,
          kind: exp === 'game' ? 'GAME MISS' : 'SLAM MISS',
          detail: `${seatName(a)}/${seatName(b)} ${ev.hcp} HCP${ev.bestMajorFit >= 8 ? ` +${ev.bestMajorFit}-card ${strainGlyph(ev.bestMajorSuit!)}` : ''} → ${contractStr(c)}`,
          severity: ev.hcp * (exp === 'slam' ? 3 : 1),
        });
        if (verboseMiss > 0 && missDumped < verboseMiss && ev.hcp >= 26 && ev.hcp <= 27) {
          missDumped++;
          console.log(`\nMISS seed=${seed}  ${seatName(a)}/${seatName(b)} ${ev.hcp} HCP → ${contractStr(c)}`);
          console.log(`  ${seatName(a)}: ${handStr(board.hands[a]!)}`);
          console.log(`  ${seatName(b)}: ${handStr(board.hands[b]!)}`);
          console.log(`  auction: ${auctionStr(board)}`);
        }
      }
    }
    if (exp === 'slam' || exp === 'grand') {
      owner.slam++;
      if (c && declSide === owningSide && c.level >= 6) owner.slamReached++;
    }
    if (exp === 'part') owner.part++;
  }

  console.log(`Boards:                  ${boards}`);
  console.log(`Passed out:              ${passedOut}  (${pct(passedOut, boards)})`);
  console.log(`  …that had game values: ${passedOutWithGame}`);
  console.log(`\nOWNING SIDE reaching its level (conservative HCP+fit yardstick):`);
  console.log(`  Game zone boards:      ${owner.game}  →  reached game+ ${owner.gameReached}  (${pct(owner.gameReached, owner.game)})   [MISS ${pct(owner.game - owner.gameReached, owner.game)}]`);
  console.log(`    …of the misses, outbid by opponents (not underbid): ${outbidByOpp}`);
  console.log(`  Slam zone boards:      ${owner.slam}  →  reached slam ${owner.slamReached}  (${pct(owner.slamReached, owner.slam)})`);
  console.log(`  Thin games (<23 HCP):  ${overbid}  (${pct(overbid, contracts)} of contracts)`);

  console.log(`\nGame-zone reach rate by owning-side combined HCP:`);
  for (const bucket of [...missByBucket.keys()].sort((a, b) => parseInt(a) - parseInt(b))) {
    const mb = missByBucket.get(bucket)!;
    console.log(`  ${bucket.padStart(5)} HCP:  ${String(mb.reachedGame).padStart(4)}/${String(mb.total).padStart(4)}  reached game  (${pct(mb.reachedGame, mb.total)})`);
  }

  if (numExamples > 0 && bad.length > 0) {
    console.log(`\nWORST BOARDS (top ${numExamples}):`);
    bad.sort((a, b) => b.severity - a.severity);
    for (const b of bad.slice(0, numExamples)) console.log(`  [${b.kind}] seed=${b.seed}: ${b.detail}`);
  }
}

// ─── Play diagnostics ─────────────────────────────────────────────────────────

function runPlay(N: number, baseSeed: number): void {
  console.log(`Trystero Bridge PLAY diagnostics — N=${N} boards, seed=${baseSeed} (PIMC card play)`);
  console.log('─'.repeat(74));
  const dealerRng = mulberry32(baseSeed ^ 0xa11ce);
  const bidders: Bidder[] = [bridgeBidder, bridgeBidder, bridgeBidder, bridgeBidder];

  let played = 0;
  let made = 0;
  let resultSum = 0; // Σ (declarerTricks − contractTricks)
  const gameContracts = { total: 0, made: 0 };
  const gameNT = { total: 0, made: 0 };
  const gameSuit = { total: 0, made: 0 };
  // Game make-rate split by the declaring side's combined HCP (sound vs thin),
  // and the down-margin distribution — to separate correct aggression (thin
  // games that are +EV but coin-flips) from misplay / real overbids.
  const gameByHcp = new Map<string, { total: number; made: number }>();
  let downOne = 0;
  let downMore = 0;
  const t0 = Date.now();

  for (let i = 0; i < N; i++) {
    const seed = baseSeed + i * 1009;
    const dealer = dealerRng.nextInt(4) as SeatIndex;
    const board = dealAndBid(seed, (i % 16) + 1, dealer, bidders);
    if (!board.contract) continue;
    const final = playOut(board);
    if (!final || final.phase.kind !== 'scoring') continue;
    played++;
    const c = board.contract;
    const dt = tricksWon(final.wonCards[c.declarer]) + tricksWon(final.wonCards[c.dummy]);
    const need = 6 + c.level;
    resultSum += dt - need;
    if (dt >= need) made++;
    if (c.level >= gameLevel(c.strain)) {
      gameContracts.total++;
      const declSide = teamOf(bridge.partnerships!, c.declarer) as Side;
      const hcp = evalSide(board.hands, declSide).hcp;
      const bucket = hcp < 25 ? '≤24' : hcp <= 27 ? '25–27' : hcp <= 30 ? '28–30' : '31+';
      const gb = gameByHcp.get(bucket) ?? { total: 0, made: 0 };
      gb.total++;
      const strainBucket = c.strain === 'notrump' ? gameNT : gameSuit;
      strainBucket.total++;
      if (dt >= need) { gameContracts.made++; gb.made++; strainBucket.made++; }
      else if (need - dt === 1) downOne++;
      else downMore++;
      gameByHcp.set(bucket, gb);
    }
    if ((i + 1) % 100 === 0) process.stderr.write(`  …${i + 1}/${N} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  }

  console.log(`PIMC config:             ${process.env.PIMC_STRONG ? 'STRONG (worlds 20, dd≤7)' : 'light (worlds 8, dd≤6)'}`);
  console.log(`Contracts played:        ${played}`);
  console.log(`Made:                    ${made}  (${pct(made, played)})`);
  console.log(`Game contracts made:     ${gameContracts.made}/${gameContracts.total}  (${pct(gameContracts.made, gameContracts.total)})`);
  console.log(`   notrump games:        ${gameNT.made}/${gameNT.total}  (${pct(gameNT.made, gameNT.total)})`);
  console.log(`   suit games:           ${gameSuit.made}/${gameSuit.total}  (${pct(gameSuit.made, gameSuit.total)})`);
  for (const bucket of ['≤24', '25–27', '28–30', '31+']) {
    const gb = gameByHcp.get(bucket);
    if (gb) console.log(`   declarer ${bucket.padEnd(5)} HCP:  ${String(gb.made).padStart(3)}/${String(gb.total).padStart(3)}  (${pct(gb.made, gb.total)})`);
  }
  const gamesDown = gameContracts.total - gameContracts.made;
  console.log(`Games down by 1 / by 2+: ${downOne} / ${downMore}  (of ${gamesDown} games down; down-1 are the coin-flips)`);
  console.log(`Mean result vs contract: ${(resultSum / Math.max(1, played)).toFixed(2)} tricks  (>0 overtricks on average, <0 going down)`);
  console.log(`\n(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

// ─── A/B head-to-head ─────────────────────────────────────────────────────────
//
// Candidate bidder on seats 0,2 vs current bidder on seats 1,3. Identical PIMC
// play both sides. Reports the raw-point differential — the economic proof.

async function runAB(N: number, baseSeed: number): Promise<void> {
  // Baseline bidder to compare against, imported from a path (a git worktree of
  // the old code) via OLD_BIDDER=/abs/path/to/bridgeBidder.ts. Falls back to the
  // current bidder (a control A/B that should net ~0) when unset.
  const oldPath = process.env.OLD_BIDDER;
  let baseline: Bidder = bridgeBidder;
  if (oldPath) {
    const mod = await import(oldPath);
    baseline = (mod as { bridgeBidder: Bidder }).bridgeBidder;
  }
  const candidate: Bidder = bridgeBidder;
  console.log(`Trystero Bridge A/B — candidate (N/S) vs baseline (E/W), N=${N}, seed=${baseSeed}`);
  console.log(oldPath ? `baseline = ${oldPath}` : 'no OLD_BIDDER set — both sides current (control, expect ~0).');
  console.log('─'.repeat(74));
  const dealerRng = mulberry32(baseSeed ^ 0xa11ce);
  const bidders: Bidder[] = [candidate, baseline, candidate, baseline];

  let nsPoints = 0;
  let ewPoints = 0;
  let nsGames = 0;
  let ewGames = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const seed = baseSeed + i * 1009;
    const dealer = dealerRng.nextInt(4) as SeatIndex;
    const board = dealAndBid(seed, (i % 16) + 1, dealer, bidders);
    if (!board.contract) continue;
    const final = playOut(board);
    if (!final || final.phase.kind !== 'scoring') continue;
    const hs = final.phase.result.handScores;
    nsPoints += hs[0];
    ewPoints += hs[1];
    const c = board.contract;
    const declSide = teamOf(bridge.partnerships!, c.declarer);
    const isGame = c.level >= gameLevel(c.strain);
    if (isGame && declSide === 0) nsGames++;
    if (isGame && declSide === 1) ewGames++;
    if ((i + 1) % 100 === 0) process.stderr.write(`  …${i + 1}/${N} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  }
  console.log(`N/S (candidate) points:  ${nsPoints}   games declared: ${nsGames}`);
  console.log(`E/W (current)   points:  ${ewPoints}   games declared: ${ewGames}`);
  console.log(`Differential (N/S − E/W): ${nsPoints - ewPoints}`);
  console.log(`\n(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

// ─── Runner ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const nArg = argv.find((a) => !a.startsWith('--'));
  const N = nArg ? parseInt(nArg, 10) : 1000;
  const seedArg = argv.find((a) => a.startsWith('--seed='));
  const baseSeed = seedArg ? parseInt(seedArg.split('=')[1]!, 10) : 12345;
  const exArg = argv.find((a) => a.startsWith('--examples='));
  const numExamples = exArg ? parseInt(exArg.split('=')[1]!, 10) : 6;
  const vmArg = argv.find((a) => a.startsWith('--verbose-miss='));
  const verboseMiss = vmArg ? parseInt(vmArg.split('=')[1]!, 10) : 0;
  const pArg = argv.find((a) => a.startsWith('--persona='));
  const persona = BRIDGE_PERSONAS[pArg ? pArg.split('=')[1]! : 'standard'] ?? BRIDGE_PERSONAS.standard!;

  if (!Number.isFinite(N) || N <= 0) {
    console.error(`bad N: ${nArg}`);
    process.exit(2);
  }

  if (argv.includes('--play')) runPlay(N, baseSeed);
  else if (argv.includes('--ab')) await runAB(N, baseSeed);
  else runBidding(N, baseSeed, numExamples, verboseMiss, persona);
}

void main();
