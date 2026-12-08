// Bridge card-play audit: how many tricks do the bots give away, and where?
//
// Plays whole deals with the Strategist's card play (PIMC over DDS, the
// interactive defaults without the wall-clock budget) in every seat, and
// grades each card against the double-dummy value of the REAL layout. A
// double-dummy loss is not always a mistake (a finesse that is right on the
// odds loses to an offside king), so the audit also counts the class a person
// at the table recognises at once: the seat could have beaten the cards on the
// table, played under them, and it cost a trick ("ducked a winner").
//
//   tsx bench/bridge-play-audit.ts 200 --seed=1
//   --bot=tactician          audit the rule-based Tactician instead (the remote tables' bot)
//   --sure=X --surelead=X    the trick-in-hand slack (PimcConfig.sureTrickSlack / sureLeadSlack);
//   --no-sure                without it
//   --blind                  the 3.0.0 search: layouts drawn without regard to the auction or the play
//   --no-dds                 what a device plays when the DDS chunk fails to load: the in-house
//                            solver in the last seven cards, the rule-based card before
//   --human                  South's calls stray from the book (30 % a level high, 20 % passed);
//                            the bots still read them as book calls, as they must a person's
//   --worlds=N               layouts a decision
//   --examples=N             print the first N ducked winners, card by card
//   --show=follow|lead       print every costly card played to a trick / led after trick 1 instead
//   --json=path              write the per-decision rows

import '../src/bots/allBotKits.js';
import { writeFileSync } from 'node:fs';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { controllerOf } from '../src/core/types.js';
import { bridge } from '../src/games/bridge.js';
import { plainBridgeBidder as bridgeBidder } from '../src/bots/bridgeBidder.js';
import { DEFAULT_PIMC_CONFIG, pimcChooseCard, type PimcConfig } from '../src/bots/bridgePlay.js';
import { ddPositionFromCards, encodeCard } from '../src/modules/doubleDummy.js';
import { ddsMoveValues, loadDdsSolver } from '../src/modules/ddsSolver.js';
import { tacticianBot } from '../src/bots/tactician.js';
import { forecasterBot } from '../src/bots/forecaster.js';
import { mulberry32 } from '../src/modules/prng.js';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const boards = Number(args.find((a) => /^\d+$/.test(a)) ?? 100);
const seed0 = Number(flag('seed') ?? 1);
const examples = Number(flag('examples') ?? 0);
const human = args.includes('--human');
const { timeBudgetMs: _budget, sureTrickSlack: shippedSlack, ...unbudgeted } = DEFAULT_PIMC_CONFIG;
const config: PimcConfig = {
  ...unbudgeted,
  ...(flag('worlds') ? { maxWorlds: Number(flag('worlds')) } : {}),
  ...(args.includes('--blind') ? { auctionDraws: 1, auctionRepairs: 0, rebidAttempts: 0, playInference: false, signals: false } : {}),
  ...(args.includes('--no-dds') ? { useDds: false } : {}),
  ...(args.includes('--no-sure') ? {} : { sureTrickSlack: flag('sure') ? Number(flag('sure')) : (shippedSlack ?? 0) }),
  ...(flag('surelead') ? { sureLeadSlack: Number(flag('surelead')) } : {}),
};

interface Row {
  board: number; trick: number; pos: number; role: 'declarer' | 'dummy' | 'defender';
  card: string; loss: number; seat: number; couldWin: boolean; ducked: boolean; legal: number;
}
const rows: Row[] = [];
const SEAT = ['S', 'W', 'N', 'E'];
const show = (c: Card): string => `${'  23456789TJQKA'[c.rank]}${c.suit[0]!.toUpperCase()}`;
const hand = (cs: readonly Card[]): string => ['spades', 'hearts', 'diamonds', 'clubs'].map((s) => s[0]!.toUpperCase() + ':' + cs.filter((c) => c.suit === s).sort((a, b) => b.rank - a.rank).map((c) => '  23456789TJQKA'[c.rank]).join('')).join(' ');

