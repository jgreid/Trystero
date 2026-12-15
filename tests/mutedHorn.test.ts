// The Muted Horn and the co-operative seams it needs: the 40-card pack with a
// fifth suit of trumps (the Horns), the deal at three, four and five (the dead
// letter is never a Horn), the briefing (`HandPhase` 'briefing': claims in
// turn from the Postmaster, then postcards), the lie-low rule of the claims,
// what a postcard says (`CoopProtocol.signalSays`: the mark, the count, the
// card alone) and how many there are (one each, shared, none), the judging of
// the orders after every trick (letters, postmarks, lie low, the count, hand
// delivery) with the hand stopped the moment it is settled, the sitting
// (`MatchState.aux`: a lost lot is dealt again), the wire (orders and
// postcards are public, hands are not), determinization (a postcard is a
// fact), and the bots (legal at every size, and the rules clear lots).
import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, fallbackMove } from '../src/core/botMove.js';
import type { Card, CompletedTrick, GameDef, HandState, SeatCount, SeatIndex, Task } from '../src/core/types.js';
import { playingSeats, signalTag, STANDARD_RANKING } from '../src/core/types.js';
import { MH_EASY, MH_HARD, mutedHornAux, mutedHornStart, mutedHornWith } from '../src/games/mutedHorn.js';
import { LAST_LOT, LOTS } from '../src/games/mutedHornLots.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { POSTMASTER_CARD_ID, isHorn, judgeOrders } from '../src/modules/mutedHorn.js';
import { mulberry32 } from '../src/modules/prng.js';
import { forecasterBot, randomBot, tacticianBot } from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/types.js';
import { ordersClaim } from '../src/bots/mutedHornBot.js';
import { actorOf } from '../src/sim/runner.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { validateMove } from '../src/wire/validate.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { budget } from './fixtures.js';

const SIZES: readonly SeatCount[] = [3, 4, 5];

const deal = (n: SeatCount, lot: number, seed: number, houseRules: Readonly<Record<string, boolean>> = {}): { def: GameDef; hand: HandState } => {
  const def = mutedHornWith(n);
  return { def, hand: dealHand(def, makeMatch(def, { aux: mutedHornStart(lot), houseRules }), mulberry32(seed)) };
};

/** Play on with `bot` in every chair until `stop` or the scoring. */
function run(def: GameDef, start: HandState, bot: BotStrategy, seed: number, stop: (s: HandState) => boolean = () => false): HandState {
  let s = start;
  const rng = mulberry32(seed);
  for (let guard = 0; s.phase.kind !== 'scoring' && !stop(s); guard++) {
    if (guard > 600) throw new Error('the hand did not end');
    const { seat } = actorOf(s);
    const move = chooseMoveForPhase(bot, { state: s, def, seat, rng });
    if (!move) throw new Error('no move');
    const checked = validateMove(def, s, move);
    if (!checked.ok) throw new Error(`${bot.id} chose an illegal move: ${checked.message}`);
    s = checked.state;
  }
  return s;
}

const atPlay = (def: GameDef, hand: HandState, seed = 1): HandState => run(def, hand, tacticianBot, seed, (s) => s.phase.kind === 'playing');
const atSignals = (def: GameDef, hand: HandState): HandState => run(def, hand, tacticianBot, 1, (s) => s.phase.kind !== 'briefing' || s.phase.step === 'signal');

