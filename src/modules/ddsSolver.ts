// DDS, the standard Bridge double-dummy solver, compiled to WebAssembly
// (npm `bridge-dds`, Apache-2.0: Bo Haglund and Soren Hein's DDS 2.9 with a
// thin JS layer). The Bridge plan's solver spike (2026-12-05) measured it
// against the in-house solver (doubleDummy.ts) on the same positions: 0.9 ms
// vs 72 ms with 7 cards a hand, 0.8 ms vs 1.7 s with 9, about 11 ms for a full
// deal that the in-house solver cannot finish; the two agreed on every
// position both solved. It also gives the full trick table and par.
//
// It is ~180 KB gzipped, so it is never imported statically: `loadDdsSolver()`
// pulls it in on first use (its own lazy chunk) and the synchronous entry
// points below answer only once it is in (`ddsReady()`). Callers keep the
// in-house solver as the fallback, so play never waits on the download.
//
// Mappings. Seats: ours are 0 = South, 1 = West, 2 = North, 3 = East; DDS's
// are 0 = North, 1 = East, 2 = South, 3 = West. Suits: ours encode 0 = clubs …
// 3 = spades (doubleDummy.ts); DDS counts 0 = spades … 3 = clubs, 4 = notrump.

import type { Card, SeatIndex, StandardSuit } from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';
import type { DDPosition } from './doubleDummy.js';
// Type-only: erased at build time, so no static edge to the 180 KB module.
import type { Dds as DdsClass } from 'bridge-dds';

let dds: DdsClass | null = null;
let pending: Promise<boolean> | null = null;
let failed = false;

/** The published package, as a browser and Node load it. */
let factory: () => Promise<DdsClass> = async () => {
  const mod = await import('bridge-dds');
  return new mod.Dds(await mod.loadDds());
};

/**
 * Replace how DDS is brought up, before the first `loadDdsSolver()`. A host
 * that may not compile WebAssembly from bytes (a Cloudflare Worker) supplies
 * an instance built from an imported module (worker/src/ddsWasm.ts).
 */
export function setDdsFactory(next: () => Promise<DdsClass>): void {
  factory = next;
}

/** Load DDS once; resolves true when ready, false if it failed (callers fall back). Never rejects. */
export function loadDdsSolver(): Promise<boolean> {
  if (dds) return Promise.resolve(true);
  if (failed) return Promise.resolve(false);
  pending ??= factory()
    .then((instance) => {
      dds = instance;
      return true;
    })
    .catch(() => {
      failed = true;
      return false;
    });
  return pending;
}

/** True once DDS has loaded. */
export function ddsReady(): boolean {
  return dds !== null;
}

const RANK_CHARS = '  23456789TJQKA'; // index = rank (2..14)
const toDdsSeat = (seat: number): number => [2, 3, 0, 1][seat]!;
/** Our suit index (0 = clubs) → DDS's (0 = spades). */
const toDdsSuit = (suit: number): number => 3 - suit;

/** PBN for `hands` (encoded cards per our seat), starting from North: "N:S.H.D.C E S W". */
function pbn(hands: readonly (readonly number[])[]): string {
  const handPbn = (cards: readonly number[]): string =>
    [3, 2, 1, 0]
      .map((s) =>
        cards
          .filter((c) => c >> 4 === s)
          .map((c) => c & 15)
          .sort((a, b) => b - a)
          .map((r) => RANK_CHARS[r])
          .join(''),
      )
      .join('.');
  return 'N:' + [2, 3, 0, 1].map((seat) => handPbn(hands[seat] ?? [])).join(' ');
}

const NO_TRUMP = -1;
const ddsTrump = (trump: number): number => (trump === NO_TRUMP || trump < 0 ? 4 : toDdsSuit(trump));

/**
 * The double-dummy value of `pos` for the side to move (tricks from here,
 * the current trick included) and the optimal cards, each as the LOWEST card
 * of its run of equals (stable across sampled worlds, as ddBestMoves' are).
 * Throws if DDS is not loaded: check `ddsReady()` first.
 */
export function ddsBestMoves(pos: DDPosition): { value: number; best: number[] } {
  if (!dds) throw new Error('ddsBestMoves: DDS is not loaded');
  const plays = pos.trick;
  const first = plays.length > 0 ? plays[0]!.seat : pos.toMove;
  const suits = [0, 0, 0];
  const ranks = [0, 0, 0];
  plays.forEach((p, i) => {
    suits[i] = toDdsSuit(p.card >> 4);
    ranks[i] = p.card & 15;
  });
  const fut = dds.SolveBoardPBN(
    { trump: ddsTrump(pos.trump), first: toDdsSeat(first), currentTrickSuit: suits, currentTrickRank: ranks, remainCards: pbn(pos.hands) },
    -1, // target: find the maximum
    2, // solutions: every card that reaches it
    1, // mode: always search
  );
  const best: number[] = [];
  for (let i = 0; i < fut.cards; i++) {
    const suit = 3 - fut.suit[i]!;
    const rank = fut.rank[i]!;
    let low = rank;
    const eq = fut.equals[i]!;
    for (let r = 2; r < rank; r++) if (eq & (1 << r)) { low = r; break; }
    best.push(suit * 16 + low);
  }
  return { value: fut.score[0] ?? 0, best };
}

