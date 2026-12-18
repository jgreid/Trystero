// The story of the hand (3.1 redesign step 6, "moments"): one sentence for the hand
// summary about the turning point, drawn from the recorded tricks — "West's
// K♥ on trick 9 set 4♠", "You made your bid of 2 exactly", "Bo shot the
// moon". Pure, public facts only (played cards, tricks, contract, bids).
// UI copy, so it may know a game by id, like goalLine.ts.

import type { Card, CompletedTrick, GameDef, HandState, MatchState, SeatIndex } from '../../core/types.js';
import { contractTricks } from '../../core/types.js';
import type { GameId } from './gameCatalog.js';
import { SUIT_SYM, rankLabel } from './cardLabels.js';
import { penaltyOf } from './penalties.js';
import { failureWords } from './coopWords.js';
import { RELIEF_AFTER } from '../../modules/mutedHorn.js';
import { pitchBidLabel } from '../../modules/pitch.js';
import { declarationName } from '../../modules/declaration.js';
import { skatUndertaking } from '../../modules/skat.js';

interface PitchFields { readonly made?: boolean; readonly high?: boolean; readonly low?: boolean; readonly jack?: boolean; readonly game?: boolean }
const pitchPointNames = (f: PitchFields): readonly string[] =>
  [f.high ? 'High' : null, f.low ? 'Low' : null, f.jack ? 'Jack' : null, f.game ? 'Game' : null].filter((x): x is string => x !== null);

interface SkatFields { readonly won?: boolean; readonly declarerPoints?: number; readonly cardPoints?: number; readonly schneider?: boolean; readonly schwarz?: boolean; readonly overbid?: boolean; readonly bid?: number; readonly lost?: boolean; readonly march?: boolean }
interface PinochleFields { readonly made?: boolean; readonly meld?: number; readonly trickPoints?: number }

const STRAIN: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const EXACT_BID: ReadonlySet<GameId> = new Set<GameId>(['ohHell', 'wizard', 'ninetyNine', 'romanianWhist', 'contractWhist', 'underTheRose']);

export interface StoryInput {
  readonly gameId: GameId;
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly string[];
  /**
   * The match with this hand already finalized (what the summary shows), for
   * facts that cross hands: Knockout Whist's dog's life. Absent, the story
   * says only what the hand itself shows.
   */
  readonly match?: MatchState;
}

/** Knockout Whist's cross-hand state, when the finalized match carries it. */
function knockedOut(match: MatchState | undefined): readonly boolean[] | null {
  const k = (match?.aux as { knockout?: { out?: unknown } } | undefined)?.knockout;
  return Array.isArray(k?.out) ? (k.out as boolean[]) : null;
}

const SPECIAL: Readonly<Record<string, string>> = { wizard: 'wizard', jester: 'jester', joker: 'joker' };
const cardText = (c: Card): string => SPECIAL[c.suit] ?? `${rankLabel(c)}${SUIT_SYM[c.suit]}`;
const winningCard = (t: CompletedTrick): Card | undefined => t.plays.find((p) => p.seat === t.winner)?.card;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function partnerOf(def: GameDef, seat: SeatIndex): SeatIndex | null {
  const pair = def.partnerships?.find((p) => p[0] === seat || p[1] === seat);
  return pair ? (pair[0] === seat ? pair[1] : pair[0]) : null;
}

/**
 * The trick on which a side reached `need` tricks (1-based), or null. `side`
 * is the set of seats whose tricks count together.
 */
function reachedOn(tricks: readonly CompletedTrick[], side: ReadonlySet<SeatIndex>, need: number): number | null {
  let n = 0;
  for (let i = 0; i < tricks.length; i++) {
    if (side.has(tricks[i]!.winner)) n++;
    if (n >= need) return i + 1;
  }
  return null;
}

