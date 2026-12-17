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
import { MH_EASY, MH_HARD, RELIEF_AFTER, mutedHornAux, mutedHornStart, mutedHornWith } from '../src/games/mutedHorn.js';
import { LAST_LOT, LOTS } from '../src/games/mutedHornLots.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { POSTMASTER_CARD_ID, isHorn, judgeOrders, plainMarks } from '../src/modules/mutedHorn.js';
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

/** A lot by its name: the campaign is retuned from time to time, and the numbers move. */
const lotNamed = (name: string): number => {
  const spec = LOTS.find((l) => l.name === name);
  if (!spec) throw new Error(`no lot named ${name}`);
  return spec.lot;
};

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
      expect(letters(lotNamed('Registered mail')).every((c) => c.rank >= 7 && !isHorn(c))).toBe(true);
      expect(letters(lotNamed('Return to sender')).every((c) => c.rank <= 3 && !isHorn(c))).toBe(true);
      expect(letters(lotNamed('Inspection day'))[0]!.rank).toBe(1);
      // A lot may carry another number of letters at three or five, and the Expert level adds one.
      const sized = LOTS.find((l) => l.lettersAt !== undefined && !l.blind)!;
      expect(letters(sized.lot)).toHaveLength(sized.letters);
      for (const n of [3, 5] as const) {
        expect(deal(n, sized.lot, seed).hand.coop!.tasks.filter((t) => t.kind === 'letter')).toHaveLength(sized.lettersAt![n] ?? sized.letters);
      }
      expect(deal(4, sized.lot, seed, { [MH_HARD]: true }).hand.coop!.tasks.filter((t) => t.kind === 'letter')).toHaveLength(sized.letters + 1);
    }
  });
});

