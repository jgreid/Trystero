// An open-hands solver for The Muted Horn: is there ANY line of play from this
// position that clears the lot, with every hand face up and every courier
// playing for it?
//
// The engine's own reducer is too slow to prove a deal impossible, so the play
// is searched here on bit masks, with the orders judged by a second copy of
// the rules in modules/mutedHorn.ts (`judgeOrders`). Two copies of a rule can
// drift: tests/mutedHornSolver.test.ts replays the solver's winning lines
// through the engine and checks its verdicts against a plain search on the
// engine's reducer, lot by lot.
//
// Two users. The search bots (mutedHornBot.ts) ask it, of each deal they
// imagine, whether a card still leaves the table a way to clear the lot. The
// ceiling bench (bench/muted-horn-ceiling.ts) asks it of whole deals: the
// claim round is small and runs on the engine (`solveDeal`).

import { applyMove } from '../core/engine.js';
import type { Card, GameDef, HandState, Move, SeatIndex, Task } from '../core/types.js';

export class OutOfBudget extends Error {}

const SUITS = ['clubs', 'diamonds', 'hearts', 'spades', 'horn'] as const;
const HORN = 4;
const suitIx = (c: Card): number => {
  const i = SUITS.indexOf(c.suit as (typeof SUITS)[number]);
  if (i < 0) throw new Error(`solver: suit ${String(c.suit)}`);
  return i;
};
const bit = (c: Card): number => 1 << (c.rank - 1);

interface T {
  readonly kind: string;
  readonly suit: number;
  readonly rank: number;
  /** A bundle's second card. */
  readonly suit2: number;
  readonly rank2: number;
  readonly owner: number;
  readonly value: number;
  /** 0 none, 1 first, 2 last, 10 + n numbered. */
  readonly mark: number;
  readonly standing: boolean;
}

export interface Solved {
  readonly clears: boolean;
  /** A clearing line from the position, as cards in the order played (when one exists). */
  readonly line: readonly { readonly seat: number; readonly suit: string; readonly rank: number }[];
  readonly nodes: number;
}

/**
 * Solve a position in the playing phase (or already scored). Throws
 * `OutOfBudget` past `budget` nodes. `memo` may be shared between positions of
 * the same deal and claims only.
 */
