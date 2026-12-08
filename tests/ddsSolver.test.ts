// The DDS WebAssembly solver (modules/ddsSolver.ts): agreement with the
// in-house solver (doubleDummy.ts) on random endings, with and without trumps
// and with a trick in progress; the trick table's seat and strain mapping;
// par from North-South's side whoever deals; every card's own value
// (ddsMoveValues, which the play audit grades with); PIMC searching from the
// opening lead once DDS is loaded, taking a sure trick rather than ducking it
// (sureTrickSlack), and the Strategist reporting which engine chose a card.

import { beforeAll, describe, expect, it } from 'vitest';
import { ddsBestMoves, ddsMoveValues, ddsPar, ddsReady, ddsTable, loadDdsSolver } from '../src/modules/ddsSolver.js';
import { ddBestMoves, ddMoveValues, encodeCard, type DDPosition } from '../src/modules/doubleDummy.js';
import { loadBridgePlay } from '../src/bots/bridgePlayLoader.js';
import { makeStrategistBot } from '../src/bots/strategist.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { bridge } from '../src/games/bridge.js';
import { mulberry32 } from '../src/modules/prng.js';
import { pimcAnalyze, DEFAULT_PIMC_CONFIG, DETERMINISTIC_PIMC_WORLDS } from '../src/bots/bridgePlay.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import type { HandState } from '../src/core/types.js';

beforeAll(async () => {
  expect(await loadDdsSolver()).toBe(true);
});

/** A random k-card ending: k cards per seat from a shuffled deck, `played` cards already on the trick. */
function ending(seed: number, k: number, trump: number, played: number): DDPosition {
  const r = mulberry32(seed);
  const deck: number[] = [];
  for (let s = 0; s < 4; s++) for (let rank = 2; rank <= 14; rank++) deck.push(s * 16 + rank);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const hands = [0, 1, 2, 3].map((h) => deck.slice(h * 13, h * 13 + k));
  const leader = seed % 4;
  const trick: { seat: number; card: number }[] = [];
  for (let p = 0; p < played; p++) {
    const seat = (leader + p) % 4;
    const hand = hands[seat]!;
    const ledSuit = trick[0] ? trick[0].card >> 4 : -1;
    const follow = hand.filter((c) => c >> 4 === ledSuit);
    const card = (follow.length > 0 ? follow : hand)[0]!;
    hands[seat] = hand.filter((c) => c !== card);
    trick.push({ seat, card });
  }
  return { hands, trump, trick, toMove: (leader + played) % 4 };
}

describe('DDS agrees with the in-house solver', () => {
  it('on 60 random 5- and 6-card endings, notrump and trumps, with 0–3 cards on the trick', () => {
    for (let i = 0; i < 60; i++) {
      const pos = ending(100 + i, 5 + (i % 2), (i % 5) - 1, i % 4);
      const mine = ddBestMoves(pos);
      const theirs = ddsBestMoves(pos);
      expect(theirs.value, `ending ${i}`).toBe(mine.value);
      expect(new Set(theirs.best), `ending ${i}`).toEqual(new Set(mine.best));
    }
  });
});

describe('ddsMoveValues', () => {
  it('agrees with the in-house solver on each card\'s value, equals grouped under their lowest card', () => {
    for (let i = 0; i < 40; i++) {
      const pos = ending(300 + i, 5 + (i % 2), (i % 5) - 1, i % 4);
      const mine = new Map(ddMoveValues(pos).map((m) => [m.card, m.tricks]));
      const theirs = ddsMoveValues(pos);
      // The in-house solver lists one card per run of equals; DDS's runs cover them all.
      const valueOf = new Map<number, number>();
      for (const run of theirs) {
        expect(run.card, `ending ${i}`).toBe(Math.min(...run.cards));
        for (const c of run.cards) valueOf.set(c, run.tricks);
      }
      for (const [card, tricks] of mine) expect(valueOf.get(card), `ending ${i}, card ${card}`).toBe(tricks);
      expect(Math.max(...theirs.map((r) => r.tricks)), `ending ${i}`).toBe(ddsBestMoves(pos).value);
    }
  });
});