/** The card winning the trick so far. */
function winningCard(state: HandState): Card | null {
  if (state.phase.kind !== 'playing') return null;
  const plays = state.phase.trick.plays;
  if (plays.length === 0) return null;
  const trump = state.trump.suit;
  let w = plays[0]!.card;
  for (const p of plays) if ((p.card.suit === w.suit && p.card.rank > w.rank) || (p.card.suit === trump && w.suit !== trump)) w = p.card;
  return w;
}
const beats = (c: Card, w: Card, trump: unknown): boolean => (c.suit === w.suit && c.rank > w.rank) || (c.suit === trump && w.suit !== trump);

let printed = 0;
function playBoard(dealSeed: number): void {
  const match = makeMatch(bridge);
  let state: HandState = dealHand(bridge, match, mulberry32(dealSeed));
  const rng = mulberry32(dealSeed * 31 + 7);
  const humanRng = mulberry32(dealSeed * 17 + 3);
  for (let guard = 0; state.phase.kind !== 'scoring' && guard < 300; guard++) {
    if (state.phase.kind === 'auction') {
      const seat = state.phase.toCall;
      let call = bridgeBidder({ state, def: bridge, seat, rng });
      if (human && seat === 0 && call.kind === 'bid') {
        // South bids like a person, not like the book: sometimes a level
        // higher than the bidder would, sometimes a pass on a hand it would bid.
        const r = humanRng.next();
        if (r < 0.3 && call.level < 7) {
          const up = { ...call, level: (call.level + 1) as typeof call.level };
          try { applyMove(bridge, state, { kind: 'call', seat, call: up }); call = up; } catch { /* not legal: keep the book call */ }
        } else if (r < 0.5) call = { kind: 'pass' };
      }
      state = applyMove(bridge, state, { kind: 'call', seat, call });
      continue;
    }
    if (state.phase.kind !== 'playing') break;
    const seat = state.phase.currentPlayer;
    const legal = bridge.legalMoves(state, seat);
    const card = flag('bot') === 'forecaster' ? forecasterBot.chooseCard({ state, def: bridge, seat, rng }) : flag('bot') === 'tactician' ? tacticianBot.chooseCard({ state, def: bridge, seat, rng }) : pimcChooseCard({ state, def: bridge, seat, rng }, config);
    if (legal.length > 1) {
      const trumpSuit = state.trump.suit;
      const pos = ddPositionFromCards(state.hands, (trumpSuit === 'spades' || trumpSuit === 'hearts' || trumpSuit === 'diamonds' || trumpSuit === 'clubs') ? trumpSuit : null, state.phase.trick.plays, seat);
      const values = ddsMoveValues(pos);
      const best = Math.max(...values.map((v) => v.tricks));
      const mine = values.find((v) => v.cards.includes(encodeCard(card)))?.tricks ?? best;
      const loss = best - mine;
      const w = winningCard(state);
      const plays = state.phase.trick.plays;
      // Partner already winning: playing under it is no duck.
      const partnerWinning = w != null && plays.some((p) => p.card === w && controllerOf(state, p.seat) % 2 === controllerOf(state, seat) % 2);
      const couldWin = w != null && !partnerWinning && legal.some((c) => beats(c, w, trumpSuit));
      const ducked = couldWin && !beats(card, w!, trumpSuit);
      const contract = state.contract!;
      const role = seat === contract.declarer ? 'declarer' : seat === contract.dummy ? 'dummy' : 'defender';
      rows.push({ board: dealSeed, trick: state.completedTricks.length + 1, pos: plays.length + 1, role, card: show(card), loss, couldWin, ducked, legal: legal.length, seat });
      if ((flag('show') === 'follow' ? plays.length > 0 : flag('show') === 'lead' ? plays.length === 0 && state.completedTricks.length > 0 : ducked) && loss > 0 && printed < examples) {
        printed++;
        console.log(`\n#${printed} board ${dealSeed}, trick ${state.completedTricks.length + 1}: ${contract.level}${contract.strain} by ${SEAT[contract.declarer]}, ${SEAT[seat]} (${role}) to play, seat ${plays.length + 1} of the trick`);
        console.log(`  table: ${plays.map((p) => `${SEAT[p.seat]} ${show(p.card)}`).join(', ')}`);
        for (const s of [0, 1, 2, 3] as SeatIndex[]) console.log(`  ${SEAT[s]}${s === contract.dummy ? ' (dummy)' : s === seat ? ' (to play)' : ''}: ${hand(state.hands[s] ?? [])}`);
        console.log(`  played ${show(card)} (loses ${loss}); double dummy: ${values.map((v) => `${v.cards.map((e) => `${'  23456789TJQKA'[e & 15] ?? ''}${'CDHS'[e >> 4] ?? ''}`).join('=')}:${v.tricks}`).join(' ')}`);
      }
    }
    state = applyMove(bridge, state, { kind: 'play', seat, card });
  }
}