describe('The Muted Horn: the pack and the deal', () => {
  it('has forty cards: ace to nine in four suits and four Horns', () => {
    const deck = buildDeck(mutedHornWith(4).deck);
    expect(deck).toHaveLength(40);
    expect(deck.filter(isHorn).map((c) => c.rank).sort()).toEqual([1, 2, 3, 4]);
    expect(deck.filter((c) => !isHorn(c)).every((c) => c.rank >= 1 && c.rank <= 9)).toBe(true);
    expect(new Set(deck.map((c) => c.id)).size).toBe(40);
  });

  it.each(SIZES)('deals %i couriers their hands, and the Postmaster opens the briefing', (n) => {
    const size = { 3: 13, 4: 10, 5: 8 }[n as 3 | 4 | 5];
    for (let seed = 0; seed < 40; seed++) {
      const { def, hand } = deal(n, 2, seed);
      const seats = playingSeats(def);
      for (const s of seats) expect(hand.hands[s]).toHaveLength(size);
      const postmaster = seats.find((s) => hand.hands[s].some((c) => c.id === POSTMASTER_CARD_ID));
      expect(postmaster).toBeDefined();
      expect(hand.phase).toMatchObject({ kind: 'briefing', step: 'claim', toAct: postmaster });
      // The dead letter at a table of three: one card, never a Horn, never named by an order.
      const aside = hand.coop?.aside ?? [];
      expect(aside).toHaveLength(n === 3 ? 1 : 0);
      expect(aside.some(isHorn)).toBe(false);
      for (const t of hand.coop!.tasks) if (t.card) expect(aside.some((c) => c.id === t.card!.id)).toBe(false);
      expect(atPlay(def, hand).phase).toMatchObject({ kind: 'playing', currentPlayer: postmaster });
    }
  });

  it('names letters that fit the lot: high cards, low cards, one ace, never a Horn', () => {
    for (let seed = 0; seed < 30; seed++) {
      const letters = (lot: number): Card[] => deal(4, lot, seed).hand.coop!.tasks.filter((t) => t.kind === 'letter').map((t) => t.card!);
      expect(letters(3).every((c) => c.rank >= 7 && !isHorn(c))).toBe(true);
      expect(letters(5).every((c) => c.rank <= 3 && !isHorn(c))).toBe(true);
      expect(letters(7)[0]!.rank).toBe(1);
      expect(letters(6)).toHaveLength(4);
      expect(deal(5, 6, seed).hand.coop!.tasks.filter((t) => t.kind === 'letter')).toHaveLength(3);
      expect(deal(4, 6, seed, { [MH_HARD]: true }).hand.coop!.tasks.filter((t) => t.kind === 'letter')).toHaveLength(5);
    }
  });
});

describe('The Muted Horn: the briefing', () => {
  it('takes claims in turn until every order has a courier, and refuses any other', () => {
    const { def, hand } = deal(4, 4, 3);
    if (hand.phase.kind !== 'briefing') throw new Error('expected the briefing');
    const first = hand.phase.toAct;
    const other = playingSeats(def).find((s) => s !== first)!;
    expect(validateMove(def, hand, { kind: 'claim', seat: other, task: 0 })).toMatchObject({ ok: false, code: 'not-your-turn' });
    expect(validateMove(def, hand, { kind: 'claim', seat: first, task: 9 })).toMatchObject({ ok: false, code: 'illegal-move' });
    expect(validateMove(def, hand, { kind: 'play', seat: first, card: hand.hands[first][0]! }).ok).toBe(false);
    const next = applyMove(def, hand, { kind: 'claim', seat: first, task: 1 });
    expect(next.coop!.tasks[1]).toMatchObject({ owner: first, status: 'open' });
    expect(validateMove(def, next, { kind: 'claim', seat: actorOf(next).seat, task: 1 }).ok).toBe(false);
    const done = atSignals(def, hand);
    expect(done.coop!.tasks.every((t) => t.owner !== null)).toBe(true);
  });

  it('keeps a courier who lies low free of every other order, whatever is claimed', () => {
    for (const lot of [15, 16, 18, 20, 21]) {
      for (const n of SIZES) {
        for (let seed = 0; seed < 25; seed++) {
          const { def, hand } = deal(n, lot, seed);
          // Random claims: the rule has to hold by what is legal, not by good sense.
          const briefed = run(def, hand, randomBot, seed, (s) => s.phase.kind !== 'briefing' || s.phase.step === 'signal');
          const tasks = briefed.coop!.tasks;
          expect(tasks.filter((t) => t.claimable).every((t) => t.owner !== null), `lot ${lot} at ${n}, seed ${seed}`).toBe(true);
          for (const low of tasks.filter((t) => t.kind === 'lieLow')) {
            expect(tasks.filter((t) => t.owner === low.owner)).toHaveLength(1);
          }
        }
      }
    }
  });

  it('has a count named with a number from one to the hand size', () => {
    const { def, hand } = deal(4, 17, 5);
    const seat = actorOf(hand).seat;
    const count = hand.coop!.tasks.findIndex((t) => t.kind === 'count');
    const values = def.coop!.claims(hand, seat).filter((c) => c.task === count).map((c) => c.value);
    expect(values).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(validateMove(def, hand, { kind: 'claim', seat, task: count }).ok).toBe(false);
    expect(validateMove(def, hand, { kind: 'claim', seat, task: count, value: 0 }).ok).toBe(false);
    expect(applyMove(def, hand, { kind: 'claim', seat, task: count, value: 3 }).coop!.tasks[count]).toMatchObject({ owner: seat, value: 3 });
  });
});

