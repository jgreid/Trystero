// Skat's rules as pure pieces (International Skat Order, the rules the German
// and international associations unified on 1 January 1999): the 32-card
// pack, the jacks-on-top ranking, the card points, the ladder of bid values,
// the bidding between forehand, middlehand and rearhand, the game values
// (matadors and multipliers, the fixed null values), the hand scoring and the
// search bots' reward. Wired together by games/skat.ts; nothing here names
// the game to the engine.
//
// The table has four chairs and Skat uses three (`seatCount: 3`), so every
// seat sum here is modulo three.

import type {
  AuctionPhase,
  AuctionProtocol,
  Call,
  Card,
  CardRanking,
  Contract,
  Declaration,
  HandState,
  HouseRules,
  SeatedCall,
  SeatIndex,
  StandardSuit,
  Suit,
} from '../core/types.js';
import { STANDARD_RANKING, STANDARD_SUITS } from '../core/types.js';
import type { DeckConfig } from './deck.js';
import { declarationName, isSuitGame } from './declaration.js';
import type { ScoringStage } from './scoring.js';

// ─── Pack and seats ─────────────────────────────────────────────────────────

/** Seven to ace in every suit: 32 cards, ten each and two in the skat. */
export const SKAT_32: DeckConfig = { rankRange: [7, 14] };
export const SKAT_HAND_SIZE = 10;
export const SKAT_SIZE = 2;

const SEATS3: readonly SeatIndex[] = [0, 1, 2];
const next3 = (s: SeatIndex): SeatIndex => ((s + 1) % 3) as SeatIndex;
const prev3 = (s: SeatIndex): SeatIndex => ((s + 2) % 3) as SeatIndex;

/** Forehand sits at the dealer's left, leads to the first trick and is bid to first. */
export const forehandOf = (dealer: SeatIndex): SeatIndex => next3(dealer);
/** Middlehand sits next and opens the bidding. With three at the table the dealer is rearhand. */
export const middlehandOf = (dealer: SeatIndex): SeatIndex => next3(next3(dealer));

// ─── Ranking and card points ────────────────────────────────────────────────

const JACK = 11;
const TEN = 10;
export const isJack = (card: Card): boolean => card.rank === JACK;

/** The jacks rank clubs, spades, hearts, diamonds, whatever the trump suit. */
const JACK_ORDER: Readonly<Record<string, number>> = { clubs: 3, spades: 2, hearts: 1, diamonds: 0 };

/**
 * Suit games and grand: the four jacks are the top trumps (in a grand, the
 * only ones: a suit of their own that wins like a trump), and in every suit
 * the ten ranks just under the ace. Also how a hand is sorted before a game
 * is named, and how Ramsch is played.
 */
export const SKAT_RANKING: CardRanking = Object.freeze({
  effectiveSuit: (card: Card, trump: Suit | null): Suit => (isJack(card) ? (trump ?? 'joker') : card.suit),
  rankValue: (card: Card): number => (isJack(card) ? 100 + (JACK_ORDER[card.suit] ?? 0) : card.rank === TEN ? 13.5 : card.rank),
  trumpWhenNoTrump: 'joker',
});

/** Null: no trumps, and the cards rank as printed (A K Q J 10 9 8 7), the jacks back in their suits. */
export const SKAT_NULL_RANKING: CardRanking = STANDARD_RANKING;

export const skatRankingFor = (hand: Pick<HandState, 'contract'>): CardRanking =>
  hand.contract?.declared?.game === 'null' ? SKAT_NULL_RANKING : SKAT_RANKING;

/** Ace 11, ten 10, king 4, queen 3, jack 2: 120 in the pack. */
export function skatCardPoints(card: Card): number {
  switch (card.rank) {
    case 14: return 11;
    case 10: return 10;
    case 13: return 4;
    case 12: return 3;
    case 11: return 2;
    default: return 0;
  }
}
export const skatPointsIn = (cards: readonly Card[]): number => cards.reduce((n, c) => n + skatCardPoints(c), 0);

// ─── Game values ────────────────────────────────────────────────────────────

