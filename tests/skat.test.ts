// Skat and the seams it needs: the 32-card pack and the deal (ten each, two
// to the skat), the bidding by numbers (middlehand to forehand, then rearhand
// to the survivor; "hold" is a bid at the standing number; forehand's 18 when
// nobody bids), the declarer's step (`names: 'game'`: take the skat and lay
// two away, or play Hand; `TrumpCall` takeKitty / declare), the rankings
// (jacks above the trump suit, alone in a Grand, in their suits in a Null),
// the values (matadors, the multiplier, the null table), the scoring (won,
// lost doubled, schneider, an overbid game), the house rules (Ramsch,
// tournament scoring), the fixed-length match, the wire (the skat goes to the
// seat that took it and no other; a pairless auction), determinization
// (`GameDef.kittyCounts`), and the bots.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import type { Call, Card, Declaration, HandState, MatchState, SeatIndex, StandardSuit, TrumpCall } from '../src/core/types.js';
import { auctionPairs, rankingOf } from '../src/core/types.js';
import { skat } from '../src/games/index.js';
import {
  RAMSCH,
  SKAT_AUCTION,
  SKAT_BID_VALUES,
  KONTRA,
  TOURNAMENT_SCORING,
  declaredValue,
  describeSkatBid,
  skatUndertaking,
  forehandOf,
  matadors,
  middlehandOf,
  nullValue,
  skatAuction,
  skatHandNote,
  skatHandScores,
  skatPointsIn,
  skatResult,
} from '../src/modules/skat.js';
import { declarationName, legalDeclarations } from '../src/modules/declaration.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { forecasterBot, randomBot, tacticianBot } from '../src/bots/index.js';
import '../src/bots/allBotKits.js';
import { skatMaxBid, skatPlans } from '../src/bots/skatBot.js';
import { playMatch } from '../src/sim/runner.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';

const SEATS = [0, 1, 2] as const satisfies readonly SeatIndex[];
const c = (suit: StandardSuit, rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const A = 14;
const K = 13;
const Q = 12;
const J = 11;
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(skat, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(skat, match, mulberry32(seed));
const pass: Call = { kind: 'pass' };
const bid = (n: number): Call => ({ kind: 'bid', level: n, strain: 'notrump' });
const toCall = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return s.phase.toCall;
};
const call = (s: HandState, k: Call): HandState => applyMove(skat, s, { kind: 'call', seat: toCall(s), call: k });
const calls = (s: HandState, ...ks: readonly Call[]): HandState => ks.reduce(call, s);
const legalNow = (s: HandState): readonly string[] => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return protocolLegalCalls(SKAT_AUCTION, s.phase, 0, auctionPairs(skat), s.houseRules).map((k) => (k.kind === 'bid' ? String(k.level) : k.kind));
};
const act = (s: HandState, k: TrumpCall): HandState => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not declaring');
  return applyMove(skat, s, { kind: 'trumpCall', seat: s.phase.toAct, call: k });
};
const declare = (s: HandState, declaration: Declaration): HandState => act(s, { kind: 'declare', declaration });
/** Middlehand bids 18, forehand and rearhand pass: middlehand declares. */
const middlehandWins = (s: HandState = deal()): HandState => calls(s, bid(18), pass, pass);
/** Play the hand out with each seat's first legal card. */
const playOut = (s: HandState): HandState => {
  let h = s;
  while (h.phase.kind === 'playing') {
    const seat = h.phase.currentPlayer;
    h = applyMove(skat, h, { kind: 'play', seat, card: skat.legalMoves(h, seat)[0]! });
  }
  return h;
};
/** A hand at the scoring phase with the tricks dealt out by hand: `declarerCards` go to the declarer, the rest to a defender. */
const scored = (declaration: Declaration, bidAt: number, declarerTakes: readonly Card[], skatCards: readonly Card[], held: readonly Card[], declarerTricks = 5): HandState => {
  // Declared from the hand to reach the play, then given the game under test.
  const base = declare(middlehandWins(), { game: 'grand', hand: true });
  const declarer = base.contract!.declarer;
  const defender = SEATS.find((s) => s !== declarer)!;
  const rest = buildDeck(skat.deck).filter((x) => ![...declarerTakes, ...skatCards].some((y) => y.id === x.id));
  const wonCards = SEATS.map((s) => (s === declarer ? [...declarerTakes] : s === defender ? rest : [])) as unknown as HandState['wonCards'];
  const tricks = Array.from({ length: 10 }, (_, i) => ({
    leader: declarer,
    leadSuit: 'clubs' as const,
    winner: i < declarerTricks ? declarer : defender,
    // The declarer's own cards are read off the tricks for the matadors: put the held ones there.
    plays: i === 0 ? held.map((card) => ({ seat: declarer, card })) : [],
  }));
  return {
    ...base,
    contract: { ...base.contract!, level: bidAt, declared: declaration },
    kitty: [...skatCards],
    hands: base.hands.map(() => []) as unknown as HandState['hands'],
    wonCards,
    completedTricks: tricks as unknown as HandState['completedTricks'],
  };
};

