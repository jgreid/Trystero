// Euchre (ROADMAP 6): the trump-selection phase through the engine (order up,
// the dealer's pick-up and discard, the turn-down, naming, stick the dealer),
// the bowers through the follow-suit rule, the 1 / 2 / euchred scoring, the
// bots' calls, and the wire round trip of the new phase and move.

import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex, TrumpCall } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { InvalidMoveError } from '../src/core/types.js';
import { chooseMoveForPhase, fallbackMove } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { euchre } from '../src/games/index.js';
import { EUCHRE_PARTNERS, euchreOutcome, euchrePayoff, composeScoring } from '../src/modules/scoring.js';
import { BOWER_RANKING, isLeftBower, isRightBower, trumpCountIf } from '../src/modules/bowers.js';
import { fallbackTrumpCall, legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { randomBot, tacticianBot, forecasterBot } from '../src/bots/index.js';
import { tacticianTrumpCall } from '../src/bots/tactician.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView, reconstructStateFromSpectatorView } from '../src/wire/reconstruct.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { card, playHand, playMatchResult, scoringState } from './fixtures.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const deal = (seed: number): HandState => dealHand(euchre, makeMatch(euchre), mulberry32(seed));
const call = (state: HandState, seat: SeatIndex, c: TrumpCall): HandState =>
  applyMove(euchre, state, { kind: 'trumpCall', seat, call: c });
const selecting = (s: HandState) => {
  if (s.phase.kind !== 'trumpSelection') throw new Error(`expected trumpSelection, got ${s.phase.kind}`);
  return s.phase;
};

describe('euchre: the deal', () => {
  it('deals five cards each from 24 and turns up the top of the kitty', () => {
    const s = deal(1);
    expect(s.hands.map((h) => h.length)).toEqual([5, 5, 5, 5]);
    const phase = selecting(s);
    expect(phase.toAct).toBe((s.dealer + 1) % 4);
    expect(phase.round).toBe(1);
    expect(phase.maker).toBeNull();
    expect(s.trump.suit).toBeNull();
    const turned = s.trump.flippedCard!;
    expect(turned.rank).toBeGreaterThanOrEqual(9);
    // The turned card is nobody's yet.
    expect(s.hands.some((h) => h.some((c) => c.id === turned.id))).toBe(false);
    expect(s.trump.flippedCardHolder).toBeUndefined();
  });
});

describe('euchre: round one', () => {
  it('offers order up or pass to the seat on turn and nothing to anyone else', () => {
    const s = deal(2);
    const p = selecting(s);
    expect(legalTrumpCalls(s, p.toAct)).toEqual([{ kind: 'orderUp' }, { kind: 'orderUp', alone: true }, { kind: 'pass' }]);
    expect(legalTrumpCalls(s, S((p.toAct + 1) % 4))).toEqual([]);
  });

  it('an order-up gives the dealer the card, makes its suit trump and waits on the discard', () => {
    const s0 = deal(3);
    const first = selecting(s0).toAct;
    const turned = s0.trump.flippedCard!;
    const s1 = call(s0, first, { kind: 'orderUp' });
    const p = selecting(s1);
    expect(p.maker).toBe(first);
    expect(p.awaitingDiscard).toBe(true);
    expect(p.toAct).toBe(s1.dealer);
    expect(s1.trump.suit).toBe(turned.suit);
    expect(s1.trump.flippedCardHolder).toBe(s1.dealer);
    expect(s1.hands[s1.dealer]).toHaveLength(6);
    expect(s1.hands[s1.dealer].some((c) => c.id === turned.id)).toBe(true);
    // Only the dealer may act, and only by discarding one of the six.
    expect(legalTrumpCalls(s1, first)).toEqual([]);
    const legal = legalTrumpCalls(s1, s1.dealer);
    expect(legal).toHaveLength(6);
    expect(legal.every((c) => c.kind === 'discard')).toBe(true);
    expect(() => call(s1, s1.dealer, { kind: 'pass' })).toThrow(InvalidMoveError);
  });

  it('the discard starts play left of the dealer with the maker stamped; discarding the turned card sends it out', () => {
    const s0 = deal(3);
    const first = selecting(s0).toAct;
    const turned = s0.trump.flippedCard!;
    const s1 = call(s0, first, { kind: 'orderUp' });
    const keep = s1.hands[s1.dealer].find((c) => c.id !== turned.id)!;
    const s2 = call(s1, s1.dealer, { kind: 'discard', card: keep });
    expect(s2.phase.kind).toBe('playing');
    if (s2.phase.kind !== 'playing') throw new Error('unreachable');
    expect(s2.phase.currentPlayer).toBe((s2.dealer + 1) % 4);
    expect(s2.hands[s2.dealer]).toHaveLength(5);
    expect(s2.hands[s2.dealer].some((c) => c.id === keep.id)).toBe(false);
    expect(s2.maker).toBe(first);
    expect(s2.trump.flippedCardHolder).toBe(s2.dealer);
    // Discarding the turned card itself: still public, but no hand holds it.
    const s3 = call(s1, s1.dealer, { kind: 'discard', card: turned });
    expect(s3.hands[s3.dealer].some((c) => c.id === turned.id)).toBe(false);
    expect(s3.trump.flippedCard?.id).toBe(turned.id);
    expect(s3.trump.flippedCardHolder).toBeUndefined();
    // A card the dealer does not hold is not a discard.
    expect(() => call(s1, s1.dealer, { kind: 'discard', card: card('clubs', 2) })).toThrow(InvalidMoveError);
  });

  it('rejects a call out of turn and a name in round one', () => {
    const s = deal(4);
    const p = selecting(s);
    expect(() => call(s, S((p.toAct + 2) % 4), { kind: 'pass' })).toThrow(InvalidMoveError);
    expect(() => call(s, p.toAct, { kind: 'name', suit: 'clubs' })).toThrow(InvalidMoveError);
  });
});

describe('euchre: round two', () => {
  const passRoundOne = (s: HandState): HandState => {
    let cur = s;
    for (let i = 0; i < 4; i++) cur = call(cur, selecting(cur).toAct, { kind: 'pass' });
    return cur;
  };

  it('four passes turn the card down: its suit is ineligible, trump is still open', () => {
    const s0 = deal(5);
    const turned = s0.trump.flippedCard!;
    const s = passRoundOne(s0);
    const p = selecting(s);
    expect(p.round).toBe(2);
    expect(p.passes).toEqual([]);
    expect(p.toAct).toBe((s.dealer + 1) % 4);
    expect(s.trump.suit).toBeNull();
    expect(s.trump.ineligible).toBe(turned.suit);
    expect(s.trump.flippedCard?.id).toBe(turned.id);
    const legal = legalTrumpCalls(s, p.toAct);
    expect(legal.filter((c) => c.kind === 'name').map((c) => (c.kind === 'name' ? c.suit : ''))).not.toContain(turned.suit);
    expect(legal.some((c) => c.kind === 'pass')).toBe(true);
    expect(() => call(s, p.toAct, { kind: 'name', suit: turned.suit as 'clubs' })).toThrow(InvalidMoveError);
    expect(() => call(s, p.toAct, { kind: 'orderUp' })).toThrow(InvalidMoveError);
  });

  it('naming a suit makes it trump and starts play without a discard', () => {
    const s0 = passRoundOne(deal(5));
    const p = selecting(s0);
    const suit = legalTrumpCalls(s0, p.toAct).find((c) => c.kind === 'name');
    if (!suit || suit.kind !== 'name') throw new Error('no name call');
    const s1 = call(s0, p.toAct, suit);
    expect(s1.phase.kind).toBe('playing');
    expect(s1.trump.suit).toBe(suit.suit);
    expect(s1.trump.ineligible).toBeNull();
    expect(s1.maker).toBe(p.toAct);
    expect(s1.hands.map((h) => h.length)).toEqual([5, 5, 5, 5]);
  });

  it('sticks the dealer: three passes leave the dealer no pass', () => {
    let s = passRoundOne(deal(6));
    for (let i = 0; i < 3; i++) s = call(s, selecting(s).toAct, { kind: 'pass' });
    const p = selecting(s);
    expect(p.toAct).toBe(s.dealer);
    const legal = legalTrumpCalls(s, s.dealer);
    expect(legal.some((c) => c.kind === 'pass')).toBe(false);
    expect(legal).toHaveLength(6); // three suits, each with or without partner
    expect(() => call(s, s.dealer, { kind: 'pass' })).toThrow(InvalidMoveError);
    const forced = fallbackTrumpCall(s, s.dealer);
    expect(forced?.kind).toBe('name');
    const s2 = call(s, s.dealer, forced!);
    expect(s2.phase.kind).toBe('playing');
    expect(s2.maker).toBe(s.dealer);
  });
});

describe('euchre: bowers', () => {
  it('ranks the right bower over the left over the ace, and the left bower is a trump', () => {
    const rj = card('hearts', 11);
    const lj = card('diamonds', 11);
    expect(isRightBower(rj, 'hearts')).toBe(true);
    expect(isLeftBower(lj, 'hearts')).toBe(true);
    expect(isLeftBower(lj, 'clubs')).toBe(false);
    expect(BOWER_RANKING.effectiveSuit(lj, 'hearts')).toBe('hearts');
    expect(BOWER_RANKING.effectiveSuit(lj, null)).toBe('diamonds');
    expect(BOWER_RANKING.rankValue(rj, 'hearts')).toBeGreaterThan(BOWER_RANKING.rankValue(lj, 'hearts'));
    expect(BOWER_RANKING.rankValue(lj, 'hearts')).toBeGreaterThan(BOWER_RANKING.rankValue(card('hearts', 14), 'hearts'));
    expect(trumpCountIf([rj, lj, card('hearts', 9), card('clubs', 11)], 'hearts')).toBe(3);
  });

  it('the left bower must follow a trump lead and may not follow its printed suit', () => {
    const s0 = passRoundOne(deal(7));
    // Force a known position: hearts trump, seat 1 holds the left bower and a club.
    const named = call(s0, selecting(s0).toAct, { kind: 'name', suit: legalName(s0) });
    const trump = named.trump.suit as 'clubs' | 'diamonds' | 'hearts' | 'spades';
    const colour: Record<string, 'clubs' | 'diamonds' | 'hearts' | 'spades'> = { clubs: 'spades', spades: 'clubs', hearts: 'diamonds', diamonds: 'hearts' };
    const left = card(colour[trump]!, 11);
    const off = card(trump === 'clubs' || trump === 'spades' ? 'hearts' : 'clubs', 9);
    if (named.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = named.phase.currentPlayer;
    const follower = S((leader + 1) % 4);
    const hands = named.hands.map((h, i) => (i === follower ? [left, off] : i === leader ? [card(trump, 10), card(trump, 9)] : h)) as unknown as HandState['hands'];
    const s = { ...named, hands };
    const led = applyMove(euchre, s, { kind: 'play', seat: leader, card: card(trump, 10) });
    if (led.phase.kind !== 'playing') throw new Error('expected playing');
    expect(led.phase.trick.leadSuit).toBe(trump);
    expect(euchre.legalMoves(led, follower).map((c) => c.id)).toEqual([left.id]);
  });

  function passRoundOne(s: HandState): HandState {
    let cur = s;
    for (let i = 0; i < 4; i++) cur = call(cur, selecting(cur).toAct, { kind: 'pass' });
    return cur;
  }
  function legalName(s: HandState): 'clubs' | 'diamonds' | 'hearts' | 'spades' {
    const c = legalTrumpCalls(s, selecting(s).toAct).find((x) => x.kind === 'name');
    if (!c || c.kind !== 'name') throw new Error('no name');
    return c.suit;
  }
});

describe('euchre: scoring', () => {
  it('outcome table: 3–4 tricks 1, five 2, fewer than three euchred for 2', () => {
    expect(euchreOutcome(5)).toMatchObject({ points: 2, toMakers: true, march: true });
    expect(euchreOutcome(4)).toMatchObject({ points: 1, toMakers: true, march: false });
    expect(euchreOutcome(3)).toMatchObject({ points: 1, toMakers: true });
    expect(euchreOutcome(2)).toMatchObject({ points: 2, toMakers: false, euchred: true });
    expect(euchreOutcome(0)).toMatchObject({ points: 2, toMakers: false, euchred: true });
  });

  const trick = (n: number): Card[] => Array.from({ length: 4 * n }, (_, i) => card('clubs', 9, `-t${i}`));
  const scoring = composeScoring([euchrePayoff]);

  it('pays both makers, and the defenders when euchred', () => {
    // Maker seat 1 (team 1): seats 1+3 take 3 tricks → 1 each; seats 0,2 get 0.
    const made = { ...scoringState([trick(1), trick(2), trick(1), trick(1)]), maker: S(1) };
    expect(scoring(made).handScores).toEqual([0, 1, 0, 1]);
    const march = { ...scoringState([trick(0), trick(3), trick(0), trick(2)]), maker: S(3) };
    expect(scoring(march).handScores).toEqual([0, 2, 0, 2]);
    const euchred = { ...scoringState([trick(2), trick(1), trick(1), trick(1)]), maker: S(1) };
    expect(scoring(euchred).handScores).toEqual([2, 0, 2, 0]);
    const b = scoring(euchred).breakdown;
    expect(b[1]).toMatchObject({ makers: true, euchred: true, points: 0, teamTricks: 2, partner: 3 });
    expect(b[0]).toMatchObject({ makers: false, euchred: true, points: 2, teamTricks: 3 });
    expect(EUCHRE_PARTNERS).toEqual([[0, 2], [1, 3]]);
  });

  it('every bot-played hand pays exactly one team, and a match to 10 ends', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const s = playHand(euchre, tacticianBot, seed);
      if (s.phase.kind !== 'scoring') throw new Error('expected scoring');
      expect(s.maker).not.toBeNull();
      expect(s.completedTricks).toHaveLength(5);
      const [a, b, c, d] = s.phase.result.handScores;
      expect(a).toBe(c);
      expect(b).toBe(d);
      expect([a, b].filter((x) => x > 0)).toHaveLength(1);
      expect(Math.max(a, b)).toBeLessThanOrEqual(4); // four: all five tricks alone
    }
    const r = playMatchResult(euchre, [tacticianBot, randomBot, tacticianBot, randomBot], 11);
    expect(r.decided).toBe(true);
    expect(r.winners).toEqual([0, 2]);
  });
});