export type SkatGame = Declaration['game'];

export const SKAT_BASE: Readonly<Record<Exclude<SkatGame, 'null'>, number>> = { diamonds: 9, hearts: 10, spades: 11, clubs: 12, grand: 24 };

/** A null game has a fixed value. */
export function nullValue(d: Pick<Declaration, 'hand' | 'ouvert'>): number {
  return d.ouvert ? (d.hand ? 59 : 46) : d.hand ? 35 : 23;
}

/** The trumps of `game`, top down: the four jacks, then (a suit game) the suit from the ace. */
function trumpLadder(game: Exclude<SkatGame, 'null'>): readonly { suit: StandardSuit; rank: number }[] {
  const jacks = (['clubs', 'spades', 'hearts', 'diamonds'] as const).map((suit) => ({ suit, rank: JACK }));
  if (game === 'grand') return jacks;
  return [...jacks, ...[14, 10, 13, 12, 9, 8, 7].map((rank) => ({ suit: game, rank }))];
}

/**
 * Matadors: the run of top trumps from the jack of clubs down that one side
 * holds unbroken. Holding the jack of clubs you play "with" as many as you
 * hold in a row; lacking it, "without" as many as you lack in a row. Counted
 * over the declarer's cards and the skat together.
 */
export function matadors(cards: readonly Card[], game: Exclude<SkatGame, 'null'>): { readonly with: boolean; readonly count: number } {
  const held = (t: { suit: StandardSuit; rank: number }): boolean => cards.some((c) => c.suit === t.suit && c.rank === t.rank);
  const ladder = trumpLadder(game);
  const withTop = held(ladder[0]!);
  let count = 0;
  for (const t of ladder) {
    if (held(t) !== withTop) break;
    count++;
  }
  return { with: withTop, count };
}

/** The multiplier's parts beyond the matadors: the game itself, and each extra earned or staked. */
export interface SkatExtras {
  readonly hand?: boolean;
  readonly schneider?: boolean;
  readonly schneiderAnnounced?: boolean;
  readonly schwarz?: boolean;
  readonly schwarzAnnounced?: boolean;
  readonly ouvert?: boolean;
}

export const skatMultiplier = (mats: number, x: SkatExtras = {}): number =>
  mats + 1 + (x.hand ? 1 : 0) + (x.schneider ? 1 : 0) + (x.schneiderAnnounced ? 1 : 0) + (x.schwarz ? 1 : 0) + (x.schwarzAnnounced ? 1 : 0) + (x.ouvert ? 1 : 0);

/**
 * What `declaration` is worth with `cards` (the declarer's ten and the skat)
 * before a card is played: matadors, the game, and what was announced. The
 * play can only add to it (schneider, schwarz).
 */
export function declaredValue(cards: readonly Card[], d: Declaration): number {
  if (d.game === 'null') return nullValue(d);
  const m = matadors(cards, d.game);
  return SKAT_BASE[d.game] * skatMultiplier(m.count, {
    hand: d.hand === true,
    schneider: d.schneider === true,
    schneiderAnnounced: d.schneider === true,
    schwarz: d.schwarz === true,
    schwarzAnnounced: d.schwarz === true,
    ouvert: d.ouvert === true,
  });
}

/** Every number a game can come to, ascending: the only bids there are. 18 is the least (diamonds, with or without one). */
export const SKAT_BID_VALUES: readonly number[] = (() => {
  const values = new Set<number>([23, 35, 46, 59]);
  for (const suit of STANDARD_SUITS) for (let m = 2; m <= 18; m++) values.add(SKAT_BASE[suit] * m);
  for (let m = 2; m <= 11; m++) values.add(SKAT_BASE.grand * m);
  return [...values].sort((a, b) => a - b);
})();

