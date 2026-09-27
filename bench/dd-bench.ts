// Double-dummy solver benchmark (DD_SOLVER_PLAN.md).
//
// Times the working solver (`doubleDummy.ts`) against the frozen pre-optimization
// reference (`doubleDummyRef.ts`) at a range of hand sizes, over random
// positions, and prints mean/worst solve time and the speedup. Use it to track
// each optimization phase.
//
//   tsx bench/dd-bench.ts            # default sizes/trials
//   tsx bench/dd-bench.ts 40         # 40 trials per size

import { ddBestMoves, ddPositionFromCards, DDBudgetError, setDDTableBits } from '../src/modules/doubleDummy.js';
import { ddBestMoves as ddBestMovesRef } from '../tests/oracles/doubleDummyRef.js';
import { mulberry32 } from '../src/modules/prng.js';
import { STANDARD_SUITS, type Card, type SeatIndex, type StandardSuit } from '../src/core/types.js';

const card = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });

function randomDeal(seed: number, cardsPerHand: number): Card[][] {
  const rng = mulberry32(seed);
  const deck: Card[] = [];
  for (const s of STANDARD_SUITS) for (let r = 2; r <= 14; r++) deck.push(card(s, r));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const hands: Card[][] = [[], [], [], []];
  let di = 0;
  for (let s = 0; s < 4; s++) for (let k = 0; k < cardsPerHand; k++) hands[s]!.push(deck[di++]!);
  return hands;
}

const CAP = 8_000_000;

// Uncapped-ish solves at full hand sizes want the pre-3.0 table (2^20 entries,
// 16 MB); the product default (2^18) is sized for the 600 k PIMC node cap.
setDDTableBits(20);

function timeSolver(solve: (p: ReturnType<typeof ddPositionFromCards>) => unknown, perHand: number, trials: number): { mean: number; worst: number; over: number } {
  let total = 0;
  let worst = 0;
  let over = 0;
  for (let s = 0; s < trials; s++) {
    const hands = randomDeal(s * 9173 + 17, perHand);
    const trumpI = s % 5 === 0 ? -1 : s % 4;
    const pos = ddPositionFromCards(hands, trumpI < 0 ? null : STANDARD_SUITS[trumpI]!, [], (s % 4) as SeatIndex);
    const t0 = Date.now();
    try {
      solve(pos);
    } catch (e) {
      if (e instanceof DDBudgetError) over++;
      else throw e;
    }
    const dt = Date.now() - t0;
    total += dt;
    if (dt > worst) worst = dt;
  }
  return { mean: total / trials, worst, over };
}

function main(): void {
  const trials = parseInt(process.argv[2] ?? '30', 10);
  console.log(`Double-dummy solver benchmark — ${trials} random positions per size, node cap ${CAP.toLocaleString()}`);
  console.log('─'.repeat(78));
  console.log('cards/hand    reference (mean/worst)      optimized (mean/worst)     speedup');
  console.log('─'.repeat(78));
  for (const perHand of [4, 5, 6, 7, 8]) {
    const ref = timeSolver((p) => ddBestMovesRef(p, CAP), perHand, trials);
    const opt = timeSolver((p) => ddBestMoves(p, CAP), perHand, trials);
    const speedup = ref.mean > 0 && opt.mean > 0 ? (ref.mean / opt.mean).toFixed(2) : 'n/a';
    const fmt = (r: { mean: number; worst: number; over: number }): string =>
      `${r.mean.toFixed(1)}ms / ${r.worst}ms${r.over ? ` (${r.over} over)` : ''}`;
    console.log(`${String(perHand).padStart(6)}        ${fmt(ref).padEnd(28)} ${fmt(opt).padEnd(28)} ${speedup}×`);
  }
  console.log('─'.repeat(78));
}

main();