describe('euchre: the bots call trump', () => {
  it('the Tactician orders up a strong hand and passes a weak one', () => {
    const s0 = deal(8);
    const turned = s0.trump.flippedCard!;
    const first = selecting(s0).toAct;
    const colour: Record<string, string> = { clubs: 'spades', spades: 'clubs', hearts: 'diamonds', diamonds: 'hearts' };
    const other = turned.suit === 'clubs' || turned.suit === 'spades' ? 'hearts' : 'clubs';
    // An opponent of the dealer needs three trumps and an off-ace (3.5): ordering up hands the dealer a trump.
    const strong = [card(turned.suit, 11), card(colour[turned.suit]!, 11), card(turned.suit, 14), card(other, 14), card(other, 10)];
    const weak = [card(other, 9), card(other, 10), card(other, 12), card(colour[turned.suit]!, 9), card(colour[turned.suit]!, 10)];
    const withHand = (hand: Card[]): HandState => ({ ...s0, hands: s0.hands.map((h, i) => (i === first ? hand : h)) as unknown as HandState['hands'] });
    const ctx = (state: HandState) => ({ state, def: euchre, seat: first, rng: mulberry32(1) });
    // With the right bower in it, a hand that strong goes alone.
    expect(tacticianTrumpCall(ctx(withHand(strong)))).toEqual({ kind: 'orderUp', alone: true });
    const noRight = [card(colour[turned.suit]!, 11), card(turned.suit, 14), card(turned.suit, 13), card(other, 14), card(other, 10)];
    expect(tacticianTrumpCall(ctx(withHand(noRight)))).toEqual({ kind: 'orderUp' });
    expect(tacticianTrumpCall(ctx(withHand(weak)))).toEqual({ kind: 'pass' });
  });

  it('the Tactician orders up by seat: the dealer counts the card, partner and opponents do not', () => {
    const s0 = deal(8);
    const turned = s0.trump.flippedCard!;
    const other = turned.suit === 'clubs' || turned.suit === 'spades' ? 'hearts' : 'clubs';
    const third = turned.suit === 'clubs' || turned.suit === 'spades' ? 'diamonds' : 'spades';
    // Two trumps and an off-ace: 2.5 in hand.
    const twoAndAce = [card(turned.suit, 13), card(turned.suit, 12), card(other, 14), card(other, 9), card(third, 10)];
    // Three trumps, no ace: 3.
    const three = [card(turned.suit, 13), card(turned.suit, 12), card(turned.suit, 10), card(other, 9), card(third, 10)];
    const dealer = s0.dealer;
    const partner = ((dealer + 2) % 4) as SeatIndex;
    const opponent = ((dealer + 1) % 4) as SeatIndex;
    const ask = (seat: SeatIndex, hand: Card[]) =>
      tacticianTrumpCall({
        state: { ...s0, hands: s0.hands.map((h, i) => (i === seat ? hand : h)) as unknown as HandState['hands'], phase: { ...selecting(s0), toAct: seat } },
        def: euchre,
        seat,
        rng: mulberry32(1),
      }).kind;
    expect(ask(dealer, twoAndAce)).toBe('orderUp'); // 2.5 + the turned card
    expect(ask(partner, twoAndAce)).toBe('pass');
    expect(ask(partner, three)).toBe('orderUp');
    expect(ask(opponent, three)).toBe('pass');
  });

  it('the Tactician discards its lowest off-suit card and keeps a lone ace', () => {
    const s0 = deal(9);
    const first = selecting(s0).toAct;
    const s1 = call(s0, first, { kind: 'orderUp' });
    const trump = s1.trump.suit!;
    const other = trump === 'clubs' || trump === 'spades' ? 'hearts' : 'clubs';
    const hand = [card(trump, 11), card(trump, 10), card(trump, 9), card(other, 14), card(other, 9), card(trump, 13)];
    const s = { ...s1, hands: s1.hands.map((h, i) => (i === s1.dealer ? hand : h)) as unknown as HandState['hands'] };
    const c = tacticianTrumpCall({ state: s, def: euchre, seat: s.dealer, rng: mulberry32(1) });
    expect(c).toEqual({ kind: 'discard', card: card(other, 9) });
  });

  it('every bot makes a legal call from every selection state, and the driver default is legal', () => {
    const bots = [randomBot, tacticianBot, forecasterBot];
    for (let seed = 1; seed <= 12; seed++) {
      let s = deal(seed);
      let guard = 0;
      while (s.phase.kind === 'trumpSelection' && guard++ < 20) {
        const seat = s.phase.toAct;
        for (const bot of bots) {
          const move = chooseMoveForPhase(bot, { state: s, def: euchre, seat, rng: mulberry32(seed) });
          expect(move?.kind).toBe('trumpCall');
          expect(() => applyMove(euchre, s, move!)).not.toThrow();
        }
        const fb = fallbackMove(euchre, s, seat);
        expect(() => applyMove(euchre, s, fb!)).not.toThrow();
        // Advance with the Random bot so both rounds and the discard are visited across seeds.
        s = applyMove(euchre, s, chooseMoveForPhase(randomBot, { state: s, def: euchre, seat, rng: mulberry32(seed * 7 + guard) })!);
      }
      expect(s.phase.kind).toBe('playing');
    }
  });
});