describe('The Muted Horn: marks in their plain form', () => {
  it('deals marks that leave the letters one order as that order, and leaves the rest alone', () => {
    // Three letters: a First and a Last force the middle one; so do No. 1, No. 2 and a Last.
    expect(plainMarks(['first', 'last', undefined])).toEqual([1, 3, 2]);
    expect(plainMarks([1, 2, 'last'])).toEqual([1, 2, 3]);
    expect(plainMarks(['first', 1, 2])).toEqual([1, 2, 3]);
    expect(plainMarks([1, 2, 3])).toEqual([1, 2, 3]);
    // Two letters: a First, a Last and No. 1, No. 2 are all one before the other.
    expect(plainMarks(['first', undefined])).toEqual(['first', undefined]);
    expect(plainMarks(['last', undefined])).toEqual([undefined, 'first']);
    expect(plainMarks([1, 2])).toEqual(['first', undefined]);
    expect(plainMarks(['first', 'last'])).toEqual(['first', undefined]);
    // One letter has no order to keep.
    expect(plainMarks(['first'])).toEqual([undefined]);
    // A choice left open is left as written.
    expect(plainMarks(['first', undefined, undefined])).toEqual(['first', undefined, undefined]);
    expect(plainMarks([1, 2, undefined])).toEqual([1, 2, undefined]);
    expect(plainMarks(['first', 'last', undefined, undefined])).toEqual(['first', 'last', undefined, undefined]);
    expect(plainMarks([undefined, undefined])).toEqual([undefined, undefined]);
  });

  it('never sets a postmark beside a turned-up letter or a bundle, which the marks do not count', () => {
    // "Before any other letter" is judged among the letters dealt face up. A lot that mixed the two would say
    // more than it asks (a turned-up letter delivered ahead of a First does not break it).
    for (const seats of [3, 4, 5] as const) {
      for (const spec of LOTS) {
        const tasks = deal(seats, spec.lot, 1).hand.coop!.tasks;
        const marked = tasks.some((t) => t.mark !== undefined);
        const loose = tasks.some((t) => t.kind === 'turnedUp' || t.kind === 'bundle');
        expect(marked && loose, `lot ${spec.lot} at ${seats}`).toBe(false);
      }
    }
  });

  it('names the last lot once', () => {
    expect(mutedHornWith(4).coop!.brief!(deal(4, LAST_LOT, 1).hand)[0]).toBe('Lot 49');
    expect(mutedHornWith(4).coop!.brief!(deal(4, 1, 1).hand)[0]).toBe('Lot 1: The short walk');
  });

  it('gives no two lots of a circuit the same orders at any table size', () => {
    const shape = (lot: number, seats: 3 | 4 | 5): string => {
      const tasks = deal(seats, lot, 1).hand.coop!.tasks;
      const spec = LOTS[lot - 1]!;
      return JSON.stringify([tasks.map((t) => `${t.kind}:${String(t.mark ?? '')}`).sort(), spec.ranks ?? '', spec.whistle ?? '', spec.blind ?? '', spec.postcards ?? '']);
    };
    for (const seats of [3, 4, 5] as const) {
      for (let c = 0; c < 7; c++) {
        const shapes = [1, 2, 3, 4, 5, 6, 7].map((k) => shape(c * 7 + k, seats));
        expect(new Set(shapes).size, `circuit ${c + 1} at ${seats}`).toBe(7);
      }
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
    for (const lot of LOTS.filter((l) => l.extras?.includes('lieLow') && !l.blind).map((l) => l.lot)) {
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
    const { def, hand } = deal(4, lotNamed('The quota'), 5);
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
    // The count: how many of the suit, in place of the mark.
    const counted = rule(lotNamed('General delivery'));
    const seat = actorOf(counted.s).seat;
    const sig = send(counted.def, counted.s).coop!.signals[seat][0]!;
    expect(sig.tag).toBeUndefined();
    expect(sig.count).toBe(counted.s.hands[seat].filter((c) => c.suit === sig.card.suit).length);
    // The card alone.
    const bare = rule(lotNamed('Carbon copies'));
    expect(send(bare.def, bare.s).coop!.signals[actorOf(bare.s).seat][0]).toEqual({ card: expect.anything() as Card, played: 0 });
    // Two for the table: after the second, the round is over.
    const shared = rule(lotNamed('The lookout'));
    expect(shared.s.coop!.signalPool).toBe(2);
    const afterTwo = send(shared.def, send(shared.def, shared.s));
    expect(afterTwo.coop!.signalPool).toBe(0);
    expect(afterTwo.phase.kind).toBe('playing');
    // None: the briefing goes from the claims straight to the lead.
    const silent = lotNamed('Radio silence');
    expect(rule(silent).s.phase.kind).toBe('playing');
    // Beginner: two each. Expert: two for the table.
    expect(deal(4, 2, 1, { [MH_EASY]: true }).hand.coop!.signalsLeft).toEqual([2, 2, 2, 2]);
    expect(deal(4, 2, 1, { [MH_HARD]: true }).hand.coop!.signalPool).toBe(2);
    // The lot says so, for the table to read out.
    expect(counted.def.coop!.brief!(counted.s).join(' ')).toMatch(/how many of that suit you hold/);
    expect(mutedHornWith(4).coop!.brief!(rule(silent).s).join(' ')).toMatch(/No postcards this lot/);
  });

  it('deals a lot that has failed three times with more postcards, says why, and stops when it clears', () => {
    const def = mutedHornWith(4);
    const dealt = (lot: number, attempts: number, houseRules: Readonly<Record<string, boolean>> = {}): HandState =>
      dealHand(def, makeMatch(def, { aux: { ...mutedHornStart(lot), attempts }, houseRules }), mulberry32(4));
    // Two failures change nothing.
    const before = dealt(2, RELIEF_AFTER - 1);
    expect(before.coop!.signalsLeft).toEqual([1, 1, 1, 1]);
    expect(before.coop!.relief).toBeUndefined();
    // Three: one more each, at every level.
    const eased = dealt(2, RELIEF_AFTER);
    expect(eased.coop!.signalsLeft).toEqual([2, 2, 2, 2]);
    expect(eased.coop!.signalPool).toBeUndefined();
    expect(def.coop!.brief!(eased).join(' ')).toMatch(/Three deals of this lot have failed, so now each player may send two postcards/);
    expect(dealt(2, RELIEF_AFTER, { [MH_EASY]: true }).coop!.signalsLeft).toEqual([3, 3, 3, 3]);
    expect(dealt(2, RELIEF_AFTER, { [MH_HARD]: true }).coop!.signalPool).toBe(4);
    // A shared pool has two more; a silent lot has one for the table.
    const pooled = dealt(lotNamed('The lookout'), RELIEF_AFTER);
    expect(pooled.coop!.signalPool).toBe(4);
    expect(pooled.coop!.signalsLeft).toEqual([2, 2, 2, 2]);
    const silent = dealt(lotNamed('Radio silence'), RELIEF_AFTER);
    expect(silent.coop!.signalPool).toBe(1);
    expect(silent.coop!.signalsLeft).toEqual([1, 1, 1, 1]);
    expect(def.coop!.brief!(silent).join(' ')).toMatch(/so now the whole table shares one postcard/);
    // The orders are the lot's own: only the postcards change.
    expect(eased.coop!.tasks).toEqual(dealt(2, 0).coop!.tasks);
    // A cleared lot sets the count back, so the next lot starts as usual.
    const won = { ...eased, coop: { ...eased.coop!, result: 'won' as const } };
    const next = def.finalizeMatch!({ aux: { ...mutedHornStart(2), attempts: RELIEF_AFTER }, hand: won, handScores: [1, 1, 1, 1], cumulative: [1, 1, 1, 1], targetScore: 7 });
    expect(mutedHornAux(next.aux)).toMatchObject({ lot: 3, attempts: 0 });
    // The eased hand plays out legally with bots in every chair, and over a few deals some bot sends a second
    // postcard on its turn in the first trick (the round before the lead asks each courier once).
    let seconds = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const start = dealHand(def, makeMatch(def, { aux: { ...mutedHornStart(lotNamed('The estate')), attempts: RELIEF_AFTER } }), mulberry32(seed));
      const end = run(def, start, tacticianBot, seed);
      expect(end.phase.kind).toBe('scoring');
      for (const sent of end.coop!.signals) {
        expect(sent.length).toBeLessThanOrEqual(2);
        // A second postcard went before the courier had played a card.
        if (sent.length === 2) { seconds++; expect(sent[1]!.played).toBe(0); }
      }
    }
    expect(seconds).toBeGreaterThan(0);
    // A hand with one postcard each is as it was: nothing is sent during play.
    const plain = run(def, dealt(lotNamed('The estate'), 0), tacticianBot, 3);
    expect(plain.coop!.signals.every((sent) => sent.length <= 1)).toBe(true);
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

  it('holds a bundle to one trick and one courier', () => {
    const tasks = [order('bundle', { card: A, also: B, owner: 2 })];
    expect(judged(tasks, [trick(2, A, B)]).result).toBe('won');
    expect(judged(tasks, [trick(1, A, B)]).result).toBe('lost');
    // One card of the two falls alone: the string is cut.
    expect(judged(tasks, [trick(2, A)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed', settledAt: 0 }] });
    expect(judged(tasks, [trick(1)]).result).toBe('open');
  });

  it('turns up the first card led in the letter’s suit, and gives that trick to its courier', () => {
    const tasks = [order('turnedUp', { suit: 'diamonds', owner: 1 })];
    expect(judged(tasks, []).tasks[0]!.card).toBeUndefined();
    // The stand-in tricks are led by seat 0 with a diamond.
    expect(judged(tasks, [trick(1)])).toMatchObject({ result: 'won', tasks: [{ status: 'done', card: { suit: 'diamonds', rank: 1 } }] });
    expect(judged(tasks, [trick(3)])).toMatchObject({ result: 'lost', tasks: [{ status: 'failed', settledAt: 0 }] });
    // Another suit led: nothing has turned up yet.
    const clubs = [order('turnedUp', { suit: 'clubs', owner: 1 })];
    expect(judged(clubs, [trick(3)]).result).toBe('open');
    expect(judged(clubs, [trick(1, A)])).toMatchObject({ result: 'won', tasks: [{ card: A }] });
  });

  it('blows the whistle on a letter still out after its trick', () => {
    const tasks = [order('letter', { card: A, owner: 0 }), order('letter', { card: B, owner: 1 }), order('whistle', { value: 2, claimable: false })];
    expect(judged(tasks, [trick(0, A)]).result).toBe('open');
    expect(judged(tasks, [trick(0, A), trick(1, B)])).toMatchObject({ result: 'won', tasks: [{}, {}, { status: 'done', settledAt: 1 }] });
    expect(judged(tasks, [trick(0, A), trick(2)])).toMatchObject({ result: 'lost', tasks: [{}, { status: 'open' }, { status: 'failed', settledAt: 1 }] });
  });

  it('asks Horn I to win a trick that holds a letter', () => {
    const one = card('horn', 1);
    const tasks = [order('letter', { card: A, owner: 2 }), order('hornOne', { card: one, claimable: false })];
    // Seat 2 takes its own letter with Horn I.
    expect(judged(tasks, [trick(2, A, filler(2), one)]).result).toBe('won');
    // Horn I wins a trick with no letter in it.
    expect(judged(tasks, [wonWith(2, one)])).toMatchObject({ result: 'lost', tasks: [{ status: 'open' }, { status: 'failed' }] });
    // The letter goes home without it.
    expect(judged(tasks, [trick(2, A)])).toMatchObject({ result: 'lost', tasks: [{ status: 'done' }, { status: 'failed' }] });
    // Horn I is beaten.
    expect(judged(tasks, [trick(2, A, one, card('horn', 3))]).result).toBe('lost');
  });

  it('asks a dead drop to be thrown away on another suit', () => {
    const tasks = [order('deadDrop', { card: B, claimable: false })];
    // The stand-in tricks are led in diamonds: a heart played to one is thrown away.
    expect(judged(tasks, [trick(0, filler(9), B)]).result).toBe('won');
    expect(judged(tasks, [trick(1, B)]).result).toBe('lost');
    expect(judged(tasks, [trick(0, filler(1), card('diamonds', 8))]).result).toBe('open');
    expect(judged([order('deadDrop', { card: card('diamonds', 8), claimable: false })], [trick(0, filler(1), card('diamonds', 8))]).result).toBe('lost');
  });

  it('holds a split shift to two couriers level on tricks, and not on none', () => {
    const tasks = [order('splitShift', { owner: 0 }), order('splitShift', { owner: 2 })];
    expect(judged(tasks, [trick(0)], 3).result).toBe('open');
    expect(judged(tasks, [trick(0), trick(2), trick(1)], 0).result).toBe('won');
    expect(judged(tasks, [trick(0), trick(0), trick(2)], 0).result).toBe('lost');
    // Two ahead with one trick left.
    expect(judged(tasks, [trick(0), trick(0)], 1).result).toBe('lost');
    expect(judged(tasks, [trick(1), trick(3)], 0).result).toBe('lost');
  });

  it('calls the roll: every courier a trick, while there are tricks enough left', () => {
    const tasks = [order('rollCall', { claimable: false })];
    expect(judged(tasks, [trick(0), trick(1)], 3).result).toBe('open');
    expect(judged(tasks, [trick(0), trick(1), trick(2), trick(3)], 3).result).toBe('won');
    // Two couriers without a trick and one trick left.
    expect(judged(tasks, [trick(0), trick(1)], 1).result).toBe('lost');
  });

  it('keeps the first trick and the last from the Postmaster, unless nobody else can take them', () => {
    for (const n of SIZES) {
      for (let seed = 0; seed < 20; seed++) {
        for (const lot of LOTS.filter((l) => l.extras?.some((e) => e === 'firstTrick' || e === 'tail')).map((l) => l.lot)) {
          const { def, hand } = deal(n, lot, seed);
          const briefed = run(def, hand, randomBot, seed, (s) => s.phase.kind !== 'briefing' || s.phase.step === 'signal');
          const boss = playingSeats(def).find((s) => hand.hands[s].some((c) => c.id === POSTMASTER_CARD_ID))!;
          for (const t of briefed.coop!.tasks.filter((o) => o.kind === 'firstTrick' || o.kind === 'tail')) {
            expect(t.owner, `lot ${lot} at ${n}, seed ${seed}`).not.toBeNull();
            expect(t.owner, `lot ${lot} at ${n}, seed ${seed}`).not.toBe(boss);
          }
        }
      }
    }
  });

  it('deals Horn I’s errand to the courier who holds it, and keeps that courier a letter to carry', () => {
    const lots = LOTS.filter((l) => l.extras?.includes('hornOne')).map((l) => l.lot);
    expect(lots.length).toBeGreaterThan(0);
    for (const n of SIZES) {
      for (const lot of lots) {
        for (let seed = 0; seed < 20; seed++) {
          const { def, hand } = deal(n, lot, seed);
          const errand = hand.coop!.tasks.find((t) => t.kind === 'hornOne')!;
          const at = playingSeats(def).find((s) => hand.hands[s].some((c) => c.suit === 'horn' && c.rank === 1))!;
          expect(errand, `lot ${lot} at ${n}, seed ${seed}`).toMatchObject({ owner: at, held: true, claimable: false });
          // One hand plays one card to a trick: a letter lies somewhere else.
          expect(hand.coop!.tasks.some((t) => t.kind === 'letter' && !hand.hands[at].some((c) => c.id === t.card?.id))).toBe(true);
          const briefed = run(def, hand, randomBot, seed, (s) => s.phase.kind !== 'briefing' || s.phase.step === 'signal');
          expect(briefed.coop!.tasks.some((t) => t.kind === 'letter' && t.owner === at), `lot ${lot} at ${n}, seed ${seed}`).toBe(true);
        }
      }
    }
  });

  it('deals a bundle from two hands, a split shift to two couriers, and a blind lie low to the courier whose best Horn is the least', () => {
    const lotWith = (extra: string, blind = false): number[] => LOTS.filter((l) => l.extras?.some((e) => e === extra) && (!blind || l.blind)).map((l) => l.lot);
    expect(lotWith('bundle').length).toBeGreaterThan(0);
    expect(lotWith('splitShift').length).toBeGreaterThan(0);
    expect(lotWith('lieLow', true).length).toBeGreaterThan(0);
    for (const n of SIZES) {
      for (let seed = 0; seed < 20; seed++) {
        for (const lot of lotWith('bundle')) {
          const { hand } = deal(n, lot, seed);
          const b = hand.coop!.tasks.find((t) => t.kind === 'bundle')!;
          const holder = (c: Card): number => hand.hands.findIndex((h) => h.some((x) => x.id === c.id));
          expect(b.card!.suit).toBe(b.also!.suit);
          expect(holder(b.card!)).not.toBe(holder(b.also!));
        }
        for (const lot of lotWith('splitShift')) {
          const { def, hand } = deal(n, lot, seed);
          const briefed = run(def, hand, randomBot, seed, (s) => s.phase.kind !== 'briefing' || s.phase.step === 'signal');
          const pair = briefed.coop!.tasks.filter((t) => t.kind === 'splitShift');
          expect(pair).toHaveLength(2);
          expect(pair[0]!.owner).not.toBe(pair[1]!.owner);
        }
        for (const lot of lotWith('lieLow', true)) {
          const { def, hand } = deal(n, lot, seed);
          const low = hand.coop!.tasks.find((t) => t.kind === 'lieLow')!;
          expect(low).toMatchObject({ claimable: false });
          // No Horn at all where a courier has none; else the hand whose best Horn is the lowest.
          const best = (s: SeatIndex): number => Math.max(0, ...hand.hands[s].filter(isHorn).map((c) => c.rank));
          expect(best(low.owner!), `lot ${lot} at ${n}, seed ${seed}`).toBe(Math.min(...playingSeats(def).map(best)));
          expect(hand.hands[low.owner!].some((c) => c.id === POSTMASTER_CARD_ID)).toBe(false);
          expect(hand.coop!.tasks.filter((t) => t.owner === low.owner)).toHaveLength(1);
        }
      }
    }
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

  it('deals the later lots what they name: table orders unclaimed, Horn I on its errand, letters blind and a lie low dealt with them', () => {
    const lotWith = (extra: string): number => LOTS.find((l) => l.extras?.some((e) => e === extra))!.lot;
    for (const n of SIZES) {
      for (let seed = 0; seed < 8; seed++) {
        const tasksOf = (lot: number) => deal(n, lot, seed).hand.coop!.tasks;
        for (const kind of ['smallChange', 'quietHorns', 'noRepeat', 'rollCall', 'deadDrop']) {
          expect(tasksOf(lotWith(kind)).filter((t) => t.kind === kind), kind).toMatchObject([{ owner: null, claimable: false }]);
        }
        expect(tasksOf(lotWith('firstTrick')).filter((t) => t.kind === 'firstTrick')).toMatchObject([{ owner: null, claimable: true }]);
        expect(tasksOf(lotWith('tail')).map((t) => t.kind)).toContain('tail');
        expect(tasksOf(lotWith('turnedUp')).find((t) => t.kind === 'turnedUp')).toMatchObject({ owner: null, claimable: true, suit: expect.stringMatching(/clubs|diamonds|hearts|spades/) });
        expect(tasksOf(lotWith('hornOne')).find((t) => t.kind === 'hornOne')?.card).toMatchObject({ suit: 'horn', rank: 1 });
        const whistled = LOTS.find((l) => l.whistle !== undefined)!;
        expect(tasksOf(whistled.lot).filter((t) => t.kind === 'whistle')).toMatchObject([{ owner: null, claimable: false, value: (n === 4 ? undefined : whistled.whistleAt?.[n as 3 | 5]) ?? whistled.whistle }]);
        // A lot may ask something else of a table of three or five.
        const sized = LOTS.find((l) => l.extrasAt !== undefined);
        if (sized) expect(tasksOf(sized.lot).filter((t) => !['letter', 'whistle'].includes(t.kind)).length).toBe(((n === 4 ? undefined : sized.extrasAt?.[n as 3 | 5]) ?? sized.extras ?? []).length);
        const blindLot = LOTS.find((l) => l.blind && l.extras?.includes('lieLow'))!.lot;
        const blind = tasksOf(blindLot);
        const letters = blind.filter((t) => t.kind === 'letter');
        expect(letters.every((t) => t.owner !== null && !t.claimable)).toBe(true);
        // Nothing is left to claim: the lie low came with the deal.
        expect(blind.find((t) => t.kind === 'lieLow')?.owner).not.toBeNull();
        expect(letters.some((t) => t.owner === blind.find((o) => o.kind === 'lieLow')!.owner)).toBe(false);
      }
    }
  });

  it('a lot of blind letters and no other order goes straight past the claim step', () => {
    const { hand } = deal(4, LOTS.find((l) => l.blind && !l.extras && l.whistle === undefined)!.lot, 3);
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
  it('seats Horn I with the courier its errand was dealt to', () => {
    const lot = LOTS.find((l) => l.extras?.includes('hornOne'))!.lot;
    for (let seed = 0; seed < 12; seed++) {
      const { def, hand } = deal(4, lot, seed);
      const at = hand.coop!.tasks.find((t) => t.kind === 'hornOne')!.owner!;
      const viewer = playingSeats(def).find((s) => s !== at)!;
      const rebuilt = reconstructStateFromPlayerView(projectHandFor(hand, viewer));
      for (let i = 0; i < 6; i++) {
        const world = determinize(def, rebuilt, viewer, mulberry32(200 + i));
        expect(world.hands[at].some((c) => c.suit === 'horn' && c.rank === 1)).toBe(true);
      }
    }
  });


  it('deals the unseen cards so that every postcard stays true', () => {
    for (let seed = 0; seed < 12; seed++) {
      const { def, hand } = deal(4, lotNamed('Registered mail'), seed);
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
      const { def, hand } = deal(4, lotNamed('Followed'), seed);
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
