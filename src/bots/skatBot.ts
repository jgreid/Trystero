// Skat: the bid, the skat (take it or play hand, what to lay away), the game
// announced and the card play shared by every bot but Random (the Forecaster
// and Strategist search over the card play). Loaded as a bot kit (botKits.ts).
//
// Judging a hand. A fitted model (bench/skat-calibrate.ts) gives the chance
// that ten cards win a named game once the skat is away: from the trumps and
// their jacks, the side aces and tens, the losers, the voids and the points
// laid away. With twelve cards in hand the bot tries every pair it could lay
// away in every game and keeps the best. Before the skat is seen it does the
// same over a sample of the skats that could be lying there, which gives for
// every bid the expected score of playing at it: it bids on while that beats
// passing.
//
// The play is about card points, one against two: the declarer draws trumps
// and cashes aces; the defenders put their aces and tens on each other's
// tricks and give the declarer nothing. A null turns it over: the declarer
// ducks, the defenders lead low.

import type { Call, Card, CardRanking, Declaration, HandState, Play, SeatIndex, Suit, TrumpCall } from '../core/types.js';
import { STANDARD_SUITS, auctionPairs, rankingOf, teamOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { buildDeck } from '../modules/deck.js';
import { mulberry32 } from '../modules/prng.js';
import {
  SKAT_32,
  SKAT_BASE,
  SKAT_NULL_RANKING,
  SKAT_RANKING,
  declaredValue,
  forehandOf,
  isJack,
  matadors,
  nullValue,
  skatCardPoints,
  skatMultiplier,
  skatPointsIn,
} from '../modules/skat.js';
import type { SkatGame } from '../modules/skat.js';
import { legalTrumpCalls, sameTrumpCall } from '../modules/trumpSelection.js';
import type { BotContext } from './types.js';

// ─── The hand's worth ───────────────────────────────────────────────────────

type TrumpGame = Exclude<SkatGame, 'null'>;
const TRUMP_GAMES: readonly TrumpGame[] = ['clubs', 'spades', 'hearts', 'diamonds', 'grand'];
const JACK_WEIGHT: Readonly<Record<string, number>> = { clubs: 4, spades: 3, hearts: 2, diamonds: 1 };

/**
 * What the model reads from ten cards played as `game` (a suit or grand):
 * trumps held, the jacks' weight (clubs 4 … diamonds 1), the trump ace and
 * ten, side aces, side tens beside their ace, side tens without it, side
 * losers (cards that are neither an ace nor a ten or king under their higher
 * cards), void side suits, the points laid away (in tens), and whether the
 * declarer leads.
 */
export function trumpGameFeatures(kept: readonly Card[], game: TrumpGame, banked: number, forehand: boolean): number[] {
  const jacks = kept.filter(isJack);
  const suitTrumps = game === 'grand' ? [] : kept.filter((c) => !isJack(c) && c.suit === game);
  let sideAces = 0;
  let tensWithAce = 0;
  let nakedTens = 0;
  let losers = 0;
  let voids = 0;
  for (const s of STANDARD_SUITS) {
    if (s === game) continue;
    const cards = kept.filter((c) => !isJack(c) && c.suit === s);
    if (cards.length === 0) {
      voids++;
      continue;
    }
    const has = (rank: number): boolean => cards.some((c) => c.rank === rank);
    if (has(14)) sideAces++;
    if (has(10)) {
      if (has(14)) tensWithAce++;
      else nakedTens++;
    }
    for (const c of cards) {
      if (c.rank === 14) continue;
      if (c.rank === 10 && has(14)) continue;
      if (c.rank === 13 && has(14) && has(10)) continue;
      losers++;
    }
  }
  return [
    jacks.length + suitTrumps.length,
    jacks.reduce((n, c) => n + (JACK_WEIGHT[c.suit] ?? 0), 0),
    suitTrumps.some((c) => c.rank === 14) ? 1 : 0,
    suitTrumps.some((c) => c.rank === 10) ? 1 : 0,
    sideAces,
    tensWithAce,
    nakedTens,
    losers,
    voids,
    banked / 10,
    forehand ? 1 : 0,
  ];
}

/**
 * What a defender reads from its own ten cards against `game` (a suit or
 * grand): trumps held, the jacks' weight, the trump ace and ten, side aces,
 * side tens, whether the game is played from the hand, how far above 18 the
 * bidding went (in tens), and the trumps held beyond three.
 */
export function kontraFeatures(cards: readonly Card[], game: TrumpGame, hand: boolean, bid: number): number[] {
  const jacks = cards.filter(isJack);
  const suitTrumps = game === 'grand' ? [] : cards.filter((c) => !isJack(c) && c.suit === game);
  const side = cards.filter((c) => !isJack(c) && c.suit !== game);
  return [
    jacks.length + suitTrumps.length,
    jacks.reduce((n, c) => n + (JACK_WEIGHT[c.suit] ?? 0), 0),
    suitTrumps.some((c) => c.rank === 14) ? 1 : 0,
    suitTrumps.some((c) => c.rank === 10) ? 1 : 0,
    side.filter((c) => c.rank === 14).length,
    side.filter((c) => c.rank === 10).length,
    hand ? 1 : 0,
    (bid - 18) / 10,
    Math.max(0, jacks.length + suitTrumps.length - 3),
  ];
}

/**
 * A null hand's danger, suit by suit. With the cards of a suit sorted low to
 * high (7 8 9 10 J Q K A), the lowest should be the 7, the next no higher
 * than the 9, the next no higher than the jack, and so on: every step a card
 * stands above that is a way to be made to take a trick. Returns the total
 * of those steps, the number of suits with any, and the worst single suit.
 */
export function nullFeatures(kept: readonly Card[], forehand: boolean): number[] {
  let risk = 0;
  let risky = 0;
  let worst = 0;
  for (const s of STANDARD_SUITS) {
    const ranks = kept.filter((c) => c.suit === s).map((c) => c.rank - 7).sort((a, b) => a - b);
    let r = 0;
    ranks.forEach((idx, i) => {
      r += Math.max(0, idx - 2 * i);
    });
    risk += r;
    if (r > 0) risky++;
    worst = Math.max(worst, r);
  }
  return [risk, risky, worst, forehand ? 1 : 0];
}

export interface SkatModel {
  /** Logistic models: chance of winning = σ(intercept + weights · features). */
  readonly suit: { readonly intercept: number; readonly weights: readonly number[] };
  readonly grand: { readonly intercept: number; readonly weights: readonly number[] };
  readonly nullGame: { readonly intercept: number; readonly weights: readonly number[] };
}

/** Fitted by bench/skat-calibrate.ts (see lab/bot-experiments.md). */
export const SKAT_MODEL: SkatModel = {
  // 24000 games, 44.3% won, log loss 0.403
  suit: { intercept: -10.491, weights: [1.075, 0.304, 0.95, 0.777, 1.734, 0.18, 1.13, -0.391, 1.271, 0.616, 0.358] },
  // 12000 games, 30.5% won, log loss 0.353
  grand: { intercept: -8.059, weights: [1.585, 0.126, 0, 0, 1.816, 0.473, 1.364, -0.28, 0.917, 0.751, 0.243] },
  // 12000 games, 24.4% won, log loss 0.371
  nullGame: { intercept: 2.323, weights: [-0.305, -0.121, -0.265, -0.526] },
};

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const dot = (w: readonly number[], x: readonly number[]): number => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);