describe('ddsTable and ddsPar', () => {
  const hands = (seed: number) => dealHand(bridge, makeMatch(bridge), mulberry32(seed)).hands.map((h) => h.map(encodeCard));

  it('maps seats and strains: each entry matches a full-deal solve with declarer\'s left-hand opponent on lead', () => {
    const h = hands(3);
    const t = ddsTable(h);
    for (const strain of [0, 2, 4]) {
      for (const declarer of [0, 1]) {
        const leader = (declarer + 1) % 4;
        const lead = ddsBestMoves({ hands: h, trump: strain === 4 ? -1 : strain, trick: [], toMove: leader });
        expect(t[strain]![declarer], `strain ${strain}, declarer ${declarer}`).toBe(13 - lead.value);
      }
    }
  });

  it('reports par for North-South whoever deals', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const h = hands(seed);
      const scores = ([0, 1, 2, 3] as const).map((d) => ddsPar(h, d, { ns: false, ew: false }).nsScore);
      // With nobody vulnerable the par score itself does not depend on the dealer here.
      expect(new Set(scores).size, `deal ${seed}: ${scores.join(',')}`).toBe(1);
    }
    // Deal 1: North-South make 12 tricks in spades (6♠, +980).
    const t = ddsTable(hands(1));
    expect(t[3]![0]).toBe(12);
    expect(ddsPar(hands(1), 0, { ns: false, ew: false }).nsScore).toBe(980);
  });
});

describe('PIMC with DDS loaded', () => {
  it('searches from the opening lead', () => {
    expect(ddsReady()).toBe(true);
    let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(11));
    while (state.phase.kind === 'auction') {
      const seat = state.phase.toCall;
      state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) }) });
    }
    expect(state.phase.kind).toBe('playing');
    if (state.phase.kind !== 'playing') return;
    const seat = state.phase.currentPlayer;
    const { timeBudgetMs: _t, ...deterministic } = DEFAULT_PIMC_CONFIG;
    void _t;
    const res = pimcAnalyze({ state, def: bridge, seat, rng: mulberry32(5) }, { ...deterministic, maxWorlds: 8 });
    expect(res.usedSearch).toBe(true);
    expect(bridge.legalMoves(state, seat).some((c) => c.id === res.card.id)).toBe(true);
  });

  /** Play `deals` deals card by card with `config`, calling `at` before each card with a choice. */
  function playDeals(deals: number, config: typeof DEFAULT_PIMC_CONFIG, at: (state: HandState, res: ReturnType<typeof pimcAnalyze>) => void): void {
    for (let d = 0; d < deals; d++) {
      let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(40 + d));
      const rng = mulberry32(900 + d);
      for (let guard = 0; state.phase.kind !== 'scoring' && guard < 300; guard++) {
        if (state.phase.kind === 'auction') {
          const seat = state.phase.toCall;
          state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng }) });
          continue;
        }
        if (state.phase.kind !== 'playing') break;
        const seat = state.phase.currentPlayer;
        const res = pimcAnalyze({ state, def: bridge, seat, rng }, config);
        at(state, res);
        state = applyMove(bridge, state, { kind: 'play', seat, card: res.card });
      }
    }
  }

  it('last to play, takes a trick the other side holds whenever a winning card was optimal in any layout (sureTrickSlack 1)', () => {
    const { timeBudgetMs: _t, ...deterministic } = DEFAULT_PIMC_CONFIG;
    void _t;
    let taken = 0;
    playDeals(4, { ...deterministic, maxWorlds: 6, rebidAttempts: 0, sureTrickSlack: 1 }, (state, res) => {
      if (state.phase.kind !== 'playing' || !res.usedSearch) return;
      const plays = state.phase.trick.plays;
      if (plays.length !== 3) return;
      const trump = state.trump.suit;
      const beats = (c: { suit: string; rank: number }, w: { suit: string; rank: number }): boolean =>
        (c.suit === w.suit && c.rank > w.rank) || (c.suit === trump && w.suit !== trump);
      let holder = plays[0]!;
      for (const p of plays) if (beats(p.card, holder.card)) holder = p;
      const seat = state.phase.currentPlayer;
      if (holder.seat % 2 === seat % 2) {
        // Partner holds it: the rule must not make this seat overtake.
        return;
      }
      if (res.candidates.some((c) => beats(c, holder.card))) {
        expect(beats(res.card, holder.card), `trick ${state.completedTricks.length + 1}`).toBe(true);
        taken++;
      }
    });
    expect(taken).toBeGreaterThan(5);
  });

  it('the Strategist reports the engine behind each card with a choice', async () => {
    await loadBridgePlay();
    const bot = makeStrategistBot();
    let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(11));
    while (state.phase.kind === 'auction') {
      const seat = state.phase.toCall;
      state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) }) });
    }
    if (state.phase.kind !== 'playing') throw new Error('expected a contract');
    const seat = state.phase.currentPlayer;
    bot.chooseCard({ state, def: bridge, seat, rng: mulberry32(5), deterministic: true });
    const reasoning = bot.lastReasoning.get(seat);
    expect(reasoning?.engine).toBe('dds');
    expect(reasoning?.worlds).toBe(DETERMINISTIC_PIMC_WORLDS);
  });
});