describe('the pack, the deal and the bidding', () => {
  it('deals ten cards each from 32 and two to the skat, to three seats', () => {
    const s = deal();
    expect(buildDeck(skat.deck)).toHaveLength(32);
    // The fourth chair of the engine's seat tuple stays empty.
    expect(s.hands.map((h) => h.length)).toEqual([10, 10, 10, 0]);
    expect(s.kitty).toHaveLength(2);
    expect(skat.seatCount).toBe(3);
    expect(skat.partnerships).toBeUndefined();
  });

  it('middlehand bids to forehand, who holds or passes; rearhand then bids to the survivor', () => {
    const s = deal();
    const fore = forehandOf(s.dealer);
    const middle = middlehandOf(s.dealer);
    expect(toCall(s)).toBe(middle);
    expect(legalNow(s).slice(0, 4)).toEqual(['pass', '18', '20', '22']);
    const a = call(s, bid(18));
    // Forehand answers: hold at 18 (a bid at the standing number) or pass, nothing higher.
    expect(toCall(a)).toBe(fore);
    expect(legalNow(a)).toEqual(['pass', '18']);
    const b = call(a, bid(18));
    expect(toCall(b)).toBe(middle);
    expect(legalNow(b)[1]).toBe('20');
    expect(legalNow(b)).not.toContain('18');
    // Middlehand gives up: the dealer (rearhand) bids on to forehand.
    const d = call(b, pass);
    expect(toCall(d)).toBe(s.dealer);
    expect(legalNow(d)[1]).toBe('20');
    const e = calls(d, bid(20), pass);
    expect(e.phase.kind).toBe('trumpSelection');
    expect(e.contract).toMatchObject({ declarer: s.dealer, level: 20, noDummy: true });
  });

  it('a bid must be a value some game can have', () => {
    expect(SKAT_BID_VALUES.slice(0, 8)).toEqual([18, 20, 22, 23, 24, 27, 30, 33]);
    expect(SKAT_BID_VALUES).not.toContain(19);
    expect(() => call(deal(), bid(19))).toThrow();
  });

  it('with two passes forehand may play at 18, or the hand is thrown in', () => {
    const s = deal();
    const two = calls(s, pass, pass);
    expect(toCall(two)).toBe(forehandOf(s.dealer));
    expect(legalNow(two)).toEqual(['pass', '18']);
    expect(call(two, bid(18)).contract).toMatchObject({ declarer: forehandOf(s.dealer), level: 18 });
    const out = call(two, pass);
    expect(out.phase.kind).toBe('scoring');
    expect(skatHandScores(out).slice(0, 3)).toEqual([0, 0, 0]);
  });

  it('the auction state names each role', () => {
    const s = deal();
    const first = middlehandOf(s.dealer);
    expect(skatAuction([], first)).toMatchObject({ toCall: first, declarer: null });
    const done = skatAuction([{ seat: first, call: bid(18) }, { seat: forehandOf(s.dealer), call: pass }, { seat: s.dealer, call: pass }], first);
    expect(done).toMatchObject({ toCall: null, declarer: first, standing: 18 });
  });
});