/** The chance that `kept` wins `game` with `banked` points laid away. */
export function winChance(kept: readonly Card[], game: SkatGame, banked: number, forehand: boolean, model: SkatModel = SKAT_MODEL): number {
  if (game === 'null') return sigmoid(model.nullGame.intercept + dot(model.nullGame.weights, nullFeatures(kept, forehand)));
  const m = game === 'grand' ? model.grand : model.suit;
  return sigmoid(m.intercept + dot(m.weights, trumpGameFeatures(kept, game, banked, forehand)));
}

/** An open null is played against two defenders who see every card: only a hand with no way in is safe. */
const OUVERT_DISCOUNT = 0.55;

/**
 * A Grand's chance is marked down by this much when the games are compared.
 * Its double base value otherwise wins the comparison on hands a table would
 * play in a suit: unshaded, the bots named a Grand in 40 % of their games and
 * won 87 % of them; a club table names it in a quarter to three in ten and
 * wins about nine in ten. Measured with bench/skat-stats.ts (1,200 hands):
 * 0.04 → 35 %, 0.06 → 32 %, 0.08 → 27 % (this), 0.1 → 22 %, 0.2 → 5 %.
 */
const GRAND_SHADE = 0.08;

export interface SkatPlan {
  readonly declaration: Declaration;
  readonly discard: readonly Card[];
  /** The game's value before play (matadors and the game). */
  readonly value: number;
  readonly chance: number;
  /** Expected score: the value won, twice the value lost. */
  readonly expected: number;
}