describe('euchre: on the wire', () => {
  it('projects the phase verbatim, carries the maker, and reconstructs it for a seat and a spectator', () => {
    const s0 = deal(10);
    const first = selecting(s0).toAct;
    const s1 = call(s0, first, { kind: 'orderUp' });
    for (const seat of [0, 1, 2, 3] as const) {
      const view = projectHandFor(s1, seat);
      expect(view.phase).toEqual(s1.phase);
      expect(view.trump).toEqual(s1.trump);
      expect(view.maker).toBeUndefined();
      const back = reconstructStateFromPlayerView(view);
      expect(back.phase).toEqual(s1.phase);
      expect(back.hands[seat]).toEqual(s1.hands[seat]);
      // The dealer's six cards are counted, never shown, to the others.
      expect(back.hands[s1.dealer]).toHaveLength(6);
      if (seat !== s1.dealer) expect(back.hands[s1.dealer].every((c) => c.id.startsWith('placeholder') || !s1.hands[s1.dealer].some((h) => h.id === c.id) || c.id === s1.trump.flippedCard!.id)).toBe(true);
    }
    const s2 = call(s1, s1.dealer, { kind: 'discard', card: s1.hands[s1.dealer][0]! });
    expect(projectHandFor(s2, S(0)).maker).toBe(first);
    expect(reconstructStateFromPlayerView(projectHandFor(s2, S(0))).maker).toBe(first);
    const spec = projectForSpectator(s2);
    expect(spec.maker).toBe(first);
    expect(reconstructStateFromSpectatorView(spec).maker).toBe(first);
    expect(reconstructStateFromSpectatorView(projectForSpectator(s1)).phase).toEqual(s1.phase);
  });

  it('the schema accepts every trump call and rejects a bad one', () => {
    const msg = (call: unknown) => ({ kind: 'move', playerId: 'p1', seq: 0, basedOnStateVersion: 0, move: { kind: 'trumpCall', seat: 0, call } });
    expect(parseClientMessage(msg({ kind: 'pass' })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'orderUp' })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'name', suit: 'hearts' })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'discard', card: { suit: 'clubs', rank: 9, id: 'clubs-9' } })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'name', suit: 'notrump' })).ok).toBe(false);
    expect(parseClientMessage(msg({ kind: 'name' })).ok).toBe(false);
    expect(parseClientMessage(msg({ kind: 'alone' })).ok).toBe(false);
  });
});