// ─── The bidding ────────────────────────────────────────────────────────────
//
// Middlehand bids to forehand: each number middlehand names, forehand either
// holds ("yes": forehand would play at that number too) or passes. Whoever
// drops out first is out for good. Rearhand then bids on to the survivor in
// the same way. The last one in plays, at the last number named. If
// middlehand and rearhand both pass without a bid, forehand may play at 18 or
// pass, and the hand is thrown in.
//
// A bid is a `Call` of kind 'bid' whose level is the number (its strain is a
// placeholder: no game is named until the bidding is over). A hold is a bid
// at the standing number by the seat being bid to.

export interface SkatAuctionState {
  /** Whose call it is, or null when the bidding is over. */
  readonly toCall: SeatIndex | null;
  /** What that seat is doing: naming a higher number, answering one, or (forehand, alone) taking 18. */
  readonly role: 'bid' | 'answer' | 'last' | null;
  /** The last number named, 0 before any. */
  readonly standing: number;
  /** Who plays, once the bidding is over (null: thrown in, or not over). */
  readonly declarer: SeatIndex | null;
  /** The seat being bid to and the seat bidding to it, while two are still at it. */
  readonly listener: SeatIndex | null;
  readonly speaker: SeatIndex | null;
}

/** Replay the calls. `first` is middlehand, who opens. */
export function skatAuction(calls: readonly SeatedCall[], first: SeatIndex): SkatAuctionState {
  const middle = first;
  const fore = prev3(middle);
  const rear = next3(middle);
  let stage = 1 as 1 | 2 | 3 | 4;
  let speaker = middle;
  let listener = fore;
  let turn: 'bid' | 'answer' = 'bid';
  let standing = 0;
  let declarer: SeatIndex | null = null;
  const survive = (survivor: SeatIndex): void => {
    if (stage === 1) {
      stage = 2;
      speaker = rear;
      listener = survivor;
      turn = 'bid';
    } else if (standing > 0) {
      stage = 4;
      declarer = survivor;
    } else {
      stage = 3; // nobody bid: forehand alone
    }
  };
  for (const { call } of calls) {
    if (stage === 4) break;
    if (stage === 3) {
      stage = 4;
      if (call.kind === 'bid') {
        standing = call.level;
        declarer = fore;
      }
      continue;
    }
    if (call.kind === 'bid') {
      standing = call.level;
      turn = turn === 'bid' ? 'answer' : 'bid';
    } else {
      survive(turn === 'bid' ? listener : speaker);
    }
  }
  if (stage === 4) return { toCall: null, role: null, standing, declarer, listener: null, speaker: null };
  if (stage === 3) return { toCall: fore, role: 'last', standing, declarer: null, listener: null, speaker: null };
  return { toCall: turn === 'bid' ? speaker : listener, role: turn, standing, declarer: null, listener, speaker };
}

/** Middlehand, read back from the phase: the first caller. */
const firstOf = (phase: AuctionPhase): SeatIndex => phase.calls[0]?.seat ?? phase.toCall;

const LEAST_BID = SKAT_BID_VALUES[0]!;

export function isLegalSkatCall(phase: AuctionPhase, call: Call): boolean {
  if (call.kind === 'pass') return true;
  if (call.kind !== 'bid' || call.strain !== 'notrump' || call.direction !== undefined || call.misere !== undefined) return false;
  const a = skatAuction(phase.calls, firstOf(phase));
  if (a.role === 'answer') return call.level === a.standing;
  if (a.role === 'last') return call.level === LEAST_BID;
  return a.role === 'bid' && call.level > a.standing && SKAT_BID_VALUES.includes(call.level);
}

export const SKAT_CALLS: readonly Call[] = [
  { kind: 'pass' },
  ...SKAT_BID_VALUES.map((level): Call => ({ kind: 'bid', level, strain: 'notrump' })),
];

/** One line per game on what the cards are worth as they lie (the skat may change the matadors). */
export interface SkatHandWorth {
  readonly game: SkatGame;
  readonly value: number;
  /** "with 2", "without 1"; absent for null. */
  readonly matadors?: { readonly with: boolean; readonly count: number };
}