describe('the skat and the declaration', () => {
  it('the declarer takes the skat and lays two away, or plays Hand', () => {
    const s = middlehandWins();
    const declarer = s.contract!.declarer;
    const open = legalTrumpCalls(s, declarer);
    expect(open[0]).toEqual({ kind: 'takeKitty' });
    // Left alone, only Hand games are on offer.
    expect(open.slice(1).every((k) => k.kind === 'declare' && k.declaration.hand === true)).toBe(true);
    expect(SEATS.filter((x) => x !== declarer).flatMap((x) => legalTrumpCalls(s, x))).toEqual([]);

    const skatCards = s.kitty!;
    const took = act(s, { kind: 'takeKitty' });
    expect(took.hands[declarer]).toHaveLength(12);
    expect(took.kittySeenBy).toBe(declarer);
    const [x, y] = took.hands[declarer]!;
    const laid = act(act(took, { kind: 'discard', card: x! }), { kind: 'discard', card: y! });
    expect(laid.hands[declarer]).toHaveLength(10);
    expect(laid.kitty!.map((k) => k.id)).toEqual([x!.id, y!.id]);
    expect(skatCards).toHaveLength(2);
    // After the skat no Hand game and no announcement is open.
    const after = legalTrumpCalls(laid, declarer);
    expect(after.some((k) => k.kind === 'takeKitty')).toBe(false);
    expect(after.every((k) => k.kind === 'declare' && !k.declaration.hand && !k.declaration.schneider)).toBe(true);
    expect(() => declare(laid, { game: 'clubs', hand: true })).toThrow();

    const playing = declare(laid, { game: 'hearts' });
    expect(playing.phase.kind).toBe('playing');
    expect(playing.trump.suit).toBe('hearts');
    expect(playing.contract!.declared).toEqual({ game: 'hearts' });
    // Forehand leads whoever declares.
    expect(playing.phase.kind === 'playing' && playing.phase.currentPlayer).toBe(forehandOf(s.dealer));
  });

  it('a Hand game leaves the skat where it lies; ouvert turns the declarer\'s cards up', () => {
    const s = middlehandWins();
    const hand = declare(s, { game: 'grand', hand: true });
    expect(hand.kitty).toEqual(s.kitty);
    expect(hand.kittySeenBy).toBeUndefined();
    expect(hand.exposedSeat ?? null).toBeNull();
    const open = declare(s, { game: 'null', hand: true, ouvert: true });
    expect(open.exposedSeat).toBe(s.contract!.declarer);
  });

  it('names its declarations', () => {
    expect(declarationName({ game: 'clubs' })).toBe('Clubs');
    expect(declarationName({ game: 'grand', hand: true })).toBe('Grand Hand');
    expect(declarationName({ game: 'null', ouvert: true })).toBe('Null Ouvert');
    expect(declarationName({ game: 'hearts', hand: true, schneider: true })).toBe('Hearts Hand, schneider announced');
    expect(legalDeclarations(false)).toHaveLength(7);
  });
});

describe('ranking and following', () => {
  const state = (declaration: Declaration): HandState => declare(middlehandWins(), declaration);
  const beats = (s: HandState, lead: Card, other: Card): boolean => {
    const ranking = rankingOf(skat, s);
    const winner = determineWinner(
      [{ seat: 0, card: lead }, { seat: 1, card: other }],
      ranking.effectiveSuit(lead, s.trump.suit),
      s.trump.suit ?? ranking.trumpWhenNoTrump ?? null,
      ranking,
    );
    return winner === 1;
  };

  it('in a suit game the jacks are the top trumps, clubs spades hearts diamonds, and the ten is under the ace', () => {
    const s = state({ game: 'hearts', hand: true });
    const r = rankingOf(skat, s);
    expect(r.effectiveSuit(c('clubs', J), 'hearts')).toBe('hearts');
    expect(beats(s, c('hearts', A), c('diamonds', J))).toBe(true);
    expect(beats(s, c('diamonds', J), c('hearts', J))).toBe(true);
    expect(beats(s, c('spades', J), c('clubs', J))).toBe(true);
    expect(beats(s, c('spades', K), c('spades', 10))).toBe(true);
    expect(beats(s, c('spades', 10), c('spades', A))).toBe(true);
    expect(beats(s, c('spades', A), c('clubs', A))).toBe(false);
  });

  it('in a Grand only the jacks are trumps', () => {
    const s = state({ game: 'grand', hand: true });
    expect(s.trump.suit).toBeNull();
    expect(beats(s, c('hearts', A), c('diamonds', J))).toBe(true);
    expect(beats(s, c('hearts', A), c('hearts', 10))).toBe(false);
    expect(beats(s, c('hearts', J), c('spades', J))).toBe(true);
  });

  it('in a Null nothing is trumps and the cards rank ace king queen jack ten', () => {
    const s = state({ game: 'null', hand: true });
    expect(beats(s, c('hearts', 10), c('hearts', J))).toBe(true);
    expect(beats(s, c('hearts', K), c('clubs', J))).toBe(false);
    expect(beats(s, c('hearts', 10), c('hearts', 9))).toBe(false);
  });

  it('a jack follows trumps, not its printed suit', () => {
    let s = state({ game: 'hearts', hand: true });
    if (s.phase.kind !== 'playing') throw new Error('not playing');
    const leader = s.phase.currentPlayer;
    const next = ((leader + 1) % 3) as SeatIndex;
    const hands = s.hands.map((h) => [...h]) as unknown as Card[][];
    hands[leader] = [c('clubs', 7), c('hearts', 7)];
    hands[next] = [c('clubs', J), c('spades', 9)];
    s = { ...s, hands: hands as unknown as HandState['hands'] };
    // Clubs led: the jack of clubs is a trump, so the holder is out of clubs and may play anything.
    const clubsLed = applyMove(skat, s, { kind: 'play', seat: leader, card: c('clubs', 7) });
    expect(skat.legalMoves(clubsLed, next).map((k) => k.id).sort()).toEqual(['clubs-11', 'spades-9']);
    // Trumps led: the jack must follow.
    const trumpLed = applyMove(skat, s, { kind: 'play', seat: leader, card: c('hearts', 7) });
    expect(skat.legalMoves(trumpLed, next).map((k) => k.id)).toEqual(['clubs-11']);
  });
});