const expectedScore = (value: number, chance: number): number => chance * value - (1 - chance) * 2 * value;

/** Every pair of `cards`. */
function pairs(cards: readonly Card[]): [Card, Card][] {
  const out: [Card, Card][] = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) out.push([cards[i]!, cards[j]!]);
  return out;
}

/**
 * With the skat in hand (twelve cards): the best two cards to lay away for
 * each game, and what the game then promises. `bid` rules out nothing here:
 * a game worth less than the bid is listed with its certain loss.
 */
export function skatPlans(twelve: readonly Card[], bid: number, forehand: boolean, model: SkatModel = SKAT_MODEL): SkatPlan[] {
  const plans: SkatPlan[] = [];
  const all = pairs(twelve);
  for (const game of TRUMP_GAMES) {
    // Matadors are counted over all twelve cards, whatever is laid away.
    const value = SKAT_BASE[game] * skatMultiplier(matadors(twelve, game).count);
    let best: { discard: [Card, Card]; chance: number } | null = null;
    for (const pair of all) {
      // A trump is never laid away, nor an ace.
      if (pair.some((c) => isJack(c) || c.suit === game || c.rank === 14)) continue;
      const kept = twelve.filter((c) => c !== pair[0] && c !== pair[1]);
      const chance = winChance(kept, game, skatPointsIn(pair), forehand, model);
      if (!best || chance > best.chance) best = { discard: pair, chance };
    }
    if (!best) {
      // Nothing but trumps and aces: lay away the two lowest cards.
      const low = [...twelve].sort((a, b) => SKAT_RANKING.rankValue(a, null) - SKAT_RANKING.rankValue(b, null)).slice(0, 2) as [Card, Card];
      const kept = twelve.filter((c) => c !== low[0] && c !== low[1]);
      best = { discard: low, chance: winChance(kept, game, skatPointsIn(low), forehand, model) };
    }
    const chance = value >= bid ? best.chance : 0;
    plans.push({ declaration: { game }, discard: best.discard, value, chance, expected: value >= bid ? expectedScore(value, game === 'grand' ? chance - GRAND_SHADE : chance) : -2 * SKAT_BASE[game] * Math.ceil(bid / SKAT_BASE[game]) });
  }
  let bestNull: { discard: [Card, Card]; chance: number } | null = null;
  for (const pair of all) {
    const kept = twelve.filter((c) => c !== pair[0] && c !== pair[1]);
    const chance = winChance(kept, 'null', 0, forehand, model);
    if (!bestNull || chance > bestNull.chance) bestNull = { discard: pair, chance };
  }
  if (bestNull) {
    for (const ouvert of [false, true]) {
      const declaration: Declaration = ouvert ? { game: 'null', ouvert: true } : { game: 'null' };
      const value = nullValue(declaration);
      const safe = bestNull.chance > 0.97;
      const raw = ouvert ? (safe ? bestNull.chance : bestNull.chance * OUVERT_DISCOUNT) : bestNull.chance;
      const chance = value >= bid ? raw : 0;
      plans.push({ declaration, discard: bestNull.discard, value, chance, expected: expectedScore(value, chance) });
    }
  }
  return plans;
}

/** The plan to follow with twelve cards and a bid to meet. */
export function bestSkatPlan(twelve: readonly Card[], bid: number, forehand: boolean, model: SkatModel = SKAT_MODEL): SkatPlan {
  const plans = skatPlans(twelve, bid, forehand, model);
  return plans.reduce((a, b) => (b.expected > a.expected ? b : a));
}

// ─── The bid ────────────────────────────────────────────────────────────────