/** What each game would come to on these cards alone: matadors plus one for the game. */
export function skatHandWorth(hand: readonly Card[]): readonly SkatHandWorth[] {
  const out: SkatHandWorth[] = [];
  for (const game of ['clubs', 'spades', 'hearts', 'diamonds', 'grand'] as const) {
    const m = matadors(hand, game);
    out.push({ game, value: SKAT_BASE[game] * skatMultiplier(m.count), matadors: m });
  }
  out.push({ game: 'null', value: nullValue({}) });
  return out;
}

const GAME_MARK: Readonly<Record<SkatGame, string>> = { clubs: '♣', spades: '♠', hearts: '♥', diamonds: '♦', grand: 'Grand', null: 'Null' };
export const skatGameMark = (game: SkatGame): string => GAME_MARK[game];

/** "With 2. Worth if won: ♣ 36 · ♠ 33 · ♥ 30 · ♦ 27 · Grand 72 · Null 23". */
export function skatHandNote(hand: readonly Card[]): string {
  if (hand.length === 0) return '';
  const worth = skatHandWorth(hand);
  // The value is the prize, not the odds: a hand "without four" is worth a great deal and wins seldom.
  const jacks = worth.find((w) => w.game === 'grand')!.matadors!;
  return `${jacks.with ? 'With' : 'Without'} ${jacks.count}. Worth if won: ${worth.map((w) => `${GAME_MARK[w.game]} ${w.value}`).join(' · ')}`;
}
/** A game's sum in words: "with 2, game 3 × 12". */
export function skatSum(w: SkatHandWorth): string {
  if (!w.matadors) return 'a fixed value';
  return `${w.matadors.with ? 'with' : 'without'} ${w.matadors.count}, game ${w.matadors.count + 1} × ${SKAT_BASE[w.game as Exclude<SkatGame, 'null'>]}`;
}
export function describeSkatBid(call: Extract<Call, { kind: 'bid' }>, hand?: readonly Card[]): string {
  const n = call.level;
  if (!hand || hand.length === 0) return `a promise to play a game worth ${n} or more.`;
  const lead = `${n}: you promise a game worth ${n} or more, or lose it doubled.`;
  const worth = skatHandWorth(hand);
  const enough = worth.filter((w) => w.value >= n);
  if (enough.length === 0) return `${lead} None of your games reaches ${n} as the cards lie: it would take Hand, schneider or luck in the skat.`;
  const best = enough.find((w) => w.matadors) ?? enough[0]!;
  return `${lead} Yours that reach it: ${enough.map((w) => `${GAME_MARK[w.game]} ${w.value}`).join(', ')} (${GAME_MARK[best.game]}: ${skatSum(best)}).`;
}

export const SKAT_AUCTION: AuctionProtocol = {
  // Middlehand opens; the engine's dealer is rearhand.
  firstCaller: ({ dealer }) => middlehandOf(dealer),
  isLegalCall: (phase, call) => isLegalSkatCall(phase, call),
  isComplete: (phase) => skatAuction(phase.calls, firstOf(phase)).toCall === null,
  deriveContract: (calls) => {
    const first = calls[0]?.seat;
    if (first === undefined) return null;
    const a = skatAuction(calls, first);
    if (a.declarer === null) return null;
    // The declarer plays alone: `dummy` names the same seat, and there is no dummy.
    return { level: a.standing, strain: 'notrump', doubling: 'none', declarer: a.declarer, dummy: a.declarer, noDummy: true };
  },
  calls: SKAT_CALLS,
  nextCaller: (phase) => skatAuction(phase.calls, firstOf(phase)).toCall ?? phase.toCall,
  bidLabel: (call) => String(call.level),
  describeBid: describeSkatBid,
  handNote: skatHandNote,
  // A suit game or a grand needs 61 of the 120 card points, not a number of tricks; a null needs none.
  contractTricks: () => ({ need: 0, of: SKAT_HAND_SIZE }),
  contractLabel: (c) => (c.declared ? declarationName(c.declared) : `bid ${c.level}`),
  declarerWord: 'declarer',
  holds: true,
  declarerDeclares: true,
  passedOutPlays: (rules) => rules?.[RAMSCH] === true,
  challenge: (rules) => rules?.[KONTRA] === true,
};