describe('The Muted Horn: postcards', () => {
  it('marks the card shown as the highest, lowest, only or a middle card of its suit, and never shows a Horn', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { def, hand } = deal(4, 2, seed);
      let s = atSignals(def, hand);
      if (s.phase.kind !== 'briefing') throw new Error('expected the postcard round');
      const seat = s.phase.toAct;
      const mine = s.hands[seat];
      const horn = mine.find(isHorn);
      if (horn) expect(validateMove(def, s, { kind: 'signal', seat, card: horn }).ok).toBe(false);
      const card = mine.find((c) => !isHorn(c))!;
      const suit = mine.filter((c) => c.suit === card.suit).map((c) => c.rank);
      const want = suit.length === 1 ? 'only' : card.rank === Math.max(...suit) ? 'highest' : card.rank === Math.min(...suit) ? 'lowest' : 'middle';
      expect(signalTag(mine, card, STANDARD_RANKING, s.trump.suit)).toBe(want);
      s = applyMove(def, s, { kind: 'signal', seat, card });
      expect(s.coop!.signals[seat]).toEqual([{ card, tag: want, played: 0 }]);
      expect(s.coop!.signalsLeft[seat]).toBe(0);
      // The card stays in the hand, and one postcard is all there is.
      expect(s.hands[seat].some((c) => c.id === card.id)).toBe(true);
      expect(def.coop!.signalable(s, seat).some((c) => c.id === card.id)).toBe(false);
    }
  });

  it('lets a held postcard go later, on the courier’s own turn before it plays', () => {
    const { def, hand } = deal(4, 2, 7);
    let s = atSignals(def, hand);
    while (s.phase.kind === 'briefing') s = applyMove(def, s, { kind: 'signal', seat: s.phase.toAct, card: null });
    if (s.phase.kind !== 'playing') throw new Error('expected play');
    const leader = s.phase.currentPlayer;
    const waiting = playingSeats(def).find((x) => x !== leader)!;
    const show = (seat: SeatIndex): Card => s.hands[seat].find((c) => !isHorn(c))!;
    expect(validateMove(def, s, { kind: 'signal', seat: waiting, card: show(waiting) })).toMatchObject({ ok: false, code: 'not-your-turn' });
    expect(validateMove(def, s, { kind: 'signal', seat: leader, card: null }).ok).toBe(false);
    const sent = applyMove(def, s, { kind: 'signal', seat: leader, card: show(leader) });
    expect(sent.phase).toMatchObject({ kind: 'playing', currentPlayer: leader });
    expect(sent.coop!.signals[leader]).toHaveLength(1);
    expect(validateMove(def, sent, { kind: 'signal', seat: leader, card: sent.hands[leader].filter((c) => !isHorn(c))[1]! }).ok).toBe(false);
  });

  it('changes with the lot: the count, the card alone, a shared few, none at all', () => {
    const rule = (lot: number): { def: GameDef; s: HandState } => {
      const { def, hand } = deal(4, lot, 4);
      return { def, s: atSignals(def, hand) };
    };
    const send = (def: GameDef, s: HandState): HandState => {
      const seat = actorOf(s).seat;
      return applyMove(def, s, { kind: 'signal', seat, card: s.hands[seat].find((c) => !isHorn(c))! });
    };
    // The count (lot 9): how many of the suit, in place of the mark.
    const counted = rule(9);
    const seat = actorOf(counted.s).seat;
    const sig = send(counted.def, counted.s).coop!.signals[seat][0]!;
    expect(sig.tag).toBeUndefined();
    expect(sig.count).toBe(counted.s.hands[seat].filter((c) => c.suit === sig.card.suit).length);
    // The card alone (lot 4).
    const bare = rule(4);
    expect(send(bare.def, bare.s).coop!.signals[actorOf(bare.s).seat][0]).toEqual({ card: expect.anything() as Card, played: 0 });
    // Two for the table (lot 7): after the second, the round is over.
    const shared = rule(7);
    expect(shared.s.coop!.signalPool).toBe(2);
    const afterTwo = send(shared.def, send(shared.def, shared.s));
    expect(afterTwo.coop!.signalPool).toBe(0);
    expect(afterTwo.phase.kind).toBe('playing');
    // None (lot 19): the briefing goes from the claims straight to the lead.
    expect(rule(19).s.phase.kind).toBe('playing');
    // Beginner: two each. Expert: two for the table.
    expect(deal(4, 2, 1, { [MH_EASY]: true }).hand.coop!.signalsLeft).toEqual([2, 2, 2, 2]);
    expect(deal(4, 2, 1, { [MH_HARD]: true }).hand.coop!.signalPool).toBe(2);
    // The lot says so, for the table to read out.
    expect(counted.def.coop!.brief!(counted.s).join(' ')).toMatch(/how many cards of its suit/);
    expect(mutedHornWith(4).coop!.brief!(rule(19).s).join(' ')).toMatch(/No postcards tonight/);
  });

  it('gives about half the lots a postcard rule of their own', () => {
    const changed = LOTS.filter((l) => l.postcards !== undefined).length;
    expect(changed).toBeGreaterThanOrEqual(Math.floor(LOTS.length / 3));
    expect(changed).toBeLessThan(LOTS.length);
    expect(LOTS.map((l) => l.lot)).toEqual(LOTS.map((_, i) => i + 1));
    expect(new Set(LOTS.map((l) => l.name)).size).toBe(LAST_LOT);
  });
});

