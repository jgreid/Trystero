// The post-mortem: two plays of the same deal, set side by side. A friend's
// play arrives from a friends board as a record of calls and cards
// (src/wire/handRecord.ts); here it is played back through the engine from
// the deal this browser already holds, and compared with the reader's own:
// where the two auctions part, where the two lines of play part, and what
// the difference was worth in IMPs, table against table.
//
// Pure: no JSX and no storage. The record is someone else's input, so every
// call and card in it goes through `validateMove`; a record that does not fit
// the deal (another day's, or a made-up one) is refused whole.

import type { Call, Card, GameDef, HandState, Play, SeatIndex, SeatedCall } from '../../core/types.js';
import { impsFromDiff } from '../../modules/scoring.js';
import { validateMove } from '../../wire/validate.js';
import { decodePlay, encodePlay } from '../../wire/handRecord.js';
import { SUIT_SYM, rankLabel } from './cardLabels.js';
import { callLabel } from './auctionLedger.js';

/** Every call of a hand, in order, while the auction runs and after it. */
export const callsOf = (hand: HandState): readonly SeatedCall[] =>
  hand.phase.kind === 'auction' ? hand.phase.calls : (hand.auctionRecord ?? []);

/** Every card played so far, in order. */
export function playsOf(hand: HandState): readonly Play[] {
  const plays = hand.completedTricks.flatMap((t) => t.plays);
  if (hand.phase.kind === 'playing') plays.push(...hand.phase.trick.plays);
  return plays;
}

/** A hand's record for the board, or null when it cannot be written (not a Bridge hand). */
export const recordOf = (hand: HandState): string | null =>
  encodePlay(
    callsOf(hand).map((c) => c.call),
    playsOf(hand).map((p) => p.card),
  );

/**
 * Play a record back from the deal. The hand it reaches, or null when the
 * record is not one, or a call or card in it is not legal on this deal.
 */
export function replayRecord(def: GameDef, dealt: HandState, record: string): HandState | null {
  const rec = decodePlay(record);
  if (rec === null) return null;
  let hand = dealt;
  for (const call of rec.calls) {
    if (hand.phase.kind !== 'auction') return null;
    const r = validateMove(def, hand, { kind: 'call', seat: hand.phase.toCall, call });
    if (!r.ok) return null;
    hand = r.state;
  }
  for (const c of rec.cards) {
    if (hand.phase.kind !== 'playing') return null;
    const seat = hand.phase.currentPlayer;
    const card = hand.hands[seat]?.find((h) => h.suit === c.suit && h.rank === c.rank);
    if (card === undefined) return null;
    const r = validateMove(def, hand, { kind: 'play', seat, card });
    if (!r.ok) return null;
    hand = r.state;
  }
  return hand;
}

/** The first call that differs, as its place in the auction. */
export interface AuctionParting {
  readonly index: number;
  readonly seat: SeatIndex;
  /** Null: that table's auction (a record cut short) has no call here. */
  readonly mine: Call | null;
  readonly theirs: Call | null;
}

/** The first card that differs, when both tables played the same strain from the same hand. */
export interface PlayParting {
  /** Counted from 1. */
  readonly trick: number;
  /** The card's place in the play, counted from 0 (trick × 4 + turn). */
  readonly index: number;
  readonly seat: SeatIndex;
  readonly lead: boolean;
  readonly mine: Card | null;
  readonly theirs: Card | null;
}

export interface Comparison {
  readonly auction: AuctionParting | null;
  /** Null when the play was the same, and when the two contracts cannot be compared card for card. */
  readonly play: PlayParting | null;
  /** Both tables played the same strain with the same declarer: the play is comparable. */
  readonly sameDeclarer: boolean;
}

const sameCall = (a: Call | undefined, b: Call | undefined): boolean =>
  a !== undefined && b !== undefined && a.kind === b.kind && (a.kind !== 'bid' || (b.kind === 'bid' && a.level === b.level && a.strain === b.strain));