export interface SkatBidParams {
  /** Skats sampled to judge a hand before the skat is seen. */
  readonly samples: number;
  /** Expected score a bid must promise to be made (passing scores nothing, but lets someone else play). */
  readonly margin: number;
}
export const DEFAULT_SKAT_BID: SkatBidParams = { samples: 16, margin: 0 };

const SKAT_DECK = buildDeck(SKAT_32);
const idsOf = (cards: readonly Card[]): string => cards.map((c) => c.id).sort().join(',');
const seedOf = (key: string): number => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
};

const bidCache = new Map<string, number>();

/**
 * The highest number this hand should bid to: the largest bid at which the
 * expected score of playing, over the skats that might be lying there, still
 * clears the margin. 0: pass. The same hand always gets the same answer (the
 * skats are sampled from a seed made of the cards), so a seat does not
 * change its mind between one call of the bidding and the next.
 */
export function skatMaxBid(hand: readonly Card[], forehand: boolean, params: SkatBidParams = DEFAULT_SKAT_BID, model: SkatModel = SKAT_MODEL): number {
  const key = `${idsOf(hand)}|${forehand ? 1 : 0}|${params.samples}|${params.margin}`;
  const cached = model === SKAT_MODEL ? bidCache.get(key) : undefined;
  if (cached !== undefined) return cached;
  const held = new Set(hand.map((c) => c.id));
  const unseen = SKAT_DECK.filter((c) => !held.has(c.id));
  const rng = mulberry32(seedOf(key));
  const sampled: SkatPlan[][] = [];
  for (let k = 0; k < params.samples; k++) {
    const i = rng.nextInt(unseen.length);
    let j = rng.nextInt(unseen.length - 1);
    if (j >= i) j++;
    sampled.push(skatPlans([...hand, unseen[i]!, unseen[j]!], 0, forehand, model));
  }
  // The candidate bids are the values the sampled games come to.
  const candidates = [...new Set(sampled.flatMap((plans) => plans.map((p) => p.value)))].sort((a, b) => b - a);
  let max = 0;
  for (const bid of candidates) {
    let total = 0;
    for (const plans of sampled) {
      let best = -Infinity;
      for (const p of plans) {
        const e = p.value >= bid ? p.expected : -2 * bid;
        if (e > best) best = e;
      }
      total += best;
    }
    if (total / sampled.length > params.margin) {
      max = bid;
      break;
    }
  }
  if (model === SKAT_MODEL) {
    if (bidCache.size > 4000) bidCache.clear();
    bidCache.set(key, max);
  }
  return max;
}