describe('what a game is worth', () => {
  const jacks = (...suits: StandardSuit[]): Card[] => suits.map((s) => c(s, J));

  it('counts matadors with and without, on through the trump suit', () => {
    expect(matadors(jacks('clubs', 'spades'), 'grand')).toEqual({ with: true, count: 2 });
    expect(matadors(jacks('hearts'), 'grand')).toEqual({ with: false, count: 2 });
    expect(matadors([], 'grand')).toEqual({ with: false, count: 4 });
    expect(matadors([...jacks('clubs', 'spades', 'hearts', 'diamonds'), c('clubs', A), c('clubs', 10)], 'clubs')).toEqual({ with: true, count: 6 });
    expect(matadors([c('hearts', K)], 'hearts').count).toBe(6);
  });

  it('multiplies the base by matadors plus game, Hand and the rest', () => {
    const two = jacks('clubs', 'spades');
    expect(declaredValue(two, { game: 'clubs' })).toBe(36);
    expect(declaredValue(two, { game: 'diamonds' })).toBe(27);
    expect(declaredValue(two, { game: 'grand' })).toBe(72);
    expect(declaredValue(two, { game: 'clubs', hand: true })).toBe(48);
    // Hand, schneider and its announcement: with 2, game 3, hand 4, schneider 5, announced 6.
    expect(declaredValue(two, { game: 'clubs', hand: true, schneider: true })).toBe(72);
    expect([nullValue({}), nullValue({ hand: true }), nullValue({ ouvert: true }), nullValue({ hand: true, ouvert: true })]).toEqual([23, 35, 46, 59]);
  });

  it('tells a bidder what their hand is worth and what a number promises', () => {
    const hand = [...jacks('clubs', 'spades'), c('clubs', A), c('hearts', 7)];
    expect(skatHandNote(hand)).toBe('With 2. Worth if won: ♣ 36 · ♠ 33 · ♥ 30 · ♦ 27 · Grand 72 · Null 23');
    expect(describeSkatBid({ kind: 'bid', level: 33, strain: 'notrump' }, hand)).toContain('♣ 36, ♠ 33, Grand 72');
    expect(describeSkatBid({ kind: 'bid', level: 80, strain: 'notrump' }, hand)).toContain('None of your games reaches 80');
  });
});