export function solvePlay(state: HandState, budget: number, memo: Map<string, boolean> = new Map(), shuffle = 0): Solved {
  // A cheap generator for the order cards are tried in (`shuffle` > 0): a line
  // that clears is often found at once in one order and after millions of nodes in another.
  let lcg = shuffle >>> 0;
  const rnd = (k: number): number => {
    lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
    return (lcg >>> 8) % k;
  };
  const cand = new Int32Array(40 * 16 * 6);
  if (state.phase.kind === 'scoring') return { clears: state.coop?.result === 'won', line: [], nodes: 0 };
  if (state.phase.kind !== 'playing' || !state.coop) throw new Error(`solver: phase ${state.phase.kind}`);
  const chairs = state.hands.length;
  // The couriers in play, in turn order: a chair may stand empty (a table of three).
  const inPlay = new Set<number>();
  state.hands.forEach((h, s) => h.length > 0 && inPlay.add(s));
  for (const t of state.completedTricks) for (const p of t.plays) inPlay.add(p.seat);
  for (const p of state.phase.trick.plays) inPlay.add(p.seat);
  const n = inPlay.size;
  const next = new Int32Array(chairs);
  for (let s = 0; s < chairs; s++) {
    let x = (s + 1) % chairs;
    while (!inPlay.has(x) && x !== s) x = (x + 1) % chairs;
    next[s] = x;
  }
  const hand = new Int32Array(chairs * 5);
  state.hands.forEach((h, s) => {
    for (const c of h) hand[s * 5 + suitIx(c)]! |= bit(c);
  });
  const tasks: T[] = state.coop.tasks.map((t: Task) => ({
    kind: t.kind,
    // A turned-up letter names its suit and no card: rank 0.
    suit: t.kind === 'turnedUp' ? SUITS.indexOf(t.suit as (typeof SUITS)[number]) : t.card ? suitIx(t.card) : -1,
    rank: t.kind === 'turnedUp' ? 0 : t.card ? t.card.rank : 0,
    suit2: t.also ? suitIx(t.also) : -1,
    rank2: t.also ? t.also.rank : 0,
    owner: t.owner ?? -1,
    value: t.value ?? -1,
    mark: t.mark === undefined ? 0 : t.mark === 'first' ? 1 : t.mark === 'last' ? 2 : 10 + t.mark,
    standing: t.kind === 'quietHorns' || t.kind === 'noRepeat',
  }));
  if (state.coop.tasks.some((t) => t.status === 'failed')) return { clears: false, line: [], nodes: 0 };
  let done0 = 0;
  state.coop.tasks.forEach((t, i) => {
    if (t.status === 'done') done0 |= 1 << i;
  });
  const hasCount = tasks.some((t) => t.kind === 'count' || t.kind === 'splitShift' || t.kind === 'rollCall');
  const shifts = tasks.map((t, i) => (t.kind === 'splitShift' ? i : -1)).filter((i) => i >= 0);
  const hasRepeat = tasks.some((t) => t.kind === 'noRepeat');
  const hasCoin = tasks.some((t) => t.kind === 'smallChange');
  let coinMask = 0;
  tasks.forEach((t, i) => {
    if (t.kind === 'smallChange') coinMask |= 1 << i;
  });
  const letters = tasks.map((t, i) => (t.kind === 'letter' ? i : -1)).filter((i) => i >= 0);
  let deliveryMask = 0;
  tasks.forEach((t, i) => {
    if (t.kind === 'letter' || t.kind === 'bundle' || t.kind === 'turnedUp') deliveryMask |= 1 << i;
  });
  const won = new Int32Array(chairs);
  for (const t of state.completedTricks) won[t.winner]!++;
  let nodes = 0;

  // The trick in hand.
  // One row a trick: a search that comes back from a later trick must find this one as it left it.
  const ROWS = 16;
  const tSeat = new Int32Array(n * ROWS);
  const tSuit = new Int32Array(n * ROWS);
  const tRank = new Int32Array(n * ROWS);
  const line: { seat: number; suit: string; rank: number }[] = [];

  const cardsLeft = (): number => {
    let most = 0;
    for (let s = 0; s < chairs; s++) {
      let k = 0;
      for (let u = 0; u < 5; u++) k += popcount(hand[s * 5 + u]!);
      if (k > most) most = k;
    }
    return most;
  };

  /** Judge a finished trick. Returns the new done mask, -1 lost, -2 won. */
  const judge = (done: number, trickNo: number, lastWinner: number, winnerPos: number, left: number): number => {
    const o = trickNo * n;
    const winner = tSeat[o + winnerPos]!;
    const wSuit = tSuit[o + winnerPos]!;
    const wRank = tRank[o + winnerPos]!;
    let now = done;
    let delivered = 0;
    // Does the trick hold a letter (for Horn I to carry)?
    let carried = false;
    for (let i = 0; i < tasks.length; i++) {
      if (done & (1 << i)) continue;
      const t = tasks[i]!;
      switch (t.kind) {
        case 'bundle': {
          let held = 0;
          for (let p = 0; p < n; p++) {
            if (tSuit[o + p] === t.suit && tRank[o + p] === t.rank) held++;
            if (tSuit[o + p] === t.suit2 && tRank[o + p] === t.rank2) held++;
          }
          if (held === 0) break;
          if (held === 1 || winner !== t.owner) return -1;
          carried = true;
          now |= 1 << i;
          break;
        }
        case 'turnedUp': {
          if (tSuit[o] === t.suit) {
            if (winner !== t.owner) return -1;
            carried = true;
            now |= 1 << i;
            break;
          }
          let any = 0;
          for (let s = 0; s < chairs; s++) any |= hand[s * 5 + t.suit]!;
          if (any === 0) return -1;
          break;
        }
        case 'deadDrop': {
          let inTrick = false;
          for (let p = 0; p < n; p++) if (tSuit[o + p] === t.suit && tRank[o + p] === t.rank) inTrick = true;
          if (!inTrick) break;
          if (tSuit[o] === t.suit) return -1;
          now |= 1 << i;
          break;
        }
        case 'splitShift': {
          const j = shifts[0] === i ? shifts[1] : shifts[0];
          if (j === undefined) break;
          const a = won[t.owner]!;
          const b = won[tasks[j]!.owner]!;
          if (a - b > left || b - a > left) return -1;
          if (left === 0) {
            if (a !== b || a === 0) return -1;
            now |= 1 << i;
          }
          break;
        }
        case 'rollCall': {
          let idle = 0;
          for (const s of inPlay) if (won[s] === 0) idle++;
          if (idle === 0) now |= 1 << i;
          else if (idle > left) return -1;
          break;
        }
        case 'hornOne':
        case 'whistle':
          // Judged below, once the letters of this trick are settled.
          break;
        case 'letter':
        case 'handDelivery': {
          let inTrick = false;
          for (let p = 0; p < n; p++) if (tSuit[o + p] === t.suit && tRank[o + p] === t.rank) inTrick = true;
          if (!inTrick) break;
          if (t.kind === 'letter') {
            if (winner !== t.owner) return -1;
            delivered |= 1 << i;
            carried = true;
          } else if (wSuit !== t.suit || wRank !== t.rank) return -1;
          now |= 1 << i;
          break;
        }
        case 'lieLow':
          if (winner === t.owner) return -1;
          if (left === 0) now |= 1 << i;
          break;
        case 'count': {
          const mine = won[t.owner]!;
          if (mine > t.value || mine + left < t.value) return -1;
          if (left === 0) now |= 1 << i;
          break;
        }
        case 'smallChange':
          if (wSuit !== HORN && wRank <= 2) now |= 1 << i;
          else if (left === 0) return -1;
          break;
        case 'firstTrick':
          if (trickNo === 0) {
            if (winner !== t.owner) return -1;
            now |= 1 << i;
          }
          break;
        case 'tail':
          if (left === 0) {
            if (winner !== t.owner) return -1;
            now |= 1 << i;
          }
          break;
        case 'quietHorns':
          if (wSuit === HORN) return -1;
          break;
        case 'noRepeat':
          if (trickNo > 0 && winner === lastWinner) return -1;
          break;
        default:
          throw new Error(`solver: order ${t.kind}`);
      }
    }
    if (delivered !== 0) {
      for (const i of letters) {
        const t = tasks[i]!;
        const open = (now & (1 << i)) === 0;
        const here = (delivered & (1 << i)) !== 0;
        if (t.mark === 1 && open) return -1;
        if (t.mark === 2 && here && letters.some((j) => (now & (1 << j)) === 0)) return -1;
        if (t.mark >= 10 && here && letters.some((j) => tasks[j]!.mark >= 10 && tasks[j]!.mark < t.mark && (now & (1 << j)) === 0)) return -1;
      }
    }
    for (let i = 0; i < tasks.length; i++) {
      if (done & (1 << i)) continue;
      const t = tasks[i]!;
      const posted = (now & deliveryMask) === deliveryMask;
      if (t.kind === 'whistle') {
        if (posted) now |= 1 << i;
        else if (trickNo + 1 >= t.value) return -1;
      } else if (t.kind === 'hornOne') {
        let inTrick = false;
        for (let p = 0; p < n; p++) if (tSuit[o + p] === HORN && tRank[o + p] === 1) inTrick = true;
        if (inTrick) {
          if (wSuit !== HORN || wRank !== 1 || !carried) return -1;
          now |= 1 << i;
        } else if (posted) return -1;
      }
    }
    let rest = true;
    for (let i = 0; i < tasks.length; i++) if (!tasks[i]!.standing && (now & (1 << i)) === 0) rest = false;
    if (rest) return -2;
    return left === 0 ? -1 : now;
  };

  const boundary = (leader: number, done: number, trickNo: number, lastWinner: number): boolean => {
    // The key reads each suit as who holds its cards from the top down: only
    // the order of the cards still in play matters, not their printed ranks,
    // apart from a card an open order names and the Ace-or-2 line.
    let k = `${leader}.${done}`;
    for (let u = 0; u < 5; u++) {
      k += '/';
      for (let r = 8; r >= 0; r--) {
        if (r === 1 && hasCoin && u !== HORN && (done & coinMask) !== coinMask) k += '|';
        const b = 1 << r;
        for (let s = 0; s < chairs; s++) {
          if ((hand[s * 5 + u]! & b) === 0) continue;
          k += s;
          for (let i = 0; i < tasks.length; i++) {
            const t = tasks[i]!;
            if ((done & (1 << i)) === 0 && ((t.suit === u && t.rank === r + 1) || (t.suit2 === u && t.rank2 === r + 1))) k += `t${i}`;
          }
        }
      }
    }
    if (hasCount) k += `c${won.join('')}`;
    if (hasRepeat) k += `r${lastWinner}`;
    const known = memo.get(k);
    if (known !== undefined && !known) return false;
    // A courier lying low who holds the best Horn left must win with it before the cards are out.
    let horns = 0;
    for (let s = 0; s < chairs; s++) horns |= hand[s * 5 + HORN]!;
    if (horns !== 0) {
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i]!;
        if (t.kind === 'lieLow' && (done & (1 << i)) === 0 && t.owner >= 0 && hand[t.owner * 5 + HORN]! > (horns ^ hand[t.owner * 5 + HORN]!)) {
          memo.set(k, false);
          return false;
        }
      }
    }
    // A known win is searched again so the line can be read off; it is found at once down the same path.
    const found = play(0, leader, done, trickNo, lastWinner, 0);
    memo.set(k, found);
    return found;
  };

  /** Seat `seat` plays at position `pos` of the trick; `winnerPos` is the best card so far. */
  const play = (pos: number, seat: number, done: number, trickNo: number, lastWinner: number, winnerPos: number): boolean => {
    const o = trickNo * n;
    if (pos === n) {
      const winner = tSeat[o + winnerPos]!;
      won[winner]!++;
      const left = cardsLeft();
      const verdict = judge(done, trickNo, lastWinner, winnerPos, left);
      const ok = verdict === -2 ? true : verdict === -1 ? false : boundary(winner, verdict, trickNo + 1, winner);
      won[winner]!--;
      return ok;
    }
    if (++nodes > budget) throw new OutOfBudget();
    const base = seat * 5;
    const led = pos === 0 ? -1 : tSuit[o]!;
    const follow = led >= 0 && hand[base + led] !== 0;
    // The cards worth trying, as suit * 16 + rank index, in this node's own stretch of `cand`.
    const c0 = (trickNo * n + pos) * 40;
    let cn = 0;
    for (let u = 0; u < 5; u++) {
      if (follow && u !== led) continue;
      const mine = hand[base + u]!;
      if (mine === 0) continue;
      // Cards of this suit anywhere else: other hands and the trick so far.
      let others = 0;
      for (let s = 0; s < chairs; s++) if (s !== seat) others |= hand[s * 5 + u]!;
      for (let p = 0; p < pos; p++) if (tSuit[o + p] === u) others |= 1 << (tRank[o + p]! - 1);
      let named = 0;
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i]!;
        if (done & (1 << i)) continue;
        if (t.suit === u && t.rank > 0) named |= 1 << (t.rank - 1);
        if (t.suit2 === u) named |= 1 << (t.rank2 - 1);
      }
      let prev = -1;
      for (let r = 8; r >= 0; r--) {
        const b = 1 << r;
        if ((mine & b) === 0) continue;
        // Touching cards of one hand play the same: skip `r` when it touches the card just tried.
        let same = prev >= 0 && (named & b) === 0 && (named & (1 << prev)) === 0;
        if (same && hasCoin && u !== HORN && prev <= 1 !== r <= 1) same = false;
        if (same) for (let x = r + 1; x < prev; x++) if (others & (1 << x)) same = false;
        prev = r;
        if (!same) cand[c0 + cn++] = u * 16 + r;
      }
    }
    if (shuffle !== 0) {
      for (let i = cn - 1; i > 0; i--) {
        const j = rnd(i + 1);
        const x = cand[c0 + i]!;
        cand[c0 + i] = cand[c0 + j]!;
        cand[c0 + j] = x;
      }
    }
    for (let ci = 0; ci < cn; ci++) {
      const u = cand[c0 + ci]! >> 4;
      const r = cand[c0 + ci]! & 15;
      const mine = hand[base + u]!;
      hand[base + u] = mine & ~(1 << r);
      tSeat[o + pos] = seat;
      tSuit[o + pos] = u;
      tRank[o + pos] = r + 1;
      let w = winnerPos;
      if (pos === 0) w = 0;
      else {
        const bs = tSuit[o + winnerPos]!;
        const br = tRank[o + winnerPos]!;
        if (u === HORN ? bs !== HORN || r + 1 > br : bs !== HORN && u === tSuit[o] && r + 1 > br) w = pos;
      }
      const at = line.length;
      line.push({ seat, suit: SUITS[u]!, rank: r + 1 });
      const ok = play(pos + 1, next[seat]!, done, trickNo, lastWinner, w);
      hand[base + u] = mine;
      if (ok) return true;
      line.length = at;
    }
    return false;
  };

  const tricks = state.completedTricks;
  const trickNo = tricks.length;
  const lastWinner = trickNo > 0 ? tricks[trickNo - 1]!.winner : -1;
  const plays = state.phase.trick.plays;
  let clears: boolean;
  if (plays.length === 0) clears = boundary(state.phase.currentPlayer, done0, trickNo, lastWinner);
  else {
    let w = 0;
    const o = trickNo * n;
    plays.forEach((p, i) => {
      tSeat[o + i] = p.seat;
      tSuit[o + i] = suitIx(p.card);
      tRank[o + i] = p.card.rank;
      if (i > 0) {
        const bs = tSuit[o + w]!;
        const br = tRank[o + w]!;
        const u = tSuit[o + i]!;
        if (u === HORN ? bs !== HORN || p.card.rank > br : bs !== HORN && u === tSuit[o] && p.card.rank > br) w = i;
      }
    });
    clears = play(plays.length, state.phase.currentPlayer, done0, trickNo, lastWinner, w);
  }
  return { clears, line: clears ? [...line] : [], nodes };
}