/** Where two plays of one deal part. */
export function compareHands(mine: HandState, theirs: HandState): Comparison {
  const a = callsOf(mine);
  const b = callsOf(theirs);
  let auction: AuctionParting | null = null;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (sameCall(a[i]?.call, b[i]?.call)) continue;
    auction = { index: i, seat: (a[i] ?? b[i])!.seat, mine: a[i]?.call ?? null, theirs: b[i]?.call ?? null };
    break;
  }
  const ca = mine.contract ?? null;
  const cb = theirs.contract ?? null;
  const sameDeclarer = ca !== null && cb !== null && ca.declarer === cb.declarer && ca.strain === cb.strain;
  let play: PlayParting | null = null;
  if (sameDeclarer) {
    const pa = playsOf(mine);
    const pb = playsOf(theirs);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if (pa[i] !== undefined && pa[i]!.card.id === pb[i]?.card.id) continue;
      play = { trick: Math.floor(i / 4) + 1, index: i, seat: (pa[i] ?? pb[i])!.seat, lead: i % 4 === 0, mine: pa[i]?.card ?? null, theirs: pb[i]?.card ?? null };
      break;
    }
  }
  return { auction, play, sameDeclarer };
}

/** A card in a sentence: "♠Q". */
export const cardText = (c: Card): string => `${SUIT_SYM[c.suit]}${rankLabel(c)}`;

function callWords(c: Call | null): string {
  if (c === null) return 'made no call';
  if (c.kind === 'pass') return 'passed';
  if (c.kind === 'double') return 'doubled';
  if (c.kind === 'redouble') return 'redoubled';
  return `bid ${callLabel(c).text}`;
}

const possessive = (name: string): string => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

/**
 * The comparison in sentences, from the reader's chair. `viewer` is the seat
 * both people sat in; `names` are the other seats' names at the reader's table
 * (the same regulars sit at every table of a daily board); `friend` is the
 * other player.
 */
export function partingWords(c: Comparison, mine: HandState, viewer: SeatIndex, names: readonly string[], friend: string): readonly string[] {
  const out: string[] = [];
  if (c.auction !== null) {
    const { seat, mine: m, theirs: t } = c.auction;
    out.push(
      seat === viewer
        ? `You ${callWords(m)} where ${friend} ${callWords(t)}.`
        : `${names[seat] ?? 'A seat'} ${callWords(m)} at your table and ${callWords(t)} at ${possessive(friend)}.`,
    );
  }
  if (c.play !== null) {
    const { trick, seat, lead, mine: m, theirs: t } = c.play;
    const contract = mine.contract ?? null;
    const fromDummy = contract !== null && seat === contract.dummy && contract.declarer === viewer;
    const verb = lead ? 'led' : 'played';
    const card = (x: Card | null) => (x === null ? 'nothing' : cardText(x));
    out.push(
      seat === viewer || fromDummy
        ? `Trick ${trick}: you ${verb} ${card(m)}${fromDummy ? ' from dummy' : ''} where ${friend} ${verb} ${card(t)}.`
        : `Trick ${trick}: ${names[seat] ?? 'a seat'} ${verb} ${card(m)} at your table and ${card(t)} at ${possessive(friend)}.`,
    );
  } else if (c.sameDeclarer) {
    out.push(c.auction === null ? `You and ${friend} bid it and played it the same, card for card.` : 'After that the play was the same, card for card.');
  }
  return out;
}

/** The board between the two of you: whole IMPs to whoever scored more, as at a teams match. Positive: the reader's. */
export function swingImps(mineNs: number, theirsNs: number): number {
  const diff = mineNs - theirsNs;
  return diff === 0 ? 0 : Math.sign(diff) * impsFromDiff(diff);
}

/** "You gained 6 IMPs on Riva", "Riva gained 1 IMP on you", "A flat board between you and Riva". */
export function swingWords(imps: number, friend: string): string {
  if (imps === 0) return `A flat board between you and ${friend}`;
  const n = Math.abs(imps);
  const what = `${n} IMP${n === 1 ? '' : 's'}`;
  return imps > 0 ? `You gained ${what} on ${friend}` : `${friend} gained ${what} on you`;
}
