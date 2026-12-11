// Misère, solved with the cards face up: can the two defenders force the
// declarer to take a trick? Five Hundred's misère is three hands at
// no-trumps, the declarer loses the moment a trick is theirs, and a hand is at
// most ten tricks, so the whole tree is small enough to search exactly.
//
// The solver knows nothing of the engine: a position is rank bitmasks per
// player and suit. `misereDefence.ts` builds positions from what a defender
// can see and asks this file which card beats the declarer most often.
//
// The joker follows the game's rules at a misère: it is played only by a
// player with none of the suit led, who must play it, and it wins the trick;
// led, it names a suit not led before.

/** Players in the order they play: 0 is the declarer, 1 the defender on their left, 2 the other defender. */
export type MiserePlayer = 0 | 1 | 2;

/** A play: a suit 0–3 and a rank, or the joker (`suit` −1; led, `named` is the suit to follow). */
export interface MiserePlay {
  readonly suit: number;
  readonly rank: number;
  readonly named?: number;
}

export interface MiserePosition {
  /** `hands[player][suit]`: a bitmask of the ranks held (bit r = rank r). */
  readonly hands: readonly (readonly number[])[];
  /** Who holds the joker, or −1 when it is out of play. */
  readonly joker: number;
  /** Bitmask of the suits led so far (a led joker may not name one of them). */
  readonly ledSuits: number;
  /** Who led the trick in progress (or leads the next one). */
  readonly leader: MiserePlayer;
  /** The cards on the table, in the order played. */
  readonly trick: readonly MiserePlay[];
}

/** What the search has settled for one deal: share it between questions about the same deal. */
export type MisereGame = Map<string, boolean>;

/** Thrown inside the search when it has looked at more positions than it was allowed. */
const OUT_OF_BUDGET = Symbol('misere-budget');

const JOKER_RANK = 99;

interface Search {
  readonly hands: number[][];
  joker: number;
  ledSuits: number;
  /** Positions looked at, counted across every question that shares the counter. */
  readonly counter: { nodes: number };
  readonly budget: number;
  readonly memo: MisereGame;
}

const lowestBit = (m: number): number => 31 - Math.clz32(m & -m);

/**
 * The ranks of `mine` worth trying: of cards that touch (no card of anyone
 * else's between them) only the lowest, since they play alike.
 */
function distinct(mine: number, others: number): number[] {
  const out: number[] = [];
  let prev = -1;
  for (let m = mine; m !== 0; m &= m - 1) {
    const r = lowestBit(m);
    if (prev >= 0) {
      const between = others & ((1 << r) - 1) & ~((1 << (prev + 1)) - 1);
      if (between === 0) {
        prev = r;
        continue;
      }
    }
    out.push(r);
    prev = r;
  }
  return out;
}

/**
 * A position's name in the memo. Only the order of the cards left in a suit
 * matters, not their ranks, so a suit is spelled as its holders from the
 * lowest card up: positions that differ only in cards already gone are one.
 */
function key(s: Search, leader: number): string {
  let k = `${leader}${s.joker + 1}${s.joker >= 0 ? s.ledSuits : 0}`;
  const [a, b, c] = s.hands as [number[], number[], number[]];
  for (let st = 0; st < 4; st++) {
    const ma = a[st]!;
    const mb = b[st]!;
    const mc = c[st]!;
    k += '|';
    for (let all = ma | mb | mc; all !== 0; all &= all - 1) {
      const bit = all & -all;
      k += ma & bit ? '0' : mb & bit ? '1' : '2';
    }
  }
  return k;
}

const handEmpty = (s: Search, p: number): boolean =>
  s.joker !== p && s.hands[p]!.every((m) => m === 0);

/**
 * A trick the defenders take at once: the leader holds a card under every
 * card the declarer has in a suit, and the other defender can get under too
 * (or has none of the suit and no joker to be made to play).
 */
function trapOnLead(s: Search, leader: number): boolean {
  const other = leader === 1 ? 2 : 1;
  for (let st = 0; st < 4; st++) {
    const dec = s.hands[0]![st]!;
    const mine = s.hands[leader]![st]!;
    if (dec === 0 || mine === 0) continue;
    const floor = dec & -dec;
    if ((mine & -mine) > floor) continue;
    const theirs = s.hands[other]![st]!;
    if (theirs === 0 ? s.joker !== other : (theirs & -theirs) < floor) return true;
  }
  return false;
}

/** With `leader` to lead a fresh trick: can the defenders make the declarer win one? */
function fromLead(s: Search, leader: number): boolean {
  if (handEmpty(s, leader)) return false;
  if (leader !== 0 && trapOnLead(s, leader)) return true;
  const k = key(s, leader);
  const known = s.memo.get(k);
  if (known !== undefined) return known;
  if (++s.counter.nodes > s.budget) throw OUT_OF_BUDGET;
  const result = play(s, leader, 0, -1, -1, -1);
  s.memo.set(k, result);
  return result;
}

/**
 * Play on in a trick: `count` cards are down, the suit to follow is `suit`
 * (−1 before the lead), and `top` of `topBy` holds it.
 */
