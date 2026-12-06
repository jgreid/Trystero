// The goal bar's words (Trystero 4.0, step 2): one line that answers "what am
// I trying to do, whose move is it, and how am I doing" for the hand on the
// table, plus the single number each seat shows. Pure; reads only public
// state (contract, bids, tricks won, cards won, trump), so the same line is
// right for a local table and for a remote view.
//
// This is UI copy, so it lives in src/ui and may know each game by id; the
// engine, wire and server never do. Player-facing rule wording stays in each
// game's `rulesText` and the catalog concepts.

import type { GameId } from './gameCatalog.js';
import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { controllerOf } from '../../core/types.js';

const SUIT_GLYPH: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const STRAIN_GLYPH: Readonly<Record<string, string>> = { ...SUIT_GLYPH, notrump: 'NT' };

export interface GoalLine {
  /** What this hand is about, from the viewer's side: "1NT by you · need 7". */
  readonly title: string;
  /** Short supporting facts: trump, what's broken, vulnerability. */
  readonly details: readonly string[];
  /** Tricks toward a target, drawn as pips; null when the hand has none. */
  readonly progress: { readonly have: number; readonly need: number } | null;
  /** Whose move, in words ("Your turn", "Play from dummy", "Stencil to bid"); null between moves. */
  readonly turn: string | null;
  /** The viewer is the one who must act. */
  readonly yourTurn: boolean;
}

export interface GoalInput {
  readonly gameId: GameId;
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly tricksWon: readonly [number, number, number, number];
  /** Seats whose bid is hidden from the viewer (Ninety-Nine's secret bids). */
  readonly hiddenBid?: (seat: SeatIndex) => boolean;
}

/** Games where each player bids the exact number of tricks they will take. */
const EXACT_BID: ReadonlySet<GameId> = new Set<GameId>(['ohHell', 'wizard', 'ninetyNine']);

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Hearts: the points in a seat's won cards (each heart 1, Q♠ 13). */
export function heartsPoints(cards: readonly Card[]): number {
  let p = 0;
  for (const c of cards) {
    if (c.suit === 'hearts') p += 1;
    else if (c.suit === 'spades' && c.rank === 12) p += 13;
  }
  return p;
}

/** The viewer's partner, when the game has fixed partnerships. */
function partnerOf(def: GameDef, seat: SeatIndex): SeatIndex | null {
  const pair = def.partnerships?.find((p) => p[0] === seat || p[1] === seat);
  if (!pair) return null;
  return pair[0] === seat ? pair[1] : pair[0];
}

/** Who must act now (the controller for a Bridge dummy), or null. */
function actor(hand: HandState): { seat: SeatIndex; controller: SeatIndex } | null {
  const p = hand.phase;
  const seat =
    p.kind === 'bidding'
      ? p.bidder
      : p.kind === 'auction'
        ? p.toCall
        : p.kind === 'trumpSelection'
          ? p.toAct
          : p.kind === 'playing'
            ? p.currentPlayer
            : null;
  if (seat === null) return null;
  return { seat, controller: p.kind === 'playing' ? controllerOf(hand, seat) : seat };
}

function turnWords(input: GoalInput): { turn: string | null; yourTurn: boolean } {
  const { hand, viewerSeat, playerNames } = input;
  if (hand.phase.kind === 'passing') {
    const mine = hand.phase.pass.selections[viewerSeat] === null;
    const discard = hand.phase.pass.direction === 'discard';
    return mine
      ? { turn: discard ? 'Your bid: set aside 3 cards' : 'Choose 3 cards to pass', yourTurn: true }
      : { turn: 'Waiting for the others to pass', yourTurn: false };
  }
  const a = actor(hand);
  if (a === null) return { turn: null, yourTurn: false };
  const verb =
    hand.phase.kind === 'bidding' || hand.phase.kind === 'auction'
      ? 'bid'
      : hand.phase.kind === 'trumpSelection'
        ? 'choose'
        : 'play';
  if (a.controller === viewerSeat) {
    if (a.seat !== viewerSeat) return { turn: 'Your turn: play from dummy', yourTurn: true };
    return { turn: verb === 'bid' ? 'Your bid' : verb === 'choose' ? 'Your call' : 'Your turn', yourTurn: true };
  }
  return { turn: `${playerNames[a.controller]} to ${verb}`, yourTurn: false };
}

const trumpDetail = (hand: HandState): string | null =>
  hand.trump.suit && SUIT_GLYPH[hand.trump.suit] ? `Trump ${SUIT_GLYPH[hand.trump.suit]}` : null;