/**
 * Every legal card's double-dummy value for the side to move (tricks from
 * here, the current trick included): `card` is the lowest of its run of
 * equals, `cards` the whole run. One solve of every card, so it costs more
 * than ddsBestMoves; PIMC (bots/bridgePlay.ts) uses it to weigh how much a
 * card loses where it is wrong, not only how often it is right.
 */
export function ddsMoveValues(pos: DDPosition): { card: number; cards: number[]; tricks: number }[] {
  if (!dds) throw new Error('ddsMoveValues: DDS is not loaded');
  const plays = pos.trick;
  const first = plays.length > 0 ? plays[0]!.seat : pos.toMove;
  const suits = [0, 0, 0];
  const ranks = [0, 0, 0];
  plays.forEach((p, i) => {
    suits[i] = toDdsSuit(p.card >> 4);
    ranks[i] = p.card & 15;
  });
  const fut = dds.SolveBoardPBN(
    { trump: ddsTrump(pos.trump), first: toDdsSeat(first), currentTrickSuit: suits, currentTrickRank: ranks, remainCards: pbn(pos.hands) },
    -1,
    3, // solutions: every card with its own value
    1,
  );
  const out: { card: number; cards: number[]; tricks: number }[] = [];
  for (let i = 0; i < fut.cards; i++) {
    const suit = 3 - fut.suit[i]!;
    const rank = fut.rank[i]!;
    const eq = fut.equals[i]!;
    const cards = [suit * 16 + rank];
    for (let r = rank - 1; r >= 2; r--) if (eq & (1 << r)) cards.push(suit * 16 + r);
    out.push({ card: cards[cards.length - 1]!, cards, tricks: fut.score[i] ?? 0 });
  }
  return out;
}

/**
 * Tricks declarer takes double dummy in one strain from the opening lead:
 * `hands` = the whole deal (13 cards each), `leader` = the opening leader
 * (declarer's left). One solve with a single solution, cheaper than
 * ddsBestMoves; the bidder's simulation (bots/bridgeSimulate.ts) calls it per
 * sampled deal and contract. Encodes the cards itself so that caller does not
 * pull in the in-house solver module.
 */
export function ddsDeclarerTricks(hands: readonly (readonly Card[])[], trump: StandardSuit | null, leader: SeatIndex): number {
  if (!dds) throw new Error('ddsDeclarerTricks: DDS is not loaded');
  const enc = hands.map((h) => h.map((c) => STANDARD_SUITS.indexOf(c.suit as StandardSuit) * 16 + c.rank));
  const fut = dds.SolveBoardPBN(
    { trump: trump ? toDdsSuit(STANDARD_SUITS.indexOf(trump)) : 4, first: toDdsSeat(leader), currentTrickSuit: [0, 0, 0], currentTrickRank: [0, 0, 0], remainCards: pbn(enc) },
    -1,
    1, // one solution: just the value
    1,
  );
  return 13 - (fut.score[0] ?? 0);
}

/**
 * The full double-dummy table of a deal: `tricks[strain][seat]` is the tricks
 * declarer at `seat` (ours) takes in `strain` (0 clubs … 3 spades, 4 notrump).
 */
export function ddsTable(hands: readonly (readonly number[])[]): number[][] {
  if (!dds) throw new Error('ddsTable: DDS is not loaded');
  const res = dds.CalcDDTablePBN({ cards: pbn(hands) }).resTable; // [S,H,D,C,NT][N,E,S,W]
  const out: number[][] = [];
  for (let strain = 0; strain < 5; strain++) {
    const row = res[strain === 4 ? 4 : toDdsSuit(strain)]!;
    out.push([0, 1, 2, 3].map((seat) => row[toDdsSeat(seat)]!));
  }
  return out;
}

export interface ParResult {
  /** Par score for North-South (negative: East-West's). */
  readonly nsScore: number;
  /** DDS's par contracts, e.g. "4H-EW+1". */
  readonly contracts: readonly string[];
}

/** Par for a deal, given the dealer (our seat) and each side's vulnerability. */
export function ddsPar(
  hands: readonly (readonly number[])[],
  dealer: SeatIndex,
  vulnerability: { readonly ns: boolean; readonly ew: boolean },
): ParResult {
  if (!dds) throw new Error('ddsPar: DDS is not loaded');
  const table = dds.CalcDDTablePBN({ cards: pbn(hands) });
  const vul = vulnerability.ns ? (vulnerability.ew ? 1 : 2) : vulnerability.ew ? 3 : 0;
  // DDS's score is North-South's whoever deals (checked in tests/ddsSolver.test.ts).
  const par = dds.DealerPar(table, toDdsSeat(dealer), vul);
  return { nsScore: par.score, contracts: par.contracts };
}