// ─── The judging, on tricks written out by hand ─────────────────────────────

const card = (suit: Card['suit'], rank: number): Card => ({ id: `${suit}-${rank}`, suit, rank }) as Card;
const A = card('clubs', 5);
const B = card('hearts', 7);
const C = card('spades', 2);
const filler = (n: number): Card => card('diamonds', n);

/** A trick that `winner` takes, holding `cards` (played by seat 0 onward). */
const trick = (winner: SeatIndex, ...cards: Card[]): CompletedTrick => ({
  plays: [0, 1, 2, 3].map((seat) => ({ seat: seat as SeatIndex, card: cards[seat] ?? filler(seat + 1) })),
  leadSuit: 'diamonds',
  trumpSuit: 'horn',
  winner,
});
/** A trick won by `winner` with its own card `c`. */
const wonWith = (winner: SeatIndex, c: Card): CompletedTrick => {
  const cards = [filler(1), filler(2), filler(3), filler(4)];
  cards[winner] = c;
  return trick(winner, ...cards);
};

const order = (kind: string, extra: Partial<Task> = {}): Task => ({ kind, owner: null, claimable: true, status: 'open', ...extra });

function judged(tasks: readonly Task[], tricks: readonly CompletedTrick[], cardsLeft = 5): ReturnType<typeof judgeOrders> {
  const { hand } = deal(4, 1, 1);
  const hands = hand.hands.map((h) => h.slice(0, cardsLeft)) as unknown as HandState['hands'];
  const state: HandState = {
    ...hand,
    hands,
    completedTricks: tricks,
    phase: { kind: 'playing', currentPlayer: 0, trick: { plays: [], leadSuit: null, trumpSuit: 'horn' } } as unknown as HandState['phase'],
    coop: { ...hand.coop!, tasks },
  };
  return judgeOrders(state);
}
const statuses = (r: ReturnType<typeof judgeOrders>): string[] => r.tasks.map((t) => t.status);