export function handStory(input: StoryInput): string | null {
  const { gameId, def, hand, viewerSeat, playerNames } = input;
  const tricks = hand.completedTricks;
  // A co-operative lot: cleared (and at which attempt), or the order that lost it.
  if (hand.coop && hand.coop.result !== 'open') {
    const lot = hand.coop.stage !== undefined ? `Lot ${hand.coop.stage}` : 'The lot';
    if (hand.coop.result === 'lost') {
      // The finalized sitting counts this failure: at the third, the next deal has more postcards.
      const failed = (input.match?.aux as { attempts?: number } | undefined)?.attempts;
      const eased = gameId === 'mutedHorn' && typeof failed === 'number' && failed >= RELIEF_AFTER;
      return `${failureWords(hand, playerNames.map((n, s) => (s === viewerSeat ? 'You' : n))) ?? `${lot} is lost`}. The same lot is dealt again${eased ? ', with more postcards' : ''}.`;
    }
    // The finalized sitting lists each cleared lot with the deals it took.
    const cleared = (input.match?.aux as { cleared?: readonly { lot?: number; attempts?: number }[] } | undefined)?.cleared;
    const took = Array.isArray(cleared) ? cleared.find((c) => c.lot === hand.coop?.stage)?.attempts : undefined;
    return `${lot} cleared${took !== undefined && took > 1 ? ` at attempt ${took}` : took === 1 ? ' at the first attempt' : ''}`;
  }
  if (tricks.length === 0) return null;
  const name = (s: SeatIndex) => (s === viewerSeat ? 'You' : (playerNames[s] ?? ''));
  const poss = (s: SeatIndex) => (s === viewerSeat ? 'Your' : `${playerNames[s] ?? ''}'s`);
  const tricksOf = (seats: ReadonlySet<SeatIndex>) => tricks.filter((t) => seats.has(t.winner)).length;
  const turning = (k: number) => {
    const t = tricks[k - 1]!;
    const c = winningCard(t);
    return { seat: t.winner, card: c ? cardText(c) : 'card' };
  };

  // Pitch: the bid, and the points that made it or did not.
  const contract = hand.contract ?? null;
  if (contract !== null && gameId === 'pitch') {
    const b = hand.phase.kind === 'scoring' ? (hand.phase.result.breakdown[contract.declarer] as PitchFields | undefined) : undefined;
    if (!b) return null;
    const who = name(contract.declarer);
    const label = pitchBidLabel(contract.level);
    const names = pitchPointNames(b);
    const list = names.length === 0 ? 'nothing' : names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
    return b.made ? `${who} bid ${label} and made it: ${list}.` : `${who} bid ${label} and ${who === 'You' ? 'were' : 'was'} set back, winning ${names.length === 0 ? 'nothing' : `only ${list}`}.`;
  }

  // Pinochle: the bid against the meld and the points in the tricks.
  if (contract !== null && gameId === 'pinochle') {
    const b = hand.phase.kind === 'scoring' ? (hand.phase.result.breakdown[contract.declarer] as PinochleFields | undefined) : undefined;
    if (!b) return null;
    const who = name(contract.declarer);
    const sum = (b.meld ?? 0) + (b.trickPoints ?? 0);
    return b.made
      ? `${who} bid ${contract.level} and made it: ${b.meld ?? 0} in meld and ${b.trickPoints ?? 0} in tricks.`
      : `${who} bid ${contract.level} and ${who === 'You' ? 'were' : 'was'} set, ${contract.level - sum} short.`;
  }

  // Rook: the bid against the counters taken.
  if (contract !== null && gameId === 'rook') {
    const b = hand.phase.kind === 'scoring' ? (hand.phase.result.breakdown[contract.declarer] as { made?: boolean; counters?: number } | undefined) : undefined;
    if (!b) return null;
    const who = name(contract.declarer);
    const took = b.counters ?? 0;
    return b.made
      ? `${who} bid ${contract.level} and made it with ${took}.`
      : `${who} bid ${contract.level} and ${who === 'You' ? 'were' : 'was'} set, ${contract.level - took} short.`;
  }
  // Skat: the card points against 61 (a null: the trick that beat it), and what it came to.
  if (gameId === 'skat') {
    const rows = hand.phase.kind === 'scoring' ? (hand.phase.result.breakdown as readonly (SkatFields | undefined)[]) : [];
    if (contract === null) {
      const loser = rows.findIndex((r) => r?.lost === true);
      const march = rows.findIndex((r) => r?.march === true);
      if (march >= 0) return `Ramsch: ${name(march as SeatIndex)} took every trick, and ${march === viewerSeat ? 'score' : 'scores'} for it.`;
      return loser >= 0 ? `Ramsch: ${name(loser as SeatIndex)} took the most, ${rows[loser]!.cardPoints ?? 0}, and ${loser === viewerSeat ? 'pay' : 'pays'} for it.` : null;
    }
    const b = rows[contract.declarer];
    const d = contract.declared;
    if (!b || !d) return null;
    const who = name(contract.declarer);
    const game = declarationName(d);
    if (d.game === 'null') {
      const first = tricks.findIndex((t) => t.winner === contract.declarer);
      if (first < 0) return `${poss(contract.declarer)} ${game} came home: not a trick taken.`;
      const c = winningCard(tricks[first]!);
      return `${poss(contract.declarer)} ${game} was beaten on trick ${first + 1}, forced to win it with the ${c ? cardText(c) : 'card'}.`;
    }
    const pts = b.declarerPoints ?? 0;
    const aim = skatUndertaking(d);
    if (aim === 'everyTrick' && !b.won) {
      // Every trick was announced: the first one lost ended it.
      const first = tricks.findIndex((t) => t.winner !== contract.declarer);
      if (first >= 0) {
        const c = winningCard(tricks[first]!);
        return `${poss(contract.declarer)} ${game} was beaten on trick ${first + 1}: ${name(tricks[first]!.winner)} took it with the ${c ? cardText(c) : 'card'}.`;
      }
    }
    if (aim === 'ninety' && !b.won && pts >= 61 && !b.overbid) return `${who} took ${pts} points, ${90 - pts} short of the schneider announced.`;
    if (b.won) return `${who} made ${game} with ${pts} of the 120 points${b.schwarz ? ', every trick: schwarz' : b.schneider ? ': schneider' : ''}.`;
    if (b.overbid && pts >= 61) return `${who} took ${pts} points, but the game was worth less than the bid of ${b.bid ?? contract.level}.`;
    return `${who} lost ${game} with ${pts} points, ${(aim === 'ninety' ? 90 : 61) - pts} short${b.schneider && aim !== 'ninety' ? ': schneider' : ''}.`;
  }

  // Contract games: the trick that made or set it.
  if (contract !== null) {
    const { need, toSet } = contractTricks(def, contract);
    const decl = new Set<SeatIndex>([contract.declarer, contract.dummy]);
    const defenders = new Set<SeatIndex>(([0, 1, 2, 3] as SeatIndex[]).filter((s) => !decl.has(s)));
    if (contract.misere) {
      // Five Hundred's misère: made by taking nothing, beaten by the first trick the declarer wins.
      const word = contract.misere === 'open' ? 'open misère' : 'misère';
      const first = tricks.findIndex((t) => t.winner === contract.declarer);
      if (first < 0) return `${poss(contract.declarer)} ${word} came home: not a trick taken.`;
      const c = winningCard(tricks[first]!);
      return `${poss(contract.declarer)} ${word} was beaten on trick ${first + 1}, forced to win it with the ${c ? cardText(c) : 'card'}.`;
    }
    const label = def.auction?.contractLabel?.(contract) ?? `${contract.level}${STRAIN[contract.strain] ?? ''}`;
    const made = reachedOn(tricks, decl, need);
    const set = reachedOn(tricks, defenders, toSet);
    if (made !== null && (set === null || made < set)) {
      const { seat, card } = turning(made);
      const over = tricksOf(decl) - need;
      return `${poss(seat)} ${card} on trick ${made} made ${label}${over > 0 ? `, with ${plural(over, 'overtrick')}` : ''}.`;
    }
    if (set !== null) {
      const { seat, card } = turning(set);
      const down = need - tricksOf(decl);
      return `${poss(seat)} ${card} on trick ${set} set ${label}${down > 1 ? `, down ${down}` : ''}.`;
    }
    return null;
  }

  // Euchre: the makers need three.
  if (gameId === 'euchre' && hand.maker != null) {
    const p = partnerOf(def, hand.maker);
    const makers = new Set<SeatIndex>(p !== null ? [hand.maker, p] : [hand.maker]);
    const defenders = new Set<SeatIndex>(([0, 1, 2, 3] as SeatIndex[]).filter((s) => !makers.has(s)));
    const made = reachedOn(tricks, makers, 3);
    const euchred = reachedOn(tricks, defenders, 3);
    if (tricksOf(makers) === tricks.length && p !== null && hand.seatsInPlay?.[p] === false) {
      return `${name(hand.maker)} went alone and took every trick: four points.`;
    }
    if (tricksOf(makers) === tricks.length) return `${name(hand.maker)} made trump and ${hand.maker === viewerSeat || p === viewerSeat ? 'your side' : 'their side'} took every trick: a march.`;
    if (euchred !== null && (made === null || euchred < made)) {
      const { seat, card } = turning(euchred);
      return `${poss(seat)} ${card} on trick ${euchred} euchred the makers.`;
    }
    if (made !== null) {
      const { seat, card } = turning(made);
      return `${poss(seat)} ${card} on trick ${made} took the makers' third trick.`;
    }
    return null;
  }

  // Hearts: the moon, or who got the queen.
  if (gameId === 'hearts') {
    const queenTrick = tricks.findIndex((t) => t.plays.some((p) => p.card.suit === 'spades' && p.card.rank === 12));
    const pointsBy = hand.hands.map((_, s) => s as SeatIndex).map((s) =>
      (hand.wonCards[s] ?? []).reduce((n, c) => n + (c.suit === 'hearts' ? 1 : c.suit === 'spades' && c.rank === 12 ? 13 : 0), 0),
    );
    const shooter = pointsBy.findIndex((p) => p === 26);
    if (shooter >= 0) return `${name(shooter as SeatIndex)} shot the moon!`;
    if (queenTrick >= 0) {
      const t = tricks[queenTrick]!;
      const by = t.plays.find((p) => p.card.suit === 'spades' && p.card.rank === 12)!.seat;
      const who = t.winner === viewerSeat ? 'You' : (playerNames[t.winner] ?? '');
      const dropped = by === t.winner ? '' : by === viewerSeat ? ', dropped by you' : `, dropped by ${playerNames[by] ?? ''}`;
      return `${who} took the Q♠ on trick ${queenTrick + 1}${dropped}.`;
    }
    return null;
  }

  // Black Maria: the moon, or who took the queen (and what else came with her).
  if (gameId === 'blackMaria') {
    const result = hand.phase.kind === 'scoring' ? hand.phase.result : null;
    if (result?.shotTheMoon !== undefined) return `${name(result.shotTheMoon)} shot the moon!`;
    const idx = tricks.findIndex((t) => t.plays.some((p) => p.card.suit === 'spades' && p.card.rank === 12));
    if (idx < 0) return null;
    const t = tricks[idx]!;
    const by = t.plays.find((p) => p.card.suit === 'spades' && p.card.rank === 12)!.seat;
    const who = t.winner === viewerSeat ? 'You' : (playerNames[t.winner] ?? '');
    const dropped = by === t.winner ? '' : by === viewerSeat ? ', dropped by you' : `, dropped by ${playerNames[by] ?? ''}`;
    const cost = t.plays.reduce((n, p) => n + penaltyOf(def, hand, p.card), 0);
    return `${who} took Black Maria on trick ${idx + 1}${dropped}: ${cost} points in one trick.`;
  }

  // Exact-bid games: the viewer's bid.
  if (EXACT_BID.has(gameId)) {
    const bid = hand.bids[viewerSeat];
    if (bid === null || bid === undefined) return null;
    const me = new Set<SeatIndex>([viewerSeat]);
    const took = tricksOf(me);
    if (took === bid) return bid === 0 ? 'You bid nothing and took nothing: made it.' : `You made your bid of ${bid} exactly.`;
    if (took > bid) {
      const k = reachedOn(tricks, me, bid + 1)!;
      const { card } = turning(k);
      return `Your ${card} on trick ${k} put you over your bid of ${bid}.`;
    }
    return `You took ${took} of the ${bid} you bid.`;
  }

  // Spades: the side's combined bid.
  if (gameId === 'spades') {
    const p = partnerOf(def, viewerSeat);
    const a = hand.bids[viewerSeat];
    const b = p !== null ? hand.bids[p] : 0;
    if (a == null || b == null || p === null) return null;
    const side = new Set<SeatIndex>([viewerSeat, p]);
    const need = a + b;
    const took = tricksOf(side);
    if (need > 0 && took >= need) {
      const k = reachedOn(tricks, side, need)!;
      const { seat, card } = turning(k);
      return `${poss(seat)} ${card} on trick ${k} made your side's bid of ${need}${took > need ? `, with ${plural(took - need, 'bag')}` : ''}.`;
    }
    return need === 0 ? null : `Your side took ${took} of the ${need} you bid.`;
  }

  // Knockout Whist: who goes out. A first blank is a dog's life (one card
  // next hand), not out: only the finalized match knows which it was.
  if (gameId === 'knockoutWhist') {
    const inPlay = hand.hands.map((_, s) => s as SeatIndex).filter((s) => hand.seatsInPlay?.[s] !== false);
    const blank = inPlay.filter((s) => tricksOf(new Set([s])) === 0);
    if (blank.length === 0) return 'Everyone took a trick: no one goes out.';
    const outNow = knockedOut(input.match);
    const verb = (seats: readonly SeatIndex[]) => (seats.length === 1 && seats[0] !== viewerSeat ? 'is' : 'are');
    if (outNow === null) return `${blank.map(name).join(' and ')} took no tricks.`;
    const out = blank.filter((s) => outNow[s] === true);
    const dogs = blank.filter((s) => outNow[s] !== true);
    const parts: string[] = [];
    if (out.length > 0) parts.push(`${out.map(name).join(' and ')} took no tricks and ${verb(out)} out`);
    if (dogs.length > 0) parts.push(`${dogs.map(name).join(' and ')} took no tricks and ${verb(dogs)} on a dog's life`);
    return `${parts.join('; ')}.`;
  }

  // Classic Whist: the side that took the odd tricks, and the card that got the first.
  const partner = partnerOf(def, viewerSeat);
  if (gameId === 'whist' && partner !== null) {
    const side = new Set<SeatIndex>([viewerSeat, partner]);
    const took = tricksOf(side);
    if (took >= 7) {
      const k = reachedOn(tricks, side, 7)!;
      const { seat, card } = turning(k);
      return `${poss(seat)} ${card} on trick ${k} took your side past six: ${plural(took - 6, 'point')}.`;
    }
    return `Their side took ${tricks.length - took} tricks: ${plural(tricks.length - took - 6, 'point')} to them.`;
  }

  // Plain trick-takers: who took the most.
  if (gameId === 'sloppySeconds') return null;
  const counts = hand.hands.map((_, s) => s as SeatIndex).map((s) => tricksOf(new Set([s])));
  const top = Math.max(...counts);
  const leaders = hand.hands.map((_, s) => s as SeatIndex).filter((s) => counts[s] === top);
  if (leaders.length > 2) return null;
  return `${leaders.map(name).join(' and ')} took the most tricks, ${top}${leaders.length > 1 ? ' each' : ''}.`;
}