describe('scoring', () => {
  const two = [c('clubs', J), c('spades', J)];
  /** Aces, tens, kings and queens (never a jack) worth exactly `points`, none of them in `not`. */
  const takes = (points: number, not: readonly Card[] = []): Card[] => {
    const pool = [A, 10, K, Q].flatMap((r) => (['clubs', 'spades', 'hearts', 'diamonds'] as const).map((s) => c(s, r))).filter((x) => !not.some((y) => y.id === x.id));
    const pick = (from: number, left: number): Card[] | null => {
      if (left === 0) return [];
      for (let i = from; i < pool.length; i++) {
        const p = skatPointsIn([pool[i]!]);
        const rest = p <= left ? pick(i + 1, left - p) : null;
        if (rest) return [pool[i]!, ...rest];
      }
      return null;
    };
    const out = pick(0, points);
    if (!out) throw new Error(`no cards worth ${points}`);
    return out;
  };

  it('the cards count 120', () => {
    expect(skatPointsIn(buildDeck(skat.deck))).toBe(120);
  });

  it('61 wins the value; 60 loses it doubled', () => {
    const won = skatResult(scored({ game: 'clubs' }, 18, takes(61), [], two))!;
    expect(won).toMatchObject({ won: true, points: 61, value: 36, score: 36, schneider: false });
    const lost = skatResult(scored({ game: 'clubs' }, 18, takes(60), [], two))!;
    expect(lost).toMatchObject({ won: false, value: 36, score: -72 });
  });

  it('the skat counts for the declarer', () => {
    const r = skatResult(scored({ game: 'clubs' }, 18, takes(50, [c('hearts', A)]), [c('hearts', A)], two))!;
    expect(r).toMatchObject({ won: true, points: 61 });
  });

  it('schneider adds a step for whoever suffers it', () => {
    expect(skatResult(scored({ game: 'clubs' }, 18, takes(90), [], two))!).toMatchObject({ won: true, schneider: true, value: 48, score: 48 });
    expect(skatResult(scored({ game: 'clubs' }, 18, takes(30), [], two))!).toMatchObject({ won: false, schneider: true, value: 48, score: -96 });
  });

  it('a game worth less than the bid is lost at the next multiple that meets it', () => {
    // With 2, game 3: clubs is worth 36, bid 40. Lost at 48, doubled.
    const r = skatResult(scored({ game: 'clubs' }, 40, takes(70), [], two))!;
    expect(r).toMatchObject({ won: false, overbid: true, value: 48, score: -96 });
  });

  it("Kontra doubles the score, won or lost, and leaves the game's value alone", () => {
    const plain = scored({ game: 'clubs' }, 18, takes(61), [], two);
    const withDoubling = (s: HandState, doubling: 'doubled' | 'redoubled'): HandState => ({ ...s, contract: { ...s.contract!, doubling } });
    expect(skatResult(withDoubling(plain, 'doubled'))!).toMatchObject({ value: 36, score: 72, kontra: 2 });
    expect(skatResult(withDoubling(plain, 'redoubled'))!).toMatchObject({ value: 36, score: 144, kontra: 4 });
    const lost = scored({ game: 'clubs' }, 18, takes(60), [], two);
    expect(skatResult(withDoubling(lost, 'doubled'))!).toMatchObject({ value: 36, score: -144 });
    expect(skatResult(plain)!.kontra).toBe(1);
  });

  it('a Null is won with no trick and lost with one', () => {
    expect(skatResult(scored({ game: 'null', hand: true }, 23, [], [], two, 0))!).toMatchObject({ won: true, value: 35, score: 35 });
    expect(skatResult(scored({ game: 'null', hand: true }, 23, [], [], two, 1))!).toMatchObject({ won: false, score: -70 });
  });

  it('only the declarer scores; tournament scoring adds 50 and pays the defenders 40', () => {
    const s = scored({ game: 'clubs' }, 18, takes(61), [], two);
    const declarer = s.contract!.declarer;
    expect(skatHandScores(s).slice(0, 3)).toEqual(SEATS.map((x) => (x === declarer ? 36 : 0)));
    const t = { ...s, houseRules: { [TOURNAMENT_SCORING]: true } };
    expect(skatHandScores(t).slice(0, 3)).toEqual(SEATS.map((x) => (x === declarer ? 86 : 0)));
    const lost = { ...scored({ game: 'clubs' }, 18, takes(60), [], two), houseRules: { [TOURNAMENT_SCORING]: true } };
    expect(skatHandScores(lost).slice(0, 3)).toEqual(SEATS.map((x) => (x === lost.contract!.declarer ? -122 : 40)));
  });

  it('the engine scores a hand played to the end, and the breakdown says how', () => {
    const end = playOut(declare(middlehandWins(), { game: 'grand', hand: true }));
    expect(end.phase.kind).toBe('scoring');
    if (end.phase.kind !== 'scoring') return;
    const r = skatResult(end)!;
    const b = end.phase.result.breakdown[r.declarer] as { value?: number; won?: boolean; skatCards?: readonly Card[]; declarerPoints?: number };
    expect(b).toMatchObject({ value: r.value, won: r.won, declarerPoints: r.points });
    expect(b.skatCards).toHaveLength(2);
    expect(end.phase.result.handScores[r.declarer]).toBe(r.score);
  });
});