/** The goal bar's line for the hand on the table. */
export function goalLine(input: GoalInput): GoalLine {
  const { gameId, def, hand, viewerSeat, playerNames, tricksWon } = input;
  const { turn, yourTurn } = turnWords(input);
  const details: string[] = [];
  const partner = partnerOf(def, viewerSeat);
  const sideTricks = tricksWon[viewerSeat] + (partner !== null ? tricksWon[partner] : 0);
  const bidOf = (s: SeatIndex): number | null => (input.hiddenBid?.(s) ? null : (hand.bids[s] ?? null));
  const nameOf = (s: SeatIndex): string => (s === viewerSeat ? 'you' : playerNames[s]);
  let title: string;
  let progress: GoalLine['progress'] = null;

  const contract = hand.contract ?? null;
  if (contract !== null) {
    // Bridge, Bridge (Teams), Five Hundred.
    const need = 6 + contract.level;
    const dbl = contract.doubling === 'doubled' ? 'X' : contract.doubling === 'redoubled' ? 'XX' : '';
    const declaring = contract.declarer === viewerSeat || contract.dummy === viewerSeat;
    const declTricks = tricksWon[contract.declarer] + tricksWon[contract.dummy];
    const name = `${contract.level}${STRAIN_GLYPH[contract.strain] ?? ''}${dbl}`;
    if (declaring) {
      title = `${name} by ${nameOf(contract.declarer)} · need ${need}`;
      progress = { have: declTricks, need };
    } else {
      const toSet = 14 - need;
      const defTricks = hand.completedTricks.length - declTricks;
      title = `${name} by ${playerNames[contract.declarer]} · set it with ${toSet}`;
      progress = { have: Math.max(0, defTricks), need: toSet };
    }
  } else if (hand.phase.kind === 'auction') {
    title = 'Auction';
  } else if (gameId === 'hearts') {
    const mine = heartsPoints(hand.wonCards[viewerSeat] ?? []);
    title = mine === 0 ? 'Avoid points · you have none' : `Avoid points · you have ${mine}`;
    const queenOut = !hand.wonCards.some((w) => w.some((c) => c.suit === 'spades' && c.rank === 12));
    details.push(queenOut ? 'Q♠ still out' : 'Q♠ taken');
    details.push(hand.breakStatus.heartsBroken ? 'Hearts broken' : 'Hearts not broken');
  } else if (gameId === 'euchre') {
    const maker = hand.maker ?? null;
    if (maker === null) {
      title = 'Order up or pass';
    } else {
      const ours = maker === viewerSeat || maker === partner;
      title = ours ? 'Your side made trump · take 3' : `${playerNames[maker]}'s side made trump · euchre them with 3`;
      progress = { have: sideTricks, need: 3 };
    }
  } else if (gameId === 'sloppySeconds') {
    title = 'Score second-most in each suit';
    if (hand.trump.suit) details.push(`Trump ${SUIT_GLYPH[hand.trump.suit] ?? ''}`);
    else if (hand.trump.ineligible) details.push(`${SUIT_GLYPH[hand.trump.ineligible] ?? ''} can't be trump · the next suit broken becomes trump`);
    else details.push('No trump yet: the second suit broken becomes trump');
  } else if (gameId === 'knockoutWhist') {
    title = tricksWon[viewerSeat] > 0 ? `Safe for next hand · ${plural(tricksWon[viewerSeat], 'trick')}` : 'Take a trick or go out';
  } else if (gameId === 'spades' && partner !== null) {
    const a = bidOf(viewerSeat);
    const b = bidOf(partner);
    if (a === null || b === null) {
      title = 'Bidding';
      details.push("Your side's two bids add up");
    } else {
      const need = a + b;
      title = need === 0 ? 'Double nil · take nothing' : `Your side bid ${need} · have ${sideTricks}`;
      if (need > 0) progress = { have: sideTricks, need };
      if (a === 0) details.push('You bid nil');
    }
    details.push(hand.breakStatus.spadesBroken ? 'Spades broken' : 'Spades not broken');
  } else if (EXACT_BID.has(gameId)) {
    // Exact-bid games: Oh Hell, Wizard, Ninety-Nine.
    const bid = bidOf(viewerSeat);
    if (bid === null) {
      title = 'Bid the exact number of tricks you will take';
    } else {
      const have = tricksWon[viewerSeat];
      const left = bid - have;
      title =
        left === 0
          ? `Bid ${bid} · made it exactly, take no more`
          : left > 0
            ? `Bid ${bid} · have ${have} · need ${left} more`
            : `Bid ${bid} · over by ${-left}`;
      if (bid > 0) progress = { have, need: bid };
    }
  } else {
    // Whist and plain trick-takers.
    title = partner !== null ? `Your side has ${plural(sideTricks, 'trick')}` : `You have ${plural(tricksWon[viewerSeat], 'trick')}`;
    if (partner !== null && hand.completedTricks.length > 0) details.push('Tricks past six score');
  }

  const t = trumpDetail(hand);
  if (t && gameId !== 'sloppySeconds' && contract === null) details.unshift(t);
  else if (gameId === 'wizard' && hand.trump.suit === null && hand.phase.kind !== 'scoring') details.unshift('No trump this hand');
  if (hand.vulnerability && (gameId === 'bridge' || gameId === 'bridgeImps')) {
    const v = hand.vulnerability;
    details.push(v.ns && v.ew ? 'Both vulnerable' : v.ns ? 'N-S vulnerable' : v.ew ? 'E-W vulnerable' : 'No one vulnerable');
  }
  if (hand.phase.kind === 'scoring') return { title, details, progress, turn: 'Hand over', yourTurn: false };
  return { title, details, progress, turn, yourTurn };
}

/**
 * The one number on a seat's plate: what matters about that seat this hand.
 * Tricks for most games, "bid / taken" for exact-bid games, points for Hearts.
 */
export function seatStat(input: GoalInput, seat: SeatIndex): string {
  const { gameId, hand, tricksWon } = input;
  if (hand.seatsInPlay !== undefined && !hand.seatsInPlay[seat]) return 'out';
  if (gameId === 'hearts') return plural(heartsPoints(hand.wonCards[seat] ?? []), 'pt');
  if (EXACT_BID.has(gameId) || gameId === 'spades') {
    const hidden = input.hiddenBid?.(seat) === true;
    const bid = hand.bids[seat] ?? null;
    if (hidden) return `${tricksWon[seat]} taken · bid hidden`;
    if (bid !== null) return `${tricksWon[seat]} of ${bid === 0 ? 'nil' : bid}`;
  }
  return plural(tricksWon[seat], 'trick');
}