function play(s: Search, leader: number, count: number, suit: number, top: number, topBy: number): boolean {
  if (count === 3) {
    if (topBy === 0) return true;
    return fromLead(s, topBy);
  }
  const p = (leader + count) % 3;
  const defender = p !== 0;
  const hand = s.hands[p]!;
  // Try a move; the defenders need one that works, the declarer one that does not.
  let outcome = !defender;
  const tryMove = (playSuit: number, rank: number, named: number): boolean => {
    let result: boolean;
    if (playSuit < 0) {
      s.joker = -1;
      const led = s.ledSuits;
      if (count === 0 && named >= 0) s.ledSuits |= 1 << named;
      result = play(s, leader, count + 1, count === 0 ? named : suit, JOKER_RANK, p);
      s.joker = p;
      s.ledSuits = led;
    } else {
      hand[playSuit]! &= ~(1 << rank);
      const led = s.ledSuits;
      const follows = count === 0 || playSuit === suit;
      if (count === 0) s.ledSuits |= 1 << playSuit;
      const wins = follows && rank > top;
      result = play(s, leader, count + 1, count === 0 ? playSuit : suit, wins ? rank : top, wins ? p : topBy);
      hand[playSuit]! |= 1 << rank;
      s.ledSuits = led;
    }
    if (result === defender) {
      outcome = defender;
      return true;
    }
    return false;
  };

  if (count === 0) {
    // Lead: any suit card; the joker names a suit not led before (or goes last).
    for (let st = 0; st < 4; st++) {
      const mine = hand[st]!;
      if (mine === 0) continue;
      const others = s.hands[(p + 1) % 3]![st]! | s.hands[(p + 2) % 3]![st]!;
      // A defender tries low cards first (they get under), the declarer too (they lose the lead).
      for (const r of distinct(mine, others)) if (tryMove(st, r, -1)) return outcome;
    }
    if (s.joker === p) {
      const onlyJoker = hand.every((m) => m === 0);
      let named = false;
      for (let st = 0; st < 4; st++) {
        if (s.ledSuits & (1 << st)) continue;
        named = true;
        if (tryMove(-1, JOKER_RANK, st)) return outcome;
      }
      if (!named && onlyJoker && tryMove(-1, JOKER_RANK, -1)) return outcome;
    }
    return outcome;
  }

  const mine = suit >= 0 ? hand[suit]! : 0;
  if (mine !== 0) {
    let others = s.hands[(p + 1) % 3]![suit]! | s.hands[(p + 2) % 3]![suit]!;
    if (top !== JOKER_RANK && top >= 0) others |= 1 << top;
    const ranks = distinct(mine, others);
    if (!defender) {
      // The declarer: the biggest card that stays under first, then the rest from the bottom.
      const under = ranks.filter((r) => r < top).reverse();
      const over = ranks.filter((r) => r > top);
      for (const r of [...under, ...over]) if (tryMove(suit, r, -1)) return outcome;
    } else {
      for (const r of ranks) if (tryMove(suit, r, -1)) return outcome;
    }
    return outcome;
  }
  // None of the suit: the joker if held (it must be played), else any discard.
  if (s.joker === p) {
    tryMove(-1, JOKER_RANK, -1);
    return outcome;
  }
  let any = false;
  for (let st = 0; st < 4; st++) {
    const m = hand[st]!;
    if (m === 0) continue;
    any = true;
    const others = s.hands[(p + 1) % 3]![st]! | s.hands[(p + 2) % 3]![st]!;
    const ranks = distinct(m, others);
    // The declarer throws from the top (the dangerous cards); a defender keeps low cards.
    for (const r of ranks.reverse()) if (tryMove(st, r, -1)) return outcome;
  }
  if (!any) return play(s, leader, count + 1, suit, top, topBy);
  return outcome;
}

function start(pos: MiserePosition, budget: number, memo: MisereGame, counter: { nodes: number }): Search {
  return {
    hands: pos.hands.map((h) => [...h]),
    joker: pos.joker,
    ledSuits: pos.ledSuits,
    counter,
    budget,
    memo,
  };
}

function trickSoFar(pos: MiserePosition): { suit: number; top: number; topBy: number } {
  let suit = -1;
  let top = -1;
  let topBy = -1;
  pos.trick.forEach((c, i) => {
    const p = (pos.leader + i) % 3;
    if (c.suit < 0) {
      if (i === 0) suit = c.named ?? -1;
      top = JOKER_RANK;
      topBy = p;
    } else {
      if (i === 0) suit = c.suit;
      if (c.suit === suit && c.rank > top) {
        top = c.rank;
        topBy = p;
      }
    }
  });
  return { suit, top, topBy };
}

/**
 * Can the defenders force a trick on the declarer from here, every card
 * seen? Null when the search ran past `budget` positions.
 */
export function misereBeatable(
  pos: MiserePosition,
  budget = 200_000,
  memo: MisereGame = new Map(),
  counter: { nodes: number } = { nodes: 0 },
): boolean | null {
  const s = start(pos, budget, memo, counter);
  const { suit, top, topBy } = trickSoFar(pos);
  try {
    return play(s, pos.leader, pos.trick.length, suit, top, topBy);
  } catch (e) {
    if (e === OUT_OF_BUDGET) return null;
    throw e;
  }
}

/**
 * The same question after the player to move makes `move`. Null when out of budget.
 */
export function misereBeatableAfter(
  pos: MiserePosition,
  move: MiserePlay,
  budget = 200_000,
  memo: MisereGame = new Map(),
  counter: { nodes: number } = { nodes: 0 },
): boolean | null {
  const p = ((pos.leader + pos.trick.length) % 3) as MiserePlayer;
  const hands = pos.hands.map((h) => [...h]);
  let joker = pos.joker;
  let ledSuits = pos.ledSuits;
  if (move.suit < 0) joker = -1;
  else hands[p]![move.suit]! &= ~(1 << move.rank);
  if (pos.trick.length === 0) {
    const led = move.suit < 0 ? (move.named ?? -1) : move.suit;
    if (led >= 0) ledSuits |= 1 << led;
  }
  return misereBeatable({ hands, joker, ledSuits, leader: pos.leader, trick: [...pos.trick, move] }, budget, memo, counter);
}