describe('euchre: house rule "dealer’s partner can’t order up"', () => {
  const ruled = (seed: number): HandState =>
    dealHand(euchre, makeMatch(euchre, { houseRules: { dealersPartnerPasses: true } }), mulberry32(seed));

  it('is off by default: the partner may order up', () => {
    const s = deal(2);
    expect(makeMatch(euchre).houseRules).toEqual({ dealersPartnerPasses: false });
    expect(selecting(s).partnerPasses).toBeUndefined();
  });

  it('on: the dealer’s partner may only pass in round one, and the engine refuses an order-up', () => {
    let s = ruled(2);
    const partner = S((s.dealer + 2) % 4);
    expect(selecting(s).partnerPasses).toBe(true);
    while (selecting(s).toAct !== partner) s = call(s, selecting(s).toAct, { kind: 'pass' });
    expect(legalTrumpCalls(s, partner)).toEqual([{ kind: 'pass' }]);
    expect(() => call(s, partner, { kind: 'orderUp' })).toThrow(InvalidMoveError);
    // Round two is unchanged: the partner may name a suit.
    for (let i = 0; i < 3; i++) s = call(s, selecting(s).toAct, { kind: 'pass' });
    expect(selecting(s).round).toBe(2);
    while (selecting(s).toAct !== partner) s = call(s, selecting(s).toAct, { kind: 'pass' });
    expect(legalTrumpCalls(s, partner).some((c) => c.kind === 'name')).toBe(true);
  });

  it('the Tactician never offers the partner an order-up the rule forbids', () => {
    for (let seed = 0; seed < 200; seed++) {
      let s = ruled(seed);
      const partner = S((s.dealer + 2) % 4);
      while (s.phase.kind === 'trumpSelection' && selecting(s).round === 1 && !selecting(s).awaitingDiscard) {
        const seat = selecting(s).toAct;
        const c = tacticianTrumpCall({ state: s, def: euchre, seat, rng: mulberry32(seed) });
        if (seat === partner) expect(c.kind).toBe('pass');
        s = call(s, seat, c);
      }
    }
  });

  it('survives the wire: the flag is on the projected phase and the reconstructed state', () => {
    const s = ruled(5);
    const back = reconstructStateFromPlayerView(projectHandFor(s, S(0)));
    expect(back.phase.kind === 'trumpSelection' && back.phase.partnerPasses).toBe(true);
  });
});