export function makeSkatBidder(params: SkatBidParams = DEFAULT_SKAT_BID, model: SkatModel = SKAT_MODEL): (ctx: BotContext) => Call {
  return (ctx) => {
    const { state, def, seat } = ctx;
    const pass: Call = { kind: 'pass' };
    if (state.phase.kind !== 'auction' || !def.auction) return pass;
    const pairing = auctionPairs(def);
    const legal = protocolLegalCalls(def.auction, state.phase, teamOf(pairing, seat), pairing, state.houseRules);
    // The lowest bid on offer: the next number up, or the number to hold.
    const lowest = legal.find((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    if (!lowest) return pass;
    const max = skatMaxBid(state.hands[seat] ?? [], seat === forehandOf(state.dealer), params, model);
    return lowest.level <= max ? lowest : pass;
  };
}

export const skatCall: (ctx: BotContext) => Call = makeSkatBidder();

// ─── The skat and the announcement ──────────────────────────────────────────

/** A hand this sure of itself is played without the skat, for the extra multiplier. */
const HAND_GAME_CHANCE = 0.93;

/** The game to play from the hand as dealt, if one is good enough to leave the skat lying. */
function handGame(hand: readonly Card[], bid: number, forehand: boolean, model: SkatModel): Declaration | null {
  let best: { declaration: Declaration; expected: number } | null = null;
  for (const game of TRUMP_GAMES) {
    const declaration: Declaration = { game, hand: true };
    const value = declaredValue(hand, declaration);
    if (value < bid) continue;
    // The skat's points are the declarer's all the same: on average seven or eight.
    const chance = winChance(hand, game, 7, forehand, model);
    if (chance < HAND_GAME_CHANCE) continue;
    const expected = expectedScore(value, chance);
    if (!best || expected > best.expected) best = { declaration, expected };
  }
  const nullChance = winChance(hand, 'null', 0, forehand, model);
  if (nullChance > 0.97) {
    const declaration: Declaration = { game: 'null', hand: true, ouvert: true };
    const value = nullValue(declaration);
    if (value >= bid && (!best || expectedScore(value, nullChance) > best.expected)) return declaration;
  }
  return best?.declaration ?? null;
}

// ─── Kontra and Re (the `kontra` house rule) ────────────────────────────────

/** Logistic: the chance the declarer loses a suit game, from one defender's cards (`kontraFeatures`). */
export interface KontraModel {
  readonly suit: { readonly intercept: number; readonly weights: readonly number[] };
}

/** Fitted by bench/skat-kontra.ts (see lab/bot-experiments.md). */
export const KONTRA_MODEL: KontraModel = {
  // 17432 defender hands, the declarer lost 20.3%, log loss 0.476
  suit: { intercept: -1.798, weights: [-0.084, 0.035, 0.022, 0.135, 0.181, 0.143, -1.862, 0.089, 1.028] },
};

/**
 * A defender says Kontra to a suit game it gives better than an even chance
 * of failing: in the fit that is about one defender hand in forty, right
 * nearly six times in ten. One hand says too little about a grand (lost one
 * time in eleven) or a null to double either.
 */
const KONTRA_AT = 0.5;
/** The declarer answers Re only on a game its own model calls all but certain. */
const RE_AT = 0.92;

/** The challenge after the game is announced: `double`, `redouble` or `pass`. */
function skatChallenge(state: HandState, seat: SeatIndex, model: SkatModel): TrumpCall['kind'] {
  const contract = state.contract;
  const d = contract?.declared;
  if (!contract || !d || d.game === 'null') return 'pass';
  const hand = state.hands[seat] ?? [];
  if (seat === contract.declarer) {
    const banked = state.kittySeenBy === seat ? skatPointsIn(state.kitty ?? []) : 0;
    return winChance(hand, d.game, banked, seat === forehandOf(state.dealer), model) >= RE_AT ? 'redouble' : 'pass';
  }
  if (d.game === 'grand') return 'pass';
  const m = KONTRA_MODEL.suit;
  return sigmoid(m.intercept + dot(m.weights, kontraFeatures(hand, d.game, d.hand === true, contract.level))) >= KONTRA_AT ? 'double' : 'pass';
}

export function makeSkatDeclarer(model: SkatModel = SKAT_MODEL): (ctx: BotContext) => TrumpCall {
  return ({ state, seat }) => {
    const legal = legalTrumpCalls(state, seat);
    const first = legal[0];
    if (!first) throw new Error('skatTrumpCall: not this seat\'s call');
    if (state.phase.kind !== 'trumpSelection') return first;
    const hand = state.hands[seat] ?? [];
    const bid = state.contract?.level ?? 0;
    const forehand = seat === forehandOf(state.dealer);
    const offer = (call: TrumpCall): TrumpCall => legal.find((c) => sameTrumpCall(c, call)) ?? first;
    if (state.phase.challenge !== undefined) {
      const say = skatChallenge(state, seat, model);
      return legal.find((c) => c.kind === say) ?? first;
    }
    // The skat still lies there: play from the hand, or pick it up.
    if (legal.some((c) => c.kind === 'takeKitty')) {
      const declaration = handGame(hand, bid, forehand, model);
      return declaration ? offer({ kind: 'declare', declaration }) : offer({ kind: 'takeKitty' });
    }
    // Twelve cards between the hand and what is already laid away: the plan is the same at every step.
    const away = state.kitty ?? [];
    const plan = bestSkatPlan([...hand, ...away], bid, forehand, model);
    if (state.phase.awaitingDiscard) {
      const next = plan.discard.find((c) => hand.some((h) => h.id === c.id));
      return next ? offer({ kind: 'discard', card: next }) : first;
    }
    return offer({ kind: 'declare', declaration: plan.declaration });
  };
}

export const skatTrumpCall: (ctx: BotContext) => TrumpCall = makeSkatDeclarer();

// ─── The play ───────────────────────────────────────────────────────────────

function currentWinner(plays: readonly Play[], lead: Suit | null, trump: Suit | null, ranking: CardRanking): Play | null {
  let best: Play | null = null;
  const eff = (c: Card): Suit => ranking.effectiveSuit(c, trump);
  const val = (c: Card): number => ranking.rankValue(c, trump);
  const beats = (card: Card, over: Card): boolean => {
    if (eff(card) === eff(over)) return val(card) > val(over);
    if (trump !== null && eff(card) === trump) return true;
    return false;
  };
  for (const p of plays) {
    if (best === null) {
      best = p;
      continue;
    }
    // Only a card of the suit led or a trump can take the lead over.
    const live = eff(p.card) === lead || (trump !== null && eff(p.card) === trump);
    if (live && beats(p.card, best.card)) best = p;
  }
  return best;
}

export function skatCard(ctx: BotContext, legal: readonly Card[]): Card {
  const { state, def, seat } = ctx;
  const first = legal[0]!;
  if (state.phase.kind !== 'playing') return first;
  const ranking = rankingOf(def, state);
  // The suit that wins like trumps: the trump suit, or the jacks alone in a grand (and in Ramsch).
  const trump: Suit | null = state.trump.suit ?? ranking.trumpWhenNoTrump ?? null;
  const eff = (c: Card): Suit => ranking.effectiveSuit(c, state.trump.suit);
  const val = (c: Card): number => ranking.rankValue(c, state.trump.suit);
  const points = skatCardPoints;
  const hand = state.hands[seat] ?? [];
  const plays = state.phase.trick.plays;
  const contract = state.contract ?? null;
  const declarer = contract?.declarer ?? null;
  const game = contract?.declared?.game ?? null;

  // What I have not seen: the pack less my hand, the tricks, the table, and the skat if I laid it away.
  const seen = new Set<string>(hand.map((c) => c.id));
  for (const t of state.completedTricks) for (const p of t.plays) seen.add(p.card.id);
  for (const p of plays) seen.add(p.card.id);
  if (state.kittySeenBy === seat) for (const c of state.kitty ?? []) seen.add(c.id);
  if (state.exposedSeat != null && state.exposedSeat !== seat) for (const c of state.hands[state.exposedSeat]) seen.add(c.id);
  const unseen = SKAT_DECK.filter((c) => !seen.has(c.id));
  const outIn = (suit: Suit): number => unseen.filter((c) => eff(c) === suit).length;
  const outAbove = (card: Card): number => unseen.filter((c) => eff(c) === eff(card) && val(c) > val(card)).length;
  const outBelow = (card: Card): number => unseen.filter((c) => eff(c) === eff(card) && val(c) < val(card)).length;

  // Who has shown out of what.
  const voidIn = new Set<string>();
  const note = (trickPlays: readonly Play[], lead: Suit | null): void => {
    if (lead === null) return;
    for (const p of trickPlays) if (eff(p.card) !== lead) voidIn.add(`${p.seat}-${lead}`);
  };
  for (const t of state.completedTricks) note(t.plays, t.leadSuit);
  note(plays, state.phase.trick.leadSuit);
  const isVoid = (s: SeatIndex, suit: Suit): boolean => voidIn.has(`${s}-${suit}`);

  const others = ([1, 2] as const).map((k) => ((seat + k) % 3) as SeatIndex);
  const yetToPlay = others.filter((s) => !plays.some((p) => p.seat === s));
  const isTrump = (c: Card): boolean => trump !== null && eff(c) === trump;
  const power = (c: Card): number => val(c) + (isTrump(c) ? 20 : 0);
  const byPower = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) => power(a) - power(b));
  const lowest = (cards: readonly Card[]): Card => byPower(cards)[0] ?? first;
  const highest = (cards: readonly Card[]): Card => byPower(cards)[cards.length - 1] ?? first;
  /** The card that gives least away: no points, then little power. */
  const cheapest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(a) * 3 + power(a) * 0.1 - (points(b) * 3 + power(b) * 0.1))[0] ?? first;
  /** The card to feed a trick the side is winning: the most points, a side card before a trump. */
  const richest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(b) * 3 - power(b) * 0.1 - (points(a) * 3 - power(a) * 0.1))[0] ?? first;
  const lead = state.phase.trick.leadSuit;
  const winning = currentWinner(plays, lead, trump, ranking);
  const winners = winning ? legal.filter((c) => (eff(c) === lead || isTrump(c)) && currentWinner([...plays, { seat, card: c }], lead, trump, ranking)?.seat === seat) : [];

  // ── Null: the declarer must take no trick ──
  if (game === 'null') {
    if (seat === declarer) {
      if (plays.length === 0) {
        // Lead the card least likely to hold the trick: most cards still out below it are bad, so fewest.
        return [...legal].sort((a, b) => outBelow(a) - outBelow(b) || val(a) - val(b))[0] ?? first;
      }
      const under = legal.filter((c) => !winners.includes(c));
      // Duck with the highest card that stays under; shed the most dangerous card when void.
      if (under.length > 0) {
        const following = under.some((c) => eff(c) === lead);
        return following ? highest(under) : [...under].sort((a, b) => outBelow(b) - outBelow(a) || val(b) - val(a))[0]!;
      }
      return lowest(legal);
    }
    // A defender: get under the declarer, and lead what the declarer may have to take.
    const declarerPlayed = plays.find((p) => p.seat === declarer);
    if (plays.length === 0) {
      const low = [...legal].sort((a, b) => val(a) - val(b) || outIn(eff(b)) - outIn(eff(a)));
      const open = low.filter((c) => declarer === null || !isVoid(declarer, eff(c)));
      return open[0] ?? low[0] ?? first;
    }
    if (declarerPlayed && winning?.seat === declarer) {
      // The declarer is winning it: stay under if I can.
      const under = legal.filter((c) => !winners.includes(c));
      if (under.length > 0) return under.some((c) => eff(c) === lead) ? highest(under) : highest(under);
      return highest(legal);
    }
    if (declarerPlayed) return highest(legal); // the declarer is under already: unload a high card
    // The declarer plays after me: keep the trick low for it to climb over.
    const follow = legal.filter((c) => eff(c) === lead);
    return follow.length > 0 ? lowest(follow) : highest(legal);
  }

  // ── Ramsch: nobody wants points ──
  if (contract === null) {
    if (plays.length === 0) return [...legal].sort((a, b) => outBelow(a) - outBelow(b) || points(a) - points(b))[0] ?? first;
    const under = legal.filter((c) => !winners.includes(c));
    if (under.length > 0) return [...under].sort((a, b) => points(b) - points(a) || power(b) - power(a))[0]!;
    // Forced to win: last to play takes it with the biggest card, otherwise the smallest.
    return yetToPlay.length === 0 ? highest(legal) : lowest(legal);
  }

  // ── A suit game or a grand ──
  const iDeclare = seat === declarer;
  const foes = iDeclare ? others : others.filter((s) => s === declarer);
  const partner = iDeclare ? null : (others.find((s) => s !== declarer) ?? null);
  const trumpsOut = trump === null ? 0 : outIn(trump);
  const foeMayHoldTrump = trump !== null && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump));
  /** Could a foe trump a lead of `suit`? */
  const mayBeTrumped = (suit: Suit): boolean =>
    trump !== null && suit !== trump && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump) && (isVoid(f, suit) || outIn(suit) === 0));
  const trickPoints = plays.reduce((n, p) => n + points(p.card), 0);

  if (plays.length === 0) {
    const myTrumps = legal.filter(isTrump);
    const side = legal.filter((c) => !isTrump(c));
    const bosses = side.filter((c) => outAbove(c) === 0 && !mayBeTrumped(eff(c)));
    const topTrump = myTrumps.length > 0 ? highest(myTrumps) : undefined;
    const bossTrump = topTrump && outAbove(topTrump) === 0 ? topTrump : undefined;
    if (iDeclare) {
      // Draw trumps while the defenders hold any: from the top with the boss, else a low one to force theirs out.
      if (foeMayHoldTrump && myTrumps.length > 0 && myTrumps.length >= Math.min(trumpsOut, 2)) {
        if (bossTrump) return bossTrump;
        const cheap = myTrumps.filter((c) => points(c) < 10);
        if (myTrumps.length > trumpsOut || cheap.length >= 2) return lowest(cheap.length > 0 ? cheap : myTrumps);
      }
      const cash = [...bosses].sort((a, b) => points(b) - points(a) || outIn(eff(b)) - outIn(eff(a)))[0];
      if (cash) return cash;
      if (bossTrump && side.length === 0) return bossTrump;
      // A loser from the shortest side suit, giving away as little as possible.
      const len = (s: Suit): number => side.filter((c) => eff(c) === s).length;
      const quiet = [...side].sort((a, b) => points(a) - points(b) || len(eff(a)) - len(eff(b)) || val(a) - val(b))[0];
      return quiet ?? cheapest(legal);
    }
    // A defender leading. An ace that will stand is cashed, a suit the declarer trumps is left alone.
    const cash = [...bosses].sort((a, b) => points(b) - points(a))[0];
    if (cash && declarer !== null && !isVoid(declarer, eff(cash))) return cash;
    const len = (s: Suit): number => side.filter((c) => eff(c) === s).length;
    const safeSide = side.filter((c) => declarer === null || !isVoid(declarer, eff(c)) || points(c) === 0);
    // With the declarer playing last ("short way"), lead from length; with the declarer in the middle, from shortness.
    const declarerLast = declarer !== null && (seat + 2) % 3 === declarer;
    const pool = safeSide.length > 0 ? safeSide : side;
    if (pool.length > 0) {
      return [...pool].sort(
        (a, b) => points(a) - points(b) || (declarerLast ? len(eff(b)) - len(eff(a)) : len(eff(a)) - len(eff(b))) || val(a) - val(b),
      )[0]!;
    }
    return cheapest(legal);
  }

  // Following.
  const last = yetToPlay.length === 0;
  /** Will `card`, winning now, still be winning when the trick ends? */
  const holds = (card: Card): boolean => {
    if (last) return true;
    const threats = yetToPlay.filter((s) => (iDeclare ? true : s === declarer));
    if (threats.length === 0) return true;
    if (isTrump(card)) return outAbove(card) === 0 || threats.every((f) => trump !== null && isVoid(f, trump));
    if (outAbove(card) > 0 && threats.some((f) => !isVoid(f, eff(card)))) return false;
    return !(trump !== null && trumpsOut > 0 && threats.some((f) => isVoid(f, eff(card)) && !isVoid(f, trump)));
  };
  const ours = winning !== null && !iDeclare && winning.seat === partner;

  if (ours && winning) {
    // Partner's trick. If it will stand, feed it; if the declarer may still take it, win it myself when I can for sure.
    const stands = last || (declarer !== null && plays.some((p) => p.seat === declarer)) || holds(winning.card);
    if (stands) return richest(legal.filter((c) => !isTrump(c)).length > 0 ? legal.filter((c) => !isTrump(c)) : legal);
    const sure = winners.filter(holds);
    if (sure.length > 0) return richest(sure);
    return cheapest(legal);
  }
  if (winners.length > 0) {
    const followers = winners.filter((c) => !isTrump(c));
    if (last) {
      // Last to play: take it with the card that banks most, keeping trumps for when they are needed.
      if (followers.length > 0) return richest(followers);
      // Trumping in: worth it for points or for the lead; a cheap trump unless the ten or ace is safe to bank.
      if (trickPoints > 0 || iDeclare) return lowest(winners);
      return cheapest(legal);
    }
    const sure = winners.filter(holds);
    if (sure.length > 0) {
      const sureFollowers = sure.filter((c) => !isTrump(c));
      return sureFollowers.length > 0 ? richest(sureFollowers) : lowest(sure);
    }
    // Nothing is sure. A defender in front of the declarer plays low and lets partner deal with it; the declarer risks a cheap winner on a trick with points.
    if (trickPoints >= 10 || (!iDeclare && partner !== null && !yetToPlay.includes(partner))) return cheapest(winners);
    return cheapest(legal);
  }
  // Cannot win it. A defender whose partner has yet to play and may well win feeds nothing yet; otherwise give the least.
  return cheapest(legal);
}

// For the calibration bench: the null ranking's danger and the trump ladder live here, re-exported for it.
export { SKAT_NULL_RANKING };