async function main(): Promise<void> {
  if (!(await loadDdsSolver())) throw new Error('DDS failed to load');
  const t0 = performance.now();
  for (let b = 0; b < boards; b++) playBoard(seed0 + b);
  const n = rows.length;
  const sum = (rs: readonly Row[]): number => rs.reduce((a, r) => a + r.loss, 0);
  const lossy = rows.filter((r) => r.loss > 0);
  const duck = rows.filter((r) => r.ducked && r.loss > 0);
  // 95 % interval on tricks a board, from the per-board totals.
  const perBoard = new Map<number, number>();
  for (let b = 0; b < boards; b++) perBoard.set(seed0 + b, 0);
  for (const r of rows) perBoard.set(r.board, (perBoard.get(r.board) ?? 0) + r.loss);
  const xs = [...perBoard.values()];
  const mean = xs.reduce((a, x) => a + x, 0) / xs.length;
  const half = 1.96 * Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, xs.length - 1)) / Math.sqrt(xs.length);
  const dPer = new Map<number, number>();
  for (let b = 0; b < boards; b++) dPer.set(seed0 + b, 0);
  for (const r of duck) dPer.set(r.board, (dPer.get(r.board) ?? 0) + r.loss);
  const ds = [...dPer.values()];
  const dMean = ds.reduce((a, x) => a + x, 0) / ds.length;
  const dHalf = 1.96 * Math.sqrt(ds.reduce((a, x) => a + (x - dMean) ** 2, 0) / Math.max(1, ds.length - 1)) / Math.sqrt(ds.length);
  console.log(`\nBridge play audit — ${boards} boards from seed ${seed0}, ${n} decisions with a choice, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  console.log(`  tricks given away vs double dummy: ${mean.toFixed(3)} ± ${half.toFixed(3)} a board (${lossy.length} cards, ${(100 * lossy.length / n).toFixed(2)} % of decisions)`);
  console.log(`  ducked a winner at a cost: ${dMean.toFixed(3)} ± ${dHalf.toFixed(3)} tricks a board (${duck.length} cards on ${ds.filter((x) => x > 0).length} boards)`);
  for (const role of ['declarer', 'dummy', 'defender'] as const) {
    const rs = rows.filter((r) => r.role === role);
    console.log(`  ${role.padEnd(9)} ${rs.length} decisions, ${(sum(rs) / boards).toFixed(3)} tricks a board lost, ducked winners ${rs.filter((r) => r.ducked && r.loss > 0).length}`);
  }
  for (const p of [1, 2, 3, 4]) {
    const rs = rows.filter((r) => r.pos === p);
    console.log(`  seat ${p} of the trick: ${(sum(rs) / boards).toFixed(3)} tricks a board lost (${rs.filter((r) => r.loss > 0).length} cards), ducked winners ${rs.filter((r) => r.ducked && r.loss > 0).length}`);
  }
  const byTrick = Array.from({ length: 13 }, (_, i) => (sum(rows.filter((r) => r.trick === i + 1)) / boards).toFixed(2));
  console.log(`  by trick 1..13: ${byTrick.join(' ')}`);
  const out = flag('json');
  if (out) writeFileSync(out, JSON.stringify(rows));
}

void main();