describe('euchre: going alone', () => {
  const tricksOf = (s: HandState, seat: number) => s.completedTricks.filter((t) => t.winner === seat).length;
  /** Play the hand out with each seat's first legal card. */
  const finish = (state: HandState): HandState => {
    let s = state;
    while (s.phase.kind === 'playing') {
      const seat = s.phase.currentPlayer;
      s = applyMove(euchre, s, { kind: 'play', seat, card: euchre.legalMoves(s, seat)[0]! });
    }
    return s;
  };

  it('ordered up alone: the dealer still takes the card, then the maker\'s partner sits out with no cards', () => {
    const s0 = deal(3);
    const first = selecting(s0).toAct; // left of the dealer: an opponent of the dealer
    const s1 = call(s0, first, { kind: 'orderUp', alone: true });
    expect(selecting(s1).awaitingDiscard).toBe(true);
    const s2 = call(s1, s1.dealer, legalTrumpCalls(s1, s1.dealer)[0]!);
    const partner = S((first + 2) % 4);
    expect(s2.phase.kind).toBe('playing');
    expect(s2.maker).toBe(first);
    expect(s2.seatsInPlay?.[partner]).toBe(false);
    expect(s2.hands[partner]).toHaveLength(0);
    expect(s2.hands.filter((h) => h.length === 5)).toHaveLength(3);
    const done = finish(s2);
    expect(done.completedTricks).toHaveLength(5);
    expect(done.completedTricks.every((t) => t.plays.length === 3 && t.plays.every((p) => p.seat !== partner))).toBe(true);
  });

  it('the dealer\'s partner alone: the dealer sits out and the turned card is not picked up', () => {
    let s = deal(3);
    const turned = s.trump.flippedCard!;
    s = call(s, selecting(s).toAct, { kind: 'pass' });
    const partner = selecting(s).toAct;
    expect(partner).toBe((s.dealer + 2) % 4);
    s = call(s, partner, { kind: 'orderUp', alone: true });
    expect(s.phase.kind).toBe('playing');
    expect(s.trump.suit).toBe(turned.suit);
    expect(s.trump.flippedCardHolder).toBeUndefined();
    expect(s.seatsInPlay?.[s.dealer]).toBe(false);
    expect(s.hands.flat().some((c) => c.id === turned.id)).toBe(false);
  });

  it('named alone in round two; the first lead passes over a seat that sits out', () => {
    let s = deal(5);
    for (let i = 0; i < 4; i++) s = call(s, selecting(s).toAct, { kind: 'pass' });
    // The dealer's right-hand opponent names alone: their partner, left of the dealer, would have led.
    for (let i = 0; i < 2; i++) s = call(s, selecting(s).toAct, { kind: 'pass' });
    const maker = selecting(s).toAct;
    const suit = (legalTrumpCalls(s, maker).find((c) => c.kind === 'name') as { suit: 'clubs' }).suit;
    s = call(s, maker, { kind: 'name', suit, alone: true });
    const out = S((maker + 2) % 4);
    expect(out).toBe((s.dealer + 1) % 4);
    expect(s.phase.kind === 'playing' && s.phase.currentPlayer).toBe((s.dealer + 2) % 4);
  });

  it('all five alone score four; three or four score one; fewer and the defenders score two', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s0 = deal(seed);
      const maker = selecting(s0).toAct;
      const s1 = call(s0, maker, { kind: 'orderUp', alone: true });
      const done = finish(call(s1, s1.dealer, legalTrumpCalls(s1, s1.dealer)[0]!));
      if (done.phase.kind !== 'scoring') throw new Error('not scored');
      const took = tricksOf(done, maker);
      const mine = took === 5 ? 4 : took >= 3 ? 1 : 0;
      const theirs = took < 3 ? 2 : 0;
      const scores = done.phase.result.handScores;
      expect([scores[maker], scores[(maker + 1) % 4]]).toEqual([mine, theirs]);
      expect(scores[(maker + 2) % 4]).toBe(mine); // the partner who sat out scores with their side
    }
  });

  it('the wire accepts a lone call and refuses a malformed one', () => {
    const msg = (call: unknown) => ({ kind: 'move', playerId: 'p1', seq: 0, basedOnStateVersion: 0, move: { kind: 'trumpCall', seat: 0, call } });
    expect(parseClientMessage(msg({ kind: 'orderUp', alone: true })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'name', suit: 'hearts', alone: true })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'orderUp', alone: 'yes' })).ok).toBe(false);
  });
});