function popcount(x: number): number {
  let k = 0;
  for (let v = x; v !== 0; v &= v - 1) k++;
  return k;
}

export interface DealSolved {
  readonly clears: boolean;
  /** The claims and then the cards of a clearing line. */
  readonly moves: readonly Move[];
  readonly nodes: number;
}

/**
 * Solve a hand from anywhere: the claim round is walked on the engine (every
 * legal claim, the count's numbers included; no postcards, which change
 * nothing with the hands open), the play on the masks.
 */
export function solveDeal(def: GameDef, start: HandState, budget: number, tries = 24, tryBudget = 150_000): DealSolved {
  const memos = new Map<string, Map<string, boolean>>();
  let nodes = 0;
  let cap = budget;
  let shuffle = 0;
  const walk = (s: HandState, moves: Move[]): Move[] | null => {
    if (s.phase.kind === 'briefing') {
      const seat = s.phase.toAct;
      if (s.phase.step === 'signal') return walk(applyMove(def, s, { kind: 'signal', seat, card: null }), moves);
      const claims = [...(def.coop?.claims(s, seat) ?? [])];
      if (shuffle !== 0) {
        // The same cheap shuffle as the play's, keyed by the try.
        let x = (shuffle * 2654435761 + moves.length * 97) >>> 0;
        for (let i = claims.length - 1; i > 0; i--) {
          x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
          const j = (x >>> 8) % (i + 1);
          [claims[i], claims[j]] = [claims[j]!, claims[i]!];
        }
      }
      for (const claim of claims) {
        const move: Move = { kind: 'claim', seat, ...claim };
        const found = walk(applyMove(def, s, move), [...moves, move]);
        if (found) return found;
      }
      return null;
    }
    if (s.phase.kind === 'scoring') return s.coop?.result === 'won' ? moves : null;
    // One memo for each way the orders were taken: the play after it depends on nothing else.
    const owners = (s.coop?.tasks ?? []).map((t) => `${t.owner ?? '-'}:${t.value ?? ''}`).join(',');
    let memo = memos.get(owners);
    if (!memo) memos.set(owners, (memo = new Map()));
    if (nodes >= cap) throw new OutOfBudget();
    let solved: Solved;
    try {
      solved = solvePlay(s, cap - nodes, memo, shuffle);
    } catch (e) {
      if (e instanceof OutOfBudget) nodes = cap;
      throw e;
    }
    nodes += solved.nodes;
    if (!solved.clears) return null;
    return [...moves, ...solved.line.map((p): Move => ({ kind: 'play', seat: p.seat as SeatIndex, card: findCard(s, p) }))];
  };
  // Short tries in shuffled orders first: they find most lines that exist. What
  // they prove lost stays proved (the memos are kept), so the long plain search
  // that follows, the one that can prove a deal impossible, starts ahead.
  let spent = 0;
  for (let t = 1; t <= tries; t++) {
    shuffle = t;
    cap = spent + tryBudget;
    nodes = spent;
    try {
      const moves = walk(start, []);
      return { clears: moves !== null, moves: moves ?? [], nodes };
    } catch (e) {
      if (!(e instanceof OutOfBudget)) throw e;
      spent = cap;
    }
  }
  shuffle = 0;
  nodes = spent;
  cap = spent + budget;
  const moves = walk(start, []);
  return { clears: moves !== null, moves: moves ?? [], nodes };
}

function findCard(s: HandState, p: { seat: number; suit: string; rank: number }): Card {
  const card = s.hands[p.seat]?.find((c) => c.suit === p.suit && c.rank === p.rank);
  if (!card) throw new Error(`solver: ${p.suit} ${p.rank} is not in seat ${p.seat}'s hand`);
  return card;
}