describe('The Muted Horn: judging the orders', () => {
  it('delivers a letter when its owner takes the trick it falls in, whoever played it', () => {
    const tasks = [order('letter', { card: A, owner: 2 })];
    expect(judged(tasks, [])).toMatchObject({ result: 'open' });
    expect(judged(tasks, [trick(2, A)])).toMatchObject({ result: 'won', tasks: [{ status: 'done', settledAt: 0 }] });
    expect(judged(tasks, [trick(1, filler(9)), trick(3, A)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed', settledAt: 1 }] });
  });

  it('holds a First to be first and a Last to be last, and lets one trick carry two', () => {
    const tasks = [order('letter', { card: A, owner: 0, mark: 'first' }), order('letter', { card: B, owner: 1 }), order('letter', { card: C, owner: 1, mark: 'last' })];
    expect(statuses(judged(tasks, [trick(0, A), trick(1, B), trick(1, C)]))).toEqual(['done', 'done', 'done']);
    // B before the First: the First is broken at once, while still undelivered.
    expect(judged(tasks, [trick(1, filler(9), B)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed' }, { status: 'done' }, { status: 'open' }] });
    // The Last before B.
    expect(statuses(judged(tasks, [trick(0, A), trick(1, C)]))).toEqual(['done', 'open', 'failed']);
    // The Last and B in the same trick: nothing came after it.
    expect(judged(tasks, [trick(0, A), trick(1, filler(9), B, C)]).result).toBe('won');
  });

  it('holds numbered letters to their order among themselves only', () => {
    const tasks = [order('letter', { card: A, owner: 0, mark: 1 }), order('letter', { card: B, owner: 1, mark: 2 }), order('letter', { card: C, owner: 2 })];
    expect(judged(tasks, [trick(2, C), trick(0, A), trick(1, B)]).result).toBe('won');
    expect(judged(tasks, [trick(1, filler(9), B)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed' }, { status: 'done' }, { status: 'open' }] });
  });

  it('fails a courier lying low on their first trick, and clears them only when the cards are out', () => {
    const tasks = [order('lieLow', { owner: 3 })];
    expect(judged(tasks, [trick(0), trick(1)]).result).toBe('open');
    expect(judged(tasks, [trick(0), trick(3)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed', settledAt: 1 }] });
    expect(judged(tasks, [trick(0), trick(1)], 0).result).toBe('won');
  });

  it('holds a count to exactly its number', () => {
    const tasks = [order('count', { owner: 1, value: 2 })];
    expect(judged(tasks, [trick(1), trick(1)]).result).toBe('open');
    expect(judged(tasks, [trick(1), trick(1), trick(1)]).result).toBe('lost');
    // One trick left and two still needed.
    expect(judged(tasks, [trick(0)], 1).result).toBe('lost');
    expect(judged(tasks, [trick(1), trick(0), trick(1)], 0).result).toBe('won');
  });

  it('asks a hand delivery to win its own trick', () => {
    const tasks = [order('handDelivery', { card: B, claimable: false })];
    expect(judged(tasks, [wonWith(2, B)]).result).toBe('won');
    expect(judged(tasks, [trick(0, filler(9), B)]).result).toBe('lost');
  });

  it('asks the small change of the table: some trick to an Ace or a 2 of a suit, never a Horn', () => {
    const tasks = [order('smallChange', { claimable: false })];
    // The stand-in tricks are won by small diamonds, so these name a winner above a 2.
    expect(judged(tasks, [wonWith(3, filler(9))]).result).toBe('open');
    expect(judged(tasks, [wonWith(2, C)])).toMatchObject({ result: 'won', tasks: [{ status: 'done', settledAt: 0 }] });
    expect(judged(tasks, [wonWith(2, card('horn', 1))]).result).toBe('open');
    expect(judged(tasks, [wonWith(3, filler(9)), wonWith(2, filler(8))], 0).result).toBe('lost');
  });

  it('holds the first trick and the last to their couriers, and plays the hand out for the last', () => {
    const first = [order('firstTrick', { owner: 1 })];
    expect(judged(first, []).result).toBe('open');
    expect(judged(first, [trick(1)]).result).toBe('won');
    expect(judged(first, [trick(0), trick(1)])).toMatchObject({ result: 'lost', tasks: [{ settledAt: 0 }] });
    const tail = [order('letter', { card: A, owner: 0 }), order('tail', { owner: 2 })];
    // The letter is in, but the hand goes on to the last card.
    expect(judged(tail, [trick(0, A), trick(2)]).result).toBe('open');
    expect(judged(tail, [trick(0, A), trick(2)], 0).result).toBe('won');
    expect(judged(tail, [trick(0, A), trick(2), trick(1)], 0).result).toBe('lost');
  });

  it('keeps a rule of the night for as long as the hand lasts, and counts it kept when the rest is done', () => {
    const quiet = [order('letter', { card: A, owner: 0 }), order('quietHorns', { claimable: false })];
    expect(statuses(judged(quiet, [trick(1)]))).toEqual(['open', 'open']);
    expect(judged(quiet, [trick(1), trick(0, A)])).toMatchObject({ result: 'won', tasks: [{ status: 'done' }, { status: 'done' }] });
    expect(judged(quiet, [wonWith(3, card('horn', 2))])).toMatchObject({ result: 'lost', tasks: [{ status: 'open' }, { status: 'failed', settledAt: 0 }] });
    // A Horn that is played and loses to a higher Horn still means a Horn won.
    const running = [order('letter', { card: A, owner: 0 }), order('noRepeat', { claimable: false })];
    expect(judged(running, [trick(1), trick(2), trick(1)]).result).toBe('open');
    expect(judged(running, [trick(1), trick(1)])).toMatchObject({ result: 'lost', tasks: [{ status: 'open' }, { status: 'failed', settledAt: 1 }] });
    expect(judged(running, [trick(1), trick(0, A)]).result).toBe('won');
    // Alone, a rule of the night is kept by reaching the last card.
    expect(judged([order('noRepeat', { claimable: false })], [trick(1), trick(2)], 0).result).toBe('won');
  });

  it('deals the later lots what they name: table orders unclaimed, Horn I by hand, letters blind with a courier left free to lie low', () => {
    for (const n of SIZES) {
      for (let seed = 0; seed < 8; seed++) {
        const tasksOf = (lot: number) => deal(n, lot, seed).hand.coop!.tasks;
        expect(tasksOf(24).filter((t) => t.kind === 'smallChange')).toMatchObject([{ owner: null, claimable: false }]);
        expect(tasksOf(36).filter((t) => t.kind === 'quietHorns')).toMatchObject([{ owner: null, claimable: false }]);
        expect(tasksOf(38).filter((t) => t.kind === 'noRepeat')).toHaveLength(1);
        expect(tasksOf(37).filter((t) => t.kind === 'firstTrick')).toMatchObject([{ owner: null, claimable: true }]);
        expect(tasksOf(40).map((t) => t.kind)).toContain('tail');
        expect(tasksOf(39).find((t) => t.kind === 'handDelivery')?.card).toMatchObject({ suit: 'horn', rank: 1 });
        // A lot may ask something else of a table of three or five: Relay drops its count at three.
        expect(tasksOf(41).some((t) => t.kind === 'count')).toBe(n !== 3);
        expect(tasksOf(41).filter((t) => t.kind === 'noRepeat')).toHaveLength(1);
        const blind = tasksOf(44);
        const letters = blind.filter((t) => t.kind === 'letter');
        expect(letters.every((t) => t.owner !== null && !t.claimable)).toBe(true);
        const free = playingSeats(mutedHornWith(n)).filter((s) => !letters.some((t) => t.owner === s));
        expect(free.length).toBeGreaterThanOrEqual(1);
        // Nothing to claim but the lie low, and a free courier is there to take it.
        const { def, hand } = deal(n, 44, seed);
        const played = atPlay(def, hand, seed);
        expect(played.coop!.tasks.find((t) => t.kind === 'lieLow')?.owner).not.toBeNull();
      }
    }
  });

  it('a lot of blind letters and no other order goes straight past the claim step', () => {
    const { hand } = deal(4, 30, 3);
    expect(hand.phase).toMatchObject({ kind: 'briefing', step: 'signal' });
  });

  it('every lot of the campaign plays to an end at every table size, with legal moves throughout', () => {
    for (const n of SIZES) {
      for (let lot = 22; lot <= LAST_LOT; lot++) {
        const { def, hand } = deal(n, lot, lot * 7 + n);
        const end = run(def, hand, tacticianBot, lot);
        expect(end.coop!.result, `lot ${lot} at ${n}`).not.toBe('open');
      }
    }
  });

  it('stops the hand the moment the lot is settled', () => {
    let early = 0;
    for (let seed = 0; seed < 30; seed++) {
      const { def, hand } = deal(4, 2, seed);
      const end = run(def, hand, tacticianBot, seed);
      expect(end.coop!.result).not.toBe('open');
      if (end.completedTricks.length < 10) early++;
      // The last trick is the one that settled it: no order was settled before a trick that is not there.
      const settled = end.coop!.tasks.map((t) => t.settledAt ?? -1);
      expect(Math.max(...settled)).toBeLessThanOrEqual(end.completedTricks.length - 1);
      const scores = def.scoring(end).handScores;
      expect(playingSeats(def).map((s) => scores[s])).toEqual(playingSeats(def).map(() => (end.coop!.result === 'won' ? 1 : 0)));
    }
    expect(early).toBeGreaterThan(20);
  });
});

describe('The Muted Horn: the sitting', () => {
  it('deals a lost lot again and moves on from a cleared one, until the sitting is won', () => {
    const def = mutedHornWith(4);
    let match = makeMatch(def, { targetScore: 2, aux: mutedHornStart(3) });
    const ended = (result: 'won' | 'lost'): HandState => {
      const hand = dealHand(def, match, mulberry32(9));
      const scoring = { kind: 'scoring', result: def.scoring({ ...hand, coop: { ...hand.coop!, result } }) } as unknown as HandState['phase'];
      return { ...hand, coop: { ...hand.coop!, result }, phase: scoring };
    };
    match = finalizeHand(def, ended('lost'), match);
    expect(mutedHornAux(match.aux)).toMatchObject({ lot: 3, attempts: 1, cleared: [] });
    expect(match.winners).toBeNull();
    match = finalizeHand(def, ended('won'), match);
    expect(mutedHornAux(match.aux)).toMatchObject({ lot: 4, attempts: 0, cleared: [{ lot: 3, attempts: 2 }] });
    expect(match.winners).toBeNull();
    expect(dealHand(def, match, mulberry32(10)).coop!.stage).toBe(4);
    match = finalizeHand(def, ended('won'), match);
    expect(match.winners).toEqual([0, 1, 2, 3]);
    expect(match.cumulativeScores).toEqual([2, 2, 2, 2]);
  });
});

describe('The Muted Horn: the wire', () => {
  it('shows every seat the orders and the postcards, and no hand but its own', () => {
    const { def, hand } = deal(4, 4, 6);
    const s = atPlay(def, hand);
    expect(s.coop!.signals.flat().length).toBeGreaterThan(0);
    const shown = new Set(s.coop!.signals.flat().map((x) => x.card.id));
    const named = new Set(s.coop!.tasks.flatMap((t) => (t.card ? [t.card.id] : [])));
    for (const seat of playingSeats(def)) {
      const view = projectHandFor(s, seat);
      expect(view.coop).toEqual(s.coop);
      const text = JSON.stringify(view);
      for (const other of playingSeats(def)) {
        if (other === seat) continue;
        for (const c of s.hands[other]) if (!shown.has(c.id) && !named.has(c.id)) expect(text.includes(`"${c.id}"`), `${c.id} of seat ${other} reached seat ${seat}`).toBe(false);
      }
      const rebuilt = reconstructStateFromPlayerView(view);
      expect(rebuilt.coop).toEqual(s.coop);
      expect(rebuilt.hands[seat]).toEqual(s.hands[seat]);
    }
    expect(projectForSpectator(s).coop).toEqual(s.coop);
    // The briefing reaches the wire as its own phase.
    expect(projectHandFor(hand, 0).phase).toMatchObject({ kind: 'briefing', step: 'claim' });
    expect(reconstructStateFromPlayerView(projectHandFor(hand, 0)).phase).toEqual(hand.phase);
  });

  it('parses a claim and a signal, and refuses malformed ones', () => {
    const msg = (move: unknown): unknown => ({ kind: 'move', playerId: 'p1', seq: 0, basedOnStateVersion: 0, move });
    expect(parseClientMessage(msg({ kind: 'claim', seat: 1, task: 2 })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'claim', seat: 1, task: 2, value: 3 })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'claim', seat: 1, task: -1 })).ok).toBe(false);
    expect(parseClientMessage(msg({ kind: 'claim', seat: 1 })).ok).toBe(false);
    expect(parseClientMessage(msg({ kind: 'signal', seat: 0, card: null })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'signal', seat: 0, card: { id: 'horn-4', suit: 'horn', rank: 4 } })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'signal', seat: 0 })).ok).toBe(false);
  });
});

describe('The Muted Horn: what a postcard tells a search', () => {
  it('deals the unseen cards so that every postcard stays true', () => {
    for (let seed = 0; seed < 12; seed++) {
      const { def, hand } = deal(4, 3, seed);
      const s = atPlay(def, hand, seed);
      const viewer = playingSeats(def)[seed % 4]!;
      const rebuilt = reconstructStateFromPlayerView(projectHandFor(s, viewer));
      for (let i = 0; i < 8; i++) {
        const world = determinize(def, rebuilt, viewer, mulberry32(100 + i));
        expect(world.hands[viewer]).toEqual(s.hands[viewer]);
        s.coop!.signals.forEach((sent, seat) => {
          for (const sig of sent) {
            const suit = world.hands[seat as SeatIndex].filter((c) => c.suit === sig.card.suit).map((c) => c.rank);
            expect(suit, `seat ${seat} keeps its shown card`).toContain(sig.card.rank);
            if (sig.tag === 'only') expect(suit).toHaveLength(1);
            if (sig.tag === 'highest') expect(Math.max(...suit)).toBe(sig.card.rank);
            if (sig.tag === 'lowest') expect(Math.min(...suit)).toBe(sig.card.rank);
          }
        });
      }
    }
  });
});

describe('The Muted Horn: the bots', () => {
  it.each(SIZES)('play every lot legally at a table of %i, by rule and at random', (n) => {
    for (const spec of LOTS) {
      for (const bot of [tacticianBot, randomBot]) {
        const { def, hand } = deal(n, spec.lot, spec.lot * 7 + n);
        expect(run(def, hand, bot, spec.lot).phase.kind).toBe('scoring');
      }
    }
  });

  it('always has a legal fallback in the briefing', () => {
    const { def, hand } = deal(4, 20, 2);
    let s = hand;
    for (let guard = 0; s.phase.kind === 'briefing' && guard < 60; guard++) {
      const move = fallbackMove(def, s, actorOf(s).seat);
      if (!move) throw new Error('no fallback');
      s = applyMove(def, s, move);
    }
    expect(s.phase.kind).toBe('playing');
  });

  it('claims by the hand: the Horn IV never lies low, a high letter goes to its holder', () => {
    for (let seed = 0; seed < 40; seed++) {
      const { def, hand } = deal(4, 15, seed);
      const done = atSignals(def, hand);
      const low = done.coop!.tasks.find((t) => t.kind === 'lieLow')!;
      expect(done.hands[low.owner!].some((c) => c.id === POSTMASTER_CARD_ID), `seed ${seed}`).toBe(false);
    }
    const { def, hand } = deal(4, 3, 2);
    const seat = actorOf(hand).seat;
    const claim = ordersClaim(def, hand, seat)!;
    expect(def.coop!.claims(hand, seat)).toContainEqual(claim);
  });

  it('the rules clear the first circuit far more often than chance, and the search more often than the rules', () => {
    const cleared = (bot: BotStrategy, lots: readonly number[], deals: number): number => {
      let won = 0;
      for (const lot of lots) {
        for (let d = 0; d < deals; d++) {
          const { def, hand } = deal(4, lot, lot * 1009 + d);
          if (run(def, hand, bot, d).coop!.result === 'won') won++;
        }
      }
      return won;
    };
    // Measured 2026-12-14 on these 140 deals (lots 1 to 7, 20 each): random 9, the rules 68.
    const random = cleared(randomBot, [1, 2, 3, 4, 5, 6, 7], 20);
    const rules = cleared(tacticianBot, [1, 2, 3, 4, 5, 6, 7], 20);
    expect(random).toBeLessThan(25);
    expect(rules).toBeGreaterThan(50);
    // Measured on these 24 deals (lots 2 and 6, 12 each): the rules 10, the search 19.
    const few = cleared(tacticianBot, [2, 6], 12);
    const searched = cleared(forecasterBot, [2, 6], 12);
    expect(searched).toBeGreaterThan(few);
    // The search asks the solver about each deal it imagines (mutedHornSolver.ts): about half a second a hand.
  }, budget(60_000));
});