// ─── House rules ────────────────────────────────────────────────────────────

/** A hand all three pass is played as Ramsch: no declarer, jacks are trumps, the most card points loses. */
export const RAMSCH = 'ramsch';
/** Tournament (Fabian-Seeger) scoring: 50 more for a game won, 50 less for one lost, and 40 to each defender. */
export const TOURNAMENT_SCORING = 'tournamentScoring';
/** House rule: a defender may double the announced game (Kontra), and the declarer double back (Re). */
export const KONTRA = 'kontra';

export const TOURNAMENT_WIN = 50;
export const TOURNAMENT_LOSS = 50;
export const TOURNAMENT_DEFENDERS = 40;

// ─── Scoring ────────────────────────────────────────────────────────────────

/** How one hand came out for its declarer. */
export interface SkatResult {
  readonly declarer: SeatIndex;
  readonly declaration: Declaration;
  readonly bid: number;
  /** Card points in the declarer's tricks and the skat. */
  readonly points: number;
  readonly tricks: number;
  readonly won: boolean;
  /** The game's value as scored (an overbid game is raised to the least multiple that meets the bid). */
  readonly value: number;
  /** What the declarer scores: the value, or minus twice it; times `kontra`. */
  readonly score: number;
  /** 2 after a Kontra, 4 after Kontra and Re (the `kontra` house rule); else 1. The score is multiplied, not the game's value. */
  readonly kontra: 1 | 2 | 4;
  readonly matadors: { readonly with: boolean; readonly count: number } | null;
  readonly multiplier: number | null;
  readonly base: number | null;
  readonly schneider: boolean;
  readonly schwarz: boolean;
  /** The game came to less than the bid. */
  readonly overbid: boolean;
  readonly skat: readonly Card[];
}

const tricksOf = (state: HandState, seat: SeatIndex): number => state.completedTricks.filter((t) => t.winner === seat).length;

/** The declarer's ten cards as dealt or kept, and the skat: what the matadors are counted over. */
function declarerCards(state: HandState, declarer: SeatIndex): readonly Card[] {
  const played = state.completedTricks.flatMap((t) => t.plays.filter((p) => p.seat === declarer).map((p) => p.card));
  const active = state.phase.kind === 'playing' ? state.phase.trick.plays.filter((p) => p.seat === declarer).map((p) => p.card) : [];
  return [...played, ...active, ...state.hands[declarer], ...(state.kitty ?? [])];
}

export function skatResult(state: HandState): SkatResult | null {
  const c = state.contract;
  const d = c?.declared;
  if (!c || !d) return null;
  const declarer = c.declarer;
  const skat = state.kitty ?? [];
  const tricks = tricksOf(state, declarer);
  const points = skatPointsIn(state.wonCards[declarer]) + skatPointsIn(skat);
  const kontra = c.doubling === 'redoubled' ? 4 : c.doubling === 'doubled' ? 2 : 1;
  const common = { declarer, declaration: d, bid: c.level, points, tricks, skat, kontra } as const;
  if (d.game === 'null') {
    const value = nullValue(d);
    const overbid = value < c.level;
    const won = tricks === 0 && !overbid;
    return { ...common, won, value, score: kontra * (won ? value : -2 * value), matadors: null, multiplier: null, base: null, schneider: false, schwarz: false, overbid };
  }
  const total = state.completedTricks.length;
  // Schneider and schwarz count for whichever side suffers them.
  const schwarz = tricks === total || tricks === 0;
  const schneider = schwarz || points >= 90 || points <= 30;
  const m = matadors(declarerCards(state, declarer), d.game);
  const multiplier = skatMultiplier(m.count, {
    hand: d.hand === true,
    schneider: schneider || d.schneider === true,
    schneiderAnnounced: d.schneider === true,
    schwarz: schwarz || d.schwarz === true,
    schwarzAnnounced: d.schwarz === true,
    ouvert: d.ouvert === true,
  });
  const base = SKAT_BASE[d.game];
  let value = base * multiplier;
  const overbid = value < c.level;
  // An overbid game is lost at the least multiple of its base that meets the bid.
  if (overbid) value = base * Math.ceil(c.level / base);
  const made = points >= 61 && (!d.schneider || points >= 90) && (!d.schwarz || tricks === total);
  const won = made && !overbid;
  return { ...common, won, value, score: kontra * (won ? value : -2 * value), matadors: m, multiplier, base, schneider, schwarz, overbid };
}