describe('a game a trick has already lost stops there', () => {
  // Properties that hold for every deal: first-legal play decides nothing about where the hand may end.
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);

  it('a Null ends with the first trick its declarer takes, the rest unplayed', () => {
    let beaten = 0;
    for (const seed of seeds) {
      const end = playOut(declare(middlehandWins(deal(seed)), { game: 'null', hand: true }));
      expect(end.phase.kind).toBe('scoring');
      const declarer = end.contract!.declarer;
      const won = end.completedTricks.filter((t) => t.winner === declarer);
      if (won.length === 0) {
        expect(end.completedTricks).toHaveLength(10);
        expect(skatResult(end)!.won).toBe(true);
        continue;
      }
      beaten += 1;
      expect(won).toHaveLength(1);
      expect(end.completedTricks[end.completedTricks.length - 1]!.winner).toBe(declarer);
      const left = 10 - end.completedTricks.length;
      expect(SEATS.map((x) => end.hands[x].length)).toEqual([left, left, left]);
      expect(skatResult(end)!).toMatchObject({ won: false, score: -70 });
    }
    expect(beaten).toBeGreaterThan(0);
  });

  it('a game with every trick announced ends with the first trick a defender takes', () => {
    for (const seed of seeds) {
      const end = playOut(declare(middlehandWins(deal(seed)), { game: 'grand', hand: true, schneider: true, schwarz: true }));
      expect(end.phase.kind).toBe('scoring');
      const declarer = end.contract!.declarer;
      const lost = end.completedTricks.filter((t) => t.winner !== declarer);
      expect(lost.length).toBeLessThanOrEqual(1);
      if (lost.length === 1) {
        expect(end.completedTricks[end.completedTricks.length - 1]!.winner).not.toBe(declarer);
        expect(skatResult(end)!.won).toBe(false);
      } else expect(end.completedTricks).toHaveLength(10);
    }
  });

  it('a game counted in card points is played to the last card, announced schneider or not', () => {
    for (const seed of seeds.slice(0, 8)) {
      expect(playOut(declare(middlehandWins(deal(seed)), { game: 'clubs', hand: true, schneider: true })).completedTricks).toHaveLength(10);
      expect(playOut(declare(middlehandWins(deal(seed)), { game: 'grand', hand: true })).completedTricks).toHaveLength(10);
    }
  });

  it('says what the declarer undertook', () => {
    expect(skatUndertaking({ game: 'null' })).toBe('noTrick');
    expect(skatUndertaking({ game: 'hearts' })).toBe('sixtyOne');
    expect(skatUndertaking({ game: 'hearts', hand: true, schneider: true })).toBe('ninety');
    expect(skatUndertaking({ game: 'hearts', hand: true, schneider: true, schwarz: true })).toBe('everyTrick');
    expect(skatUndertaking({ game: 'grand', hand: true, schneider: true, schwarz: true, ouvert: true })).toBe('everyTrick');
  });
});

describe('Kontra and Re (house rule)', () => {
  const on = (): HandState => declare(middlehandWins(deal(1, rules({ [KONTRA]: true }))), { game: 'clubs', hand: true });
  const say = (s: HandState, kind: 'pass' | 'double' | 'redouble'): HandState => act(s, { kind });
  const offered = (s: HandState): readonly string[] => (s.phase.kind === 'trumpSelection' ? legalTrumpCalls(s, s.phase.toAct).map((k) => k.kind) : []);

  it('is not asked without the rule: the game is named and play starts', () => {
    expect(declare(middlehandWins(), { game: 'clubs', hand: true }).phase.kind).toBe('playing');
  });

  it('asks each defender in turn, the one after the declarer first; two passes start the play', () => {
    const s = on();
    const declarer = s.contract!.declarer;
    expect(s.phase).toMatchObject({ kind: 'trumpSelection', toAct: (declarer + 1) % 3 });
    expect(offered(s)).toEqual(['pass', 'double']);
    const second = say(s, 'pass');
    expect(second.phase).toMatchObject({ kind: 'trumpSelection', toAct: (declarer + 2) % 3 });
    const play = say(second, 'pass');
    expect(play.phase.kind).toBe('playing');
    expect(play.contract!.doubling).toBe('none');
  });

  it('a Kontra goes to the declarer, who may say Re or play on', () => {
    const k = say(on(), 'double');
    expect(k.contract!.doubling).toBe('doubled');
    expect(k.phase).toMatchObject({ kind: 'trumpSelection', toAct: k.contract!.declarer });
    expect(offered(k)).toEqual(['pass', 'redouble']);
    expect(say(k, 'pass')).toMatchObject({ phase: { kind: 'playing' }, contract: { doubling: 'doubled' } });
    expect(say(k, 'redouble')).toMatchObject({ phase: { kind: 'playing' }, contract: { doubling: 'redoubled' } });
    // The second defender can still say it after the first has passed.
    expect(say(say(on(), 'pass'), 'double').contract!.doubling).toBe('doubled');
  });

  it('refuses a Re nobody doubled and a Kontra from the declarer', () => {
    expect(() => say(on(), 'redouble')).toThrow();
    expect(() => say(say(on(), 'double'), 'double')).toThrow();
  });

  it('the bots pass or double legally through whole matches, and the wire takes both calls', () => {
    for (const bot of [randomBot, tacticianBot]) {
      const out = playMatch(skat, [bot, bot, bot], 7, { houseRules: { [KONTRA]: true }, targetScore: 6 });
      expect(out.hands).toBe(6);
      expect(out.decided).toBe(true);
    }
    const msg = (kind: string) => ({ kind: 'move', playerId: 'p-1', seq: 1, basedOnStateVersion: 0, move: { kind: 'trumpCall', seat: 1, call: { kind } } });
    expect(parseClientMessage(msg('double')).ok).toBe(true);
    expect(parseClientMessage(msg('redouble')).ok).toBe(true);
  });

  it('a view rebuilt at the client offers the same answers', () => {
    const k = say(on(), 'double');
    const declarer = k.contract!.declarer;
    const again = reconstructStateFromPlayerView(projectHandFor(k, declarer));
    expect(legalTrumpCalls(again, declarer).map((x) => x.kind)).toEqual(['pass', 'redouble']);
    expect(again.contract!.doubling).toBe('doubled');
  });
});