/**
 * What the declarer undertook, beyond the game itself: no trick at all (a
 * null), every trick (schwarz announced, or ouvert), 90 card points
 * (schneider announced), or the plain 61.
 */
export type SkatUndertaking = 'noTrick' | 'everyTrick' | 'ninety' | 'sixtyOne';
export const skatUndertaking = (d: Declaration): SkatUndertaking =>
  d.game === 'null' ? 'noTrick' : d.schwarz || d.ouvert ? 'everyTrick' : d.schneider ? 'ninety' : 'sixtyOne';

/**
 * Is the game already lost by a trick, so that no card left can change what
 * it scores? A null whose declarer has taken a trick, and a game with every
 * trick announced whose declarer has lost one: the table stops there. (A
 * game counted in card points is played out: schneider and schwarz, for
 * either side, still change what it is worth.)
 */
export function skatSettled(state: Pick<HandState, 'contract' | 'completedTricks'>): boolean {
  const c = state.contract;
  if (!c?.declared) return false;
  const aim = skatUndertaking(c.declared);
  if (aim === 'noTrick') return state.completedTricks.some((t) => t.winner === c.declarer);
  if (aim === 'everyTrick') return state.completedTricks.some((t) => t.winner !== c.declarer);
  return false;
}

/** The card points taken in tricks so far: the declarer's, and the two defenders' together. The skat is not in either. */
export function skatRace(state: Pick<HandState, 'contract' | 'wonCards'>): { readonly declarer: number; readonly defenders: number } | null {
  const declarer = state.contract?.declarer;
  if (declarer === undefined) return null;
  let mine = 0;
  let theirs = 0;
  state.wonCards.forEach((cards, seat) => {
    if (seat === declarer) mine += skatPointsIn(cards);
    else theirs += skatPointsIn(cards);
  });
  return { declarer: mine, defenders: theirs };
}

/** Ramsch: each seat's card points (the skat goes with the last trick), and who lost. */
export interface RamschResult {
  readonly points: readonly number[];
  readonly losers: readonly SeatIndex[];
  /** A seat that took every trick: it wins 120 instead. */
  readonly march: SeatIndex | null;
  /** A seat took no trick ("Jungfrau"): the loss is doubled. */
  readonly doubled: boolean;
  readonly scores: readonly number[];
}

export const RAMSCH_MARCH = 120;

export function ramschResult(state: HandState): RamschResult {
  const last = state.completedTricks[state.completedTricks.length - 1];
  const points = state.hands.map((_, s) => skatPointsIn(state.wonCards[s as SeatIndex]) + (last?.winner === s ? skatPointsIn(state.kitty ?? []) : 0));
  const tricks = SEATS3.map((s) => tricksOf(state, s));
  const scores = state.hands.map(() => 0);
  const total = state.completedTricks.length;
  const march = total > 0 ? (SEATS3.find((s) => tricks[s] === total) ?? null) : null;
  if (march !== null) {
    scores[march] = RAMSCH_MARCH;
    return { points, losers: [], march, doubled: false, scores };
  }
  const most = Math.max(...SEATS3.map((s) => points[s]!));
  const losers = SEATS3.filter((s) => points[s] === most);
  const doubled = total > 0 && tricks.some((t) => t === 0);
  for (const s of losers) scores[s] = -most * (doubled ? 2 : 1);
  return { points, losers, march, doubled, scores };
}