describe('house rules and the match', () => {
  it('Ramsch plays a hand nobody bid on: jacks are trumps and the most points pays', () => {
    const s = calls(deal(3, rules({ [RAMSCH]: true })), pass, pass, pass);
    expect(s.phase.kind).toBe('playing');
    expect(s.contract ?? null).toBeNull();
    const end = playOut(s);
    const scores = skatHandScores(end);
    expect(scores.filter((x) => x !== 0).length).toBeGreaterThanOrEqual(1);
    const paid = scores.filter((x) => x < 0);
    // Somebody pays, unless one seat took every trick (a march scores for it).
    expect(paid.length > 0 || scores.some((x) => x === 120)).toBe(true);
  });

  it('a match is a number of deals, and the highest score wins', () => {
    expect(skat.matchLength).toBe('hands');
    expect(skat.defaultTargetScore).toBe(12);
    expect(skat.targetScorePresets).toEqual([6, 9, 12]);
    const out = playMatch(skat, [tacticianBot, tacticianBot, tacticianBot], 5);
    expect(out.hands).toBe(12);
    const best = Math.max(...out.match.cumulativeScores.slice(0, 3));
    expect(out.match.winners!.every((w) => out.match.cumulativeScores[w] === best)).toBe(true);
  });

  it('finalizeHand carries the scores and moves the deal on', () => {
    const match = rules();
    const end = playOut(declare(middlehandWins(deal(1, match)), { game: 'clubs', hand: true }));
    const next = finalizeHand(skat, end, match);
    expect(next.handNumber).toBe(match.handNumber + 1);
    expect(next.cumulativeScores.slice(0, 3)).toEqual(skatHandScores(end).slice(0, 3));
  });
});

describe('the wire', () => {
  it('sends the skat to the seat that took it and to nobody else', () => {
    const s = middlehandWins();
    const declarer = s.contract!.declarer;
    const other = SEATS.find((x) => x !== declarer)!;
    // Face down: nobody is sent it.
    for (const seat of SEATS) {
      const view = projectHandFor(s, seat);
      expect(view.kitty).toEqual({ count: 2 });
      for (const k of s.kitty!) expect(JSON.stringify(view)).not.toContain(`"${k.id}"`);
    }
    const took = act(s, { kind: 'takeKitty' });
    const [x, y] = took.hands[declarer]!;
    const laid = act(act(took, { kind: 'discard', card: x! }), { kind: 'discard', card: y! });
    const mine = projectHandFor(laid, declarer);
    const theirs = projectHandFor(laid, other);
    expect(mine.kitty?.cards?.map((k) => k.id)).toEqual([x!.id, y!.id]);
    expect(mine.kittySeenBy).toBe(declarer);
    expect(theirs.kitty).toEqual({ count: 2 });
    expect(theirs.kittySeenBy).toBe(declarer);
    expect(JSON.stringify(theirs)).not.toContain(x!.id);
    expect(JSON.stringify(projectForSpectator(laid))).not.toContain(x!.id);
  });

  it('a Hand game\'s declarer is never sent the skat it did not pick up', () => {
    const s = middlehandWins();
    const hand = declare(s, { game: 'grand', hand: true });
    for (const seat of SEATS) {
      const view = projectHandFor(hand, seat);
      expect(view.kitty).toEqual({ count: 2 });
      expect(view.kittySeenBy).toBeUndefined();
      for (const k of s.kitty!) expect(JSON.stringify(view)).not.toContain(`"${k.id}"`);
    }
  });

  it('a view rebuilt at the client offers the calls the server accepts', () => {
    const s = middlehandWins();
    const declarer = s.contract!.declarer;
    const rebuilt = reconstructStateFromPlayerView(projectHandFor(s, declarer));
    expect(legalTrumpCalls(rebuilt, declarer)).toEqual(legalTrumpCalls(s, declarer));
    const took = act(s, { kind: 'takeKitty' });
    const again = reconstructStateFromPlayerView(projectHandFor(took, declarer));
    expect(legalTrumpCalls(again, declarer).map((k) => (k.kind === 'discard' ? k.card.id : k.kind)).sort()).toEqual(
      legalTrumpCalls(took, declarer).map((k) => (k.kind === 'discard' ? k.card.id : k.kind)).sort(),
    );
  });

  it('accepts the two new calls and refuses a made-up game', () => {
    const msg = (callBody: unknown) => ({ kind: 'move', playerId: 'p-1', seq: 1, basedOnStateVersion: 0, move: { kind: 'trumpCall', seat: 1, call: callBody } });
    expect(parseClientMessage(msg({ kind: 'takeKitty' })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'declare', declaration: { game: 'grand', hand: true } })).ok).toBe(true);
    expect(parseClientMessage(msg({ kind: 'declare', declaration: { game: 'ramsch' } })).ok).toBe(false);
  });
});

describe('determinization and the bots', () => {
  it('a defender\'s sampled worlds keep the pack whole: thirty cards in hands and tricks, two in the skat', () => {
    const s = declare(middlehandWins(), { game: 'clubs', hand: true });
    const defender = SEATS.find((x) => x !== s.contract!.declarer)!;
    const world = determinize(skat, s, defender, mulberry32(9));
    expect(world.hands.map((h) => h.length)).toEqual([10, 10, 10, 0]);
    expect(world.kitty).toHaveLength(2);
    const ids = new Set([...world.hands.flat(), ...world.kitty!].map((k) => k.id));
    expect(ids.size).toBe(32);
    expect(world.hands[defender]).toEqual(s.hands[defender]);
  });

  it('the declarer who laid the skat away keeps it in every world', () => {
    const s = middlehandWins();
    const declarer = s.contract!.declarer;
    const took = act(s, { kind: 'takeKitty' });
    const [x, y] = took.hands[declarer]!;
    const playing = declare(act(act(took, { kind: 'discard', card: x! }), { kind: 'discard', card: y! }), { game: 'spades' });
    const world = determinize(skat, playing, declarer, mulberry32(4));
    expect(world.kitty!.map((k) => k.id)).toEqual([x!.id, y!.id]);
  });

  it('the bidder goes higher on a strong hand than on a weak one, and plans a discard and a game', () => {
    const strong = [c('clubs', J), c('spades', J), c('hearts', J), c('clubs', A), c('clubs', 10), c('clubs', K), c('clubs', Q), c('spades', A), c('hearts', A), c('diamonds', A)];
    const weak = [c('clubs', 7), c('clubs', 8), c('spades', 7), c('spades', 9), c('hearts', 8), c('hearts', 9), c('diamonds', 7), c('diamonds', Q), c('hearts', Q), c('spades', Q)];
    expect(skatMaxBid(strong, true)).toBeGreaterThanOrEqual(48);
    expect(skatMaxBid(weak, true)).toBeLessThan(18);
    const plans = skatPlans([...strong, c('diamonds', 7), c('diamonds', 8)], 18, true);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans.every((p) => p.discard.length === 2)).toBe(true);
  });

  it('every bot plays legal Skat to the end of a match, with and without the house rules', () => {
    for (const [i, bots] of [[tacticianBot, randomBot, tacticianBot], [forecasterBot, tacticianBot, tacticianBot]].entries()) {
      for (const on of [{}, { [RAMSCH]: true, [TOURNAMENT_SCORING]: true }]) {
        const out = playMatch(skat, bots, 11 + i, { targetScore: 3, houseRules: on });
        expect(out.hands).toBe(3);
        expect(out.decided).toBe(true);
      }
    }
  });
});