/** Per-seat hand scores under the hand's rules. */
export function skatHandScores(state: HandState): readonly number[] {
  const scores = state.hands.map(() => 0);
  const r = skatResult(state);
  if (!r) {
    // No game was announced: thrown in, or (played out) Ramsch.
    return state.completedTricks.length > 0 ? ramschResult(state).scores : scores;
  }
  const tournament = state.houseRules?.[TOURNAMENT_SCORING] === true;
  scores[r.declarer] = r.score + (tournament ? (r.won ? TOURNAMENT_WIN : -TOURNAMENT_LOSS) : 0);
  if (tournament && !r.won) for (const s of SEATS3) if (s !== r.declarer) scores[s] = TOURNAMENT_DEFENDERS;
  return scores;
}

export const skatScoring: ScoringStage = (acc, state) => {
  const scores = skatHandScores(state);
  const r = skatResult(state);
  const ramsch = !r && state.completedTricks.length > 0 ? ramschResult(state) : null;
  state.hands.forEach((_, i) => {
    const seat = i as SeatIndex;
    if (!SEATS3.includes(seat)) {
      acc.breakdown[seat] = { emptySeat: true };
      return;
    }
    acc.scores[seat] = (acc.scores[seat] ?? 0) + scores[seat]!;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + scores[seat]!;
    const taken = skatPointsIn(state.wonCards[seat]);
    if (r) {
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        skat: true,
        declarer: r.declarer,
        isDeclarer: seat === r.declarer,
        game: declarationName(r.declaration),
        declaration: r.declaration,
        bid: r.bid,
        won: r.won,
        value: r.value,
        declarerPoints: r.points,
        cardPoints: taken,
        tricks: tricksOf(state, seat),
        ...(r.matadors ? { matadors: r.matadors, multiplier: r.multiplier, base: r.base } : {}),
        schneider: r.schneider,
        schwarz: r.schwarz,
        overbid: r.overbid,
        ...(r.kontra > 1 ? { kontra: r.kontra } : {}),
        skatCards: r.skat,
        skatPoints: skatPointsIn(r.skat),
        points: scores[seat]!,
      };
    } else if (ramsch) {
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        skat: true,
        ramsch: true,
        cardPoints: ramsch.points[seat]!,
        tricks: tricksOf(state, seat),
        lost: ramsch.losers.includes(seat),
        march: ramsch.march === seat,
        doubled: ramsch.doubled,
        skatCards: state.kitty ?? [],
        points: scores[seat]!,
      };
    } else {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
    }
  });
};

// ─── The search bots' reward ────────────────────────────────────────────────

/** How much one card point is worth beside the game itself: enough to rank two won (or two lost) lines. */
const POINT_WEIGHT = 0.15;

/**
 * The declarer's view is the game's score, the defenders' its negative: the
 * two defenders want the same thing. A little is added for every card point
 * either way, so that among lines that end the same the one that takes more
 * is preferred (and schneider is approached, or escaped). Ramsch: the seat's
 * own score, less a little for every card point it holds.
 */
export function skatSeatReward(state: HandState, seat: SeatIndex): number {
  const r = skatResult(state);
  if (!r) {
    if (state.completedTricks.length === 0) return 0;
    const ramsch = ramschResult(state);
    const others = SEATS3.filter((s) => s !== seat);
    const mean = others.reduce<number>((n, s) => n + ramsch.scores[s]!, 0) / others.length;
    return ramsch.scores[seat]! - mean - POINT_WEIGHT * ramsch.points[seat]!;
  }
  const shade = r.declaration.game === 'null' ? -4 * r.tricks : POINT_WEIGHT * (r.points - 60);
  // The doubling scales every outcome alike: the play is judged on the game itself.
  const forDeclarer = r.score / r.kontra + shade;
  return seat === r.declarer ? forDeclarer : -forDeclarer;
}

export const SKAT_REWARD_SHIFT = 240;
export const SKAT_REWARD_SCALE = 480;

/** Which house rules a hand's rules read (stamped on the hand at the deal). */
export const skatHouseRules = (rules: HouseRules): HouseRules => rules;

/** The contract's game, for readers that only want to know what is being played. */
export const skatGameOf = (contract: Contract | null | undefined): SkatGame | null => contract?.declared?.game ?? null;

export { isSuitGame };
