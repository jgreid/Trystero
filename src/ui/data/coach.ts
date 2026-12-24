// The coach's words for a guided hand (4.0): given the move the coach would
// make, say what it is and why, in a sentence a first-time player can use.
//
// The move itself comes from the game's recommended bot. This file only
// describes it, and it describes facts of the table (who is winning the trick,
// what the player is out of, whether a card can be beaten), never the bot's
// private reasoning: a sentence here must be true whatever the bot was thinking.
// What the player is trying to do with tricks (`Aim`) is the lesson's to say.
//
// Pure and React-free; `bin/find-lesson-deals.ts` runs it in Node.

import { playingSeats, rankingOf } from '../../core/types.js';
import type { Card, CompletedTrick, Declaration, GameDef, HandState, Move, SeatIndex, Suit, TrumpCall } from '../../core/types.js';
import { declarationName } from '../../modules/declaration.js';
import { declaredValue } from '../../modules/skat.js';
import { STANDARD_SUITS, isSpecialCard, teamOf } from '../../core/types.js';
import { buildDeck } from '../../modules/deck.js';
import { determineWinner, effectiveLeadSuit, wouldWin } from '../../modules/trickWinner.js';
import { callLabel } from './auctionLedger.js';
import { SUIT_NAME, SUIT_SYM, rankLabel } from './cardLabels.js';
import { penaltyOf } from './penalties.js';
import { tricksWonBySeat } from './tableCounts.js';

/**
 * What tricks are for in this game: `tricks` (every one helps), `exact` (take
 * what you bid), `avoid` (the tricks carry penalty cards), `second` (Sloppy
 * Seconds: neither the most nor the fewest).
 */
export type Aim = 'tricks' | 'exact' | 'avoid' | 'second';

export interface Advice {
  /** The move, as an instruction: "Play K♠", "Bid 3", "Pass". */
  readonly act: string;
  /** Why, in a sentence or two. May be empty. */
  readonly why: string;
  /** What kind of reason this was, for the deal search's variety count. */
  readonly kind: string;
}

/** "K♠", "a Wizard", "the big joker". */
export function cardName(card: Card): string {
  if (card.suit === 'wizard') return 'a Demon';
  if (card.suit === 'jester') return 'a Jester';
  if (card.suit === 'joker') return card.rank >= 17 ? 'the big joker' : card.rank === 16 ? 'the little joker' : 'the joker';
  return `${rankLabel(card)}${SUIT_SYM[card.suit]}`;
}

const cardList = (cards: readonly Card[]): string => cards.map(cardName).join(' ');

/** The seat whose decision is the viewer's to make now (their own, or a dummy they play); null otherwise. */
export function decisionSeat(def: GameDef, hand: HandState, viewer: SeatIndex): SeatIndex | null {
  const p = hand.phase;
  switch (p.kind) {
    case 'bidding':
      return p.bidder === viewer ? viewer : null;
    case 'auction':
      return p.toCall === viewer ? viewer : null;
    case 'trumpSelection':
    case 'briefing':
      return p.toAct === viewer ? viewer : null;
    case 'passing':
      return p.pass.selections[viewer] === null && (hand.hands[viewer]?.length ?? 0) > 0 ? viewer : null;
    case 'playing': {
      const seat = p.currentPlayer;
      const controller = def.controllerForSeat ? def.controllerForSeat(hand, seat) : seat;
      return controller === viewer ? seat : null;
    }
    case 'scoring':
      return null;
  }
}

/** A seed for the coach's own random stream at this decision: the same deal and position always gives the same advice. */
export function coachSeed(dealSeed: number, hand: HandState): number {
  const p = hand.phase;
  const step =
    p.kind === 'playing'
      ? 100 + hand.completedTricks.length * 8 + p.trick.plays.length
      : p.kind === 'auction'
        ? 40 + p.calls.length
        : p.kind === 'trumpSelection'
          ? 20 + p.passes.length + (p.round - 1) * 4 + (p.awaitingDiscard ? 9 : 0)
          : p.kind === 'bidding'
            ? 10
            : 1;
  return (Math.imul(dealSeed ^ 0x9e3779b9, 2654435761) + Math.imul(step, 40503)) >>> 0;
}

type Mode = 'take' | 'duck' | 'free';

/** Whether the seat wants this trick, and a clause saying where it stands ("You need 2 more."). */
function standing(def: GameDef, hand: HandState, seat: SeatIndex, aim: Aim): { readonly mode: Mode; readonly clause: string } {
  if (aim === 'tricks') return { mode: 'take', clause: '' };
  if (aim === 'avoid') return { mode: 'duck', clause: '' };
  if (aim === 'second') return { mode: 'free', clause: '' };
  const bid = hand.bids[seat];
  if (typeof bid !== 'number') return { mode: 'take', clause: '' };
  const won = tricksWonBySeat(hand);
  if (def.partnerships) {
    // A partnership that bids (Spades): the side's bids are added; a nil stands alone.
    if (bid === 0) return won[seat] === 0 ? { mode: 'duck', clause: 'You bid nil: take no trick at all.' } : { mode: 'free', clause: '' };
    const side = def.partnerships[teamOf(def.partnerships, seat)];
    const counted: readonly SeatIndex[] = side.filter((s) => hand.bids[s] !== 0);
    const need = counted.reduce<number>((n, s) => n + (hand.bids[s] ?? 0), 0) - counted.reduce<number>((n, s) => n + won[s], 0);
    // While tricks are still needed the goal bar already counts them: the coach speaks up when that changes.
    return need > 0 ? { mode: 'take', clause: '' } : { mode: 'duck', clause: 'Your side has its bid: extra tricks are worth little now.' };
  }
  const need = bid - won[seat];
  if (need > 0) return { mode: 'take', clause: '' };
  if (need === 0) return { mode: 'duck', clause: 'You have your bid: now take no more.' };
  return { mode: 'free', clause: 'You are over your bid.' };
}

const join = (...parts: readonly string[]): string => parts.filter((p) => p !== '').join(' ');

function playAdvice(def: GameDef, hand: HandState, seat: SeatIndex, card: Card, aim: Aim): { readonly why: string; readonly kind: string } {
  if (hand.phase.kind !== 'playing') return { why: '', kind: 'none' };
  const trick = hand.phase.trick;
  const ranking = rankingOf(def, hand);
  const trump = hand.trump.suit;
  const suitOf = (c: Card): Suit => ranking.effectiveSuit(c, trump);
  const value = (c: Card): number => ranking.rankValue(c, trump);
  const legal = def.legalMoves(hand, seat);
  const { mode, clause } = standing(def, hand, seat, aim);
  const say = (kind: string, why: string): { why: string; kind: string } => ({ why: join(clause, why), kind });
  const suit = suitOf(card);
  const plain = !isSpecialCard(card);
  const sameSuit = legal.filter((c) => !isSpecialCard(c) && suitOf(c) === suit);
  const lowest = plain && sameSuit.every((c) => value(c) >= value(card));
  const highest = plain && sameSuit.every((c) => value(c) <= value(card));

  if (legal.length === 1) return { why: 'It is the only card you may play.', kind: 'forced' };
  if (card.suit === 'wizard') return say('wizard', 'A Demon wins the trick, whatever else is played.');
  if (card.suit === 'jester') return say('jester', 'A Jester never wins: a safe way to let a trick go.');

  if (trick.plays.length === 0) {
    // Leading. Is anything still out that beats this card in its own suit?
    // Only what the player can see counts: their own cards and the cards already played.
    const seen = new Set([...hand.completedTricks.flatMap((t) => t.plays.map((p) => p.card.id)), ...hand.hands[seat].map((c) => c.id)]);
    const master = plain && !buildDeck(def.deck).some((c) => !seen.has(c.id) && !isSpecialCard(c) && suitOf(c) === suit && value(c) > value(card));
    if (mode !== 'duck' && master && highest)
      return say('lead-master', trump !== null && suit !== trump ? `No higher ${SUIT_NAME[suit].toLowerCase().replace(/s$/, '')} is left: it wins unless someone is out of the suit and trumps.` : 'No higher card of the suit is left: it wins.');
    if (mode === 'take' && trump !== null && suit === trump)
      return say('lead-trump', 'Leading trumps draws the others’ trumps out, so they cannot trump your good cards later.');
    if (mode === 'duck' && lowest) return say('lead-low', 'Lead low: somebody will have to play higher and take the trick.');
    if (lowest && sameSuit.length > 1) return say('lead-quiet', 'A low lead keeps your better cards for later.');
    // A high card that is not yet the best: one of two that touch, or the top of the holding.
    const touching = plain && sameSuit.some((c) => c.id !== card.id && Math.abs(value(c) - value(card)) === 1);
    if (mode !== 'duck' && highest && touching && sameSuit.length > 1)
      return say('lead-sequence', 'From two high cards that touch, lead one: it forces out the higher cards and leaves the other a winner.');
    if (mode !== 'duck' && highest && !master && sameSuit.length > 1) return say('lead-force', 'A high card to force out the higher ones still held against you.');
    return say('lead', 'The coach starts the trick with this one.');
  }

  const lead = effectiveLeadSuit(trick.plays, trick.leadSuit, ranking, trump);
  const winnerSeat = determineWinner(trick.plays, trick.leadSuit, trump, ranking);
  const winning = trick.plays.find((p) => p.seat === winnerSeat)!.card;
  const played = new Set(trick.plays.map((p) => p.seat));
  const toCome = playingSeats(def).filter((s) => s !== seat && !played.has(s) && (hand.hands[s]?.length ?? 0) > 0).length;
  const wins = wouldWin(card, trick, trump, ranking);
  const winners = legal.filter((c) => wouldWin(c, trick, trump, ranking));
  const out = lead !== null && !hand.hands[seat].some((c) => !isSpecialCard(c) && suitOf(c) === lead);
  const leadWord = lead !== null ? SUIT_NAME[lead].toLowerCase() : 'that suit';
  const partnerWinning = def.partnerships !== undefined && winnerSeat !== seat && teamOf(def.partnerships, winnerSeat) === teamOf(def.partnerships, seat);
  const penalty = aim === 'avoid' && penaltyOf(def, hand, card) > 0;
  const costly = aim === 'avoid' && trick.plays.some((p) => penaltyOf(def, hand, p.card) > 0);

  if (wins) {
    if (out && trump !== null && suit === trump && lead !== trump)
      return say('ruff', `You have no ${leadWord}, so you may trump. ${toCome === 0 ? 'It takes the trick.' : 'It wins unless someone after you trumps higher.'}`);
    if (mode === 'duck' && winners.length === legal.length)
      return say('must-win', highest ? 'Every card you may play takes this trick, so take it with your highest and keep the low ones.' : 'Every card you may play takes this trick.');
    if (mode === 'duck') return say('take-anyway', 'The coach takes this one on purpose.');
    if (toCome === 0) return say('win-last', winners.every((c) => value(c) >= value(card) || suitOf(c) !== suit) ? 'It takes the trick, and it is the cheapest card that does.' : 'It takes the trick.');
    return say('win', `It beats ${cardName(winning)}. ${toCome === 1 ? 'One player is' : `${toCome === 2 ? 'Two' : 'Three'} players are`} still to play.`);
  }
  if (winners.length === 0) {
    if (out) {
      if (penalty) return say('unload', `You have no ${leadWord}: a free chance to hand a penalty card to whoever takes the trick.`);
      if (aim === 'avoid' && card.rank >= 10) return say('shed-high', `You have no ${leadWord}: a free chance to throw a high card that could have taken a bad trick later.`);
      return say('discard', `You have no ${leadWord} and cannot win this trick: throw a card you can spare.`);
    }
    if (mode === 'duck') return say('under', highest ? `Nothing you hold takes this trick, so shed your highest ${leadWord.replace(/s$/, '')} while it is safe.` : `It stays under ${cardName(winning)}.`);
    return say('cant-win', lowest ? `Nothing you may play beats ${cardName(winning)}: give up your lowest.` : `Nothing you may play beats ${cardName(winning)}.`);
  }
  if (partnerWinning) return say('partner', 'Your partner is winning this trick: play low and keep your high cards.');
  if (out && penalty) return say('unload', `You have no ${leadWord}: a free chance to hand a penalty card to whoever takes the trick.`);
  if (mode === 'duck') return say('duck', `${costly ? 'This trick holds penalty cards. ' : ''}Stay under ${cardName(winning)} so that someone else takes the trick.`);
  if (out) return say('hold-trump', 'You could trump this, but the coach saves its trumps and throws a card it can spare.');
  if (toCome > 0) return say('hold', 'Hold your high cards back: a player after you could still beat them.');
  return say('hold', 'The coach lets this trick go and keeps its high cards for later.');
}

/** Cards likely to take a trick, for a bid: aces, the top trumps, a guarded king. */
function strongCards(def: GameDef, hand: HandState, seat: SeatIndex): readonly Card[] {
  const cards = hand.hands[seat];
  const trump = hand.trump.suit;
  const count = (s: Suit): number => cards.filter((c) => c.suit === s).length;
  return cards.filter((c) => {
    if (c.suit === 'wizard') return true;
    if (isSpecialCard(c)) return false;
    if (c.rank === 14) return true;
    if (c.suit === trump) return c.rank >= 12 && cards.length >= 3;
    return c.rank === 13 && count(c.suit) >= 2 && cards.length >= 5;
  });
}

/** Why this game: what it is worth against the bid, and what the hand holds for it. */
function declareReason(hand: HandState, seat: SeatIndex, d: Declaration): string {
  const bid = hand.contract?.level ?? 0;
  const cards = [...hand.hands[seat], ...(hand.kittySeenBy === seat ? (hand.kitty ?? []) : [])];
  const value = declaredValue(cards, d);
  const worth = `It is worth ${value}, which covers your bid of ${bid}.`;
  if (d.game === 'null') return `${worth} Your cards are low enough to stay under every trick.`;
  const trumps = cards.filter((c) => c.rank === 11 || c.suit === d.game).length;
  if (d.game === 'grand') return `${worth} With ${hand.hands[seat].filter((c) => c.rank === 11).length} jacks and your aces you can win the points without a trump suit.`;
  return `${worth} You hold ${trumps} trumps, counting the jacks.`;
}

function trumpCallAdvice(hand: HandState, def: GameDef, seat: SeatIndex, call: TrumpCall): { readonly act: string; readonly why: string } {
  const ranking = rankingOf(def, hand);
  const cards = hand.hands[seat];
  const holding = (s: Suit): readonly Card[] => cards.filter((c) => ranking.effectiveSuit(c, s) === s);
  const turned = hand.trump.flippedCard?.suit ?? null;
  /** "With spades as trump you would hold 3 trumps, the best one among them." */
  const count = (s: Suit, only = false): string => {
    const mine = holding(s);
    const best = Math.max(...buildDeck(def.deck).filter((c) => ranking.effectiveSuit(c, s) === s).map((c) => ranking.rankValue(c, s)));
    const top = mine.some((c) => ranking.rankValue(c, s) === best);
    const k = mine.length;
    return `With ${SUIT_NAME[s].toLowerCase()} as trump you would hold ${only && k < 3 ? 'only ' : ''}${k} ${k === 1 ? 'trump' : 'trumps'}${top ? (k === 1 ? ', the best one' : ', the best one among them') : ''}.`;
  };
  switch (call.kind) {
    case 'orderUp':
      return { act: call.alone ? 'Order it up, alone' : 'Order it up', why: turned !== null ? count(turned) : '' };
    case 'pass':
      if (hand.phase.kind === 'trumpSelection' && hand.phase.challenge !== undefined) return { act: 'Pass', why: 'Double only a game you expect to beat.' };
      return { act: 'Pass', why: turned !== null && hand.phase.kind === 'trumpSelection' && hand.phase.round === 1 ? count(turned, true) : 'No suit of yours is strong enough to name.' };
    case 'name':
      return { act: `Name ${SUIT_SYM[call.suit]}${call.alone ? ', alone' : ''}`, why: count(call.suit) };
    case 'discard':
      return { act: `Discard ${cardName(call.card)}`, why: discardReason(def, hand, seat, call.card) };
    case 'direction':
      return {
        act: call.direction === 'up' ? 'Uptown' : 'Downtown',
        why: call.direction === 'up' ? 'Your high cards will win the tricks.' : 'Your low cards will win the tricks.',
      };
    case 'takeKitty':
      return { act: 'Pick up the skat', why: 'Two more cards to choose from, and you may lay away the two you like least. Only a hand that is already sure is played without them.' };
    case 'declare':
      return { act: `Play ${declarationName(call.declaration)}`, why: declareReason(hand, seat, call.declaration) };    case 'double':
      return { act: 'Say Kontra', why: 'Whatever the hand scores is doubled.' };
    case 'redouble':
      return { act: 'Say Re', why: 'The score doubles again.' };
  }
}

/** What the coach says about `move`, the move it would make for `seat` now. */
export function advise(def: GameDef, hand: HandState, seat: SeatIndex, move: Move, aim: Aim): Advice {
  switch (move.kind) {
    case 'play': {
      const { why, kind } = playAdvice(def, hand, seat, move.card, aim);
      const dummy = seat !== (def.controllerForSeat ? def.controllerForSeat(hand, seat) : seat);
      return { act: `Play ${cardName(move.card)}${dummy ? ' from dummy' : ''}`, why, kind };
    }
    case 'bid': {
      if (move.blind === 'look') return { act: 'Look at your cards', why: 'A blind bid is a long shot for a side far behind. You are not.', kind: 'blind' };
      if (move.blind === 'declare') return { act: 'Bid blind', why: 'Your side is far behind: the big bonus is worth the gamble.', kind: 'blind' };
      const strong = strongCards(def, hand, seat);
      const trumps = hand.hands[seat].filter((c) => c.suit === hand.trump.suit).length;
      const why = hand.openHands
        ? move.bid === 0
          ? 'The coach has read the open cards: no card of yours is sure to win a trick.'
          : `The coach has read the open cards: it counts ${move.bid} ${move.bid === 1 ? 'trick' : 'tricks'} for you.`
        : move.bid === 0
          ? strong.length > 0
            ? `Even ${cardList(strong)} may not win here: the coach promises nothing.`
            : 'No card here is likely to take a trick.'
          : strong.length > 0
            ? `Cards likely to take a trick: ${cardList(strong)}.`
            : trumps > 0
              ? `No ace, but you hold ${trumps === 1 ? 'a trump' : `${trumps} trumps`}.`
              : 'No sure winner: the coach is counting on the lead.';
      return { act: `Bid ${move.bid}`, why, kind: 'bid' };
    }
    case 'call': {
      const text = callLabel(move.call, def.auction?.bidLabel).text;
      const act = move.call.kind === 'bid' ? `Bid ${text}` : move.call.kind === 'double' ? 'Double' : move.call.kind === 'redouble' ? 'Redouble' : 'Pass';
      const meaning = move.call.kind === 'bid' ? (def.auction?.describeBid?.(move.call) ?? '') : '';
      const why = move.call.kind === 'pass' ? auctionPassReason(def, hand, seat) : meaning;
      return { act, why, kind: move.call.kind === 'bid' && move.call.misere ? 'call-misere' : `call-${move.call.kind}` };
    }
    case 'trumpCall':
      return { ...trumpCallAdvice(hand, def, seat, move.call), kind: `trump-${move.call.kind}` };
    // Co-operative games: the table for these arrives with their own screens; the coach names the move.
    case 'claim':
      return { act: 'Take this order', why: '', kind: 'claim' };
    case 'signal':
      return { act: move.card ? `Show ${cardName(move.card)}` : 'Keep your signal', why: '', kind: 'signal' };
    case 'challenge':
      return { act: `Call their bid: ${move.bid}`, why: 'Their play so far fits that number best.', kind: 'challenge' };
    case 'passSelect': {
      if (hand.phase.kind === 'passing' && hand.phase.pass.direction === 'hide') {
        return { act: `Turn ${cardList(move.cards)} face down`, why: 'The others guess your bid from the cards they can see. Keep one that changes the count out of sight.', kind: 'pass' };
      }
      const discard = hand.phase.kind === 'passing' && hand.phase.pass.direction === 'discard';
      // In a game of penalty cards the lesson says to pass the high ones: a pass that does is the plain case.
      const plain = aim !== 'avoid' || move.cards.every((c) => c.rank >= 10 || penaltyOf(def, hand, c) > 1);
      return { act: `${discard ? 'Lay aside' : 'Pass'} ${cardList(move.cards)}${move.premium ? `, and ${move.premium}` : ''}`, why: passReason(def, hand, seat, move.cards, aim, discard), kind: plain ? 'pass' : 'pass-odd' };
    }
  }
}

/** "clubs", for a sentence. */
const suitWord = (s: Suit): string => SUIT_NAME[s].toLowerCase();

/** Why this card leaves the hand when a kitty is taken up or a turned card is picked up. */
function discardReason(def: GameDef, hand: HandState, seat: SeatIndex, card: Card): string {
  const trump = hand.trump.suit;
  const ranking = rankingOf(def, hand);
  const suitOf = (c: Card): Suit => (trump !== null ? ranking.effectiveSuit(c, trump) : c.suit);
  const suit = suitOf(card);
  if (isSpecialCard(card) || suit === trump) return 'The card you need least.';
  const rest = hand.hands[seat].filter((c) => c.id !== card.id && suitOf(c) === suit).length;
  if (rest === 0 && trump !== null) return `Your only ${suitWord(suit).replace(/s$/, '')}: with none left you can trump when ${suitWord(suit)} are led.`;
  if (card.rank <= 10) return `A low ${suitWord(suit).replace(/s$/, '')} that will not win a trick.`;
  return 'The card you need least.';
}

/** Why these cards are the ones to pass or lay aside. */
function passReason(def: GameDef, hand: HandState, seat: SeatIndex, cards: readonly Card[], aim: Aim, discard: boolean): string {
  if (cards.length === 0) return '';
  const left = hand.hands[seat].filter((c) => !cards.some((x) => x.id === c.id));
  if (discard) {
    const bid = def.passing?.bidOf?.(cards);
    return bid !== undefined ? `Laid aside, their suits say your bid: ${bid} ${bid === 1 ? 'trick' : 'tricks'}. They are cards this hand can spare.` : 'Cards this hand can spare.';
  }
  if (aim === 'avoid') {
    const parts: string[] = [];
    const worst = cards.filter((c) => penaltyOf(def, hand, c) > 1);
    if (worst.length > 0) parts.push(`${cardList(worst)} ${worst.length === 1 ? 'is' : 'are'} costly to be caught with.`);
    const emptied = STANDARD_SUITS.filter((s) => cards.some((c) => c.suit === s) && !left.some((c) => c.suit === s));
    if (emptied.length > 0) parts.push(`With no ${suitWord(emptied[0]!)} left you can throw a bad card when ${suitWord(emptied[0]!)} are led.`);
    else if (cards.some((c) => c.rank >= 10 && penaltyOf(def, hand, c) <= 1)) parts.push('High cards win tricks, and here tricks carry the points.');
    return parts.join(' ');
  }
  // A pass between partners: what helps the hand that will play the contract.
  const trump = hand.trump.suit;
  const good = cards.filter((c) => c.suit === trump || c.rank === 14);
  if (good.length > 0) return `${good.length === cards.length ? 'Trumps and aces' : cardList(good)}: what your partner's hand can use most.`;
  return 'Cards your own hand can spare.';
}

/** Why the coach passes in an auction: from who holds the bid now. */
function auctionPassReason(def: GameDef, hand: HandState, seat: SeatIndex): string {
  if (hand.phase.kind !== 'auction') return '';
  const standing = hand.phase.standingBid;
  if (standing === null) return 'Not enough here to open the bidding.';
  const mine = def.partnerships !== undefined && standing.by !== seat && teamOf(def.partnerships, standing.by) === teamOf(def.partnerships, seat);
  if (mine) return "Your partner holds the bid: going higher would promise more than the two hands show.";
  if (standing.by === seat) return 'The bid is yours already.';
  return 'To bid over that would promise more tricks than this hand can find.';
}

/** Why the last trick went where it did: one sentence, from the viewer's side. */
export function trickStory(def: GameDef, hand: HandState, trick: CompletedTrick, viewer: SeatIndex, names: readonly string[], aim: Aim): string {
  const ranking = rankingOf(def, hand);
  const trump = trick.trumpSuit;
  const suitOf = (c: Card): Suit => ranking.effectiveSuit(c, trump);
  const won = trick.plays.find((p) => p.seat === trick.winner);
  if (!won) return '';
  const you = trick.winner === viewer;
  const who = you ? 'You' : (names[trick.winner] ?? 'They');
  const lead = effectiveLeadSuit(trick.plays, trick.leadSuit, ranking, trump);
  const mine = trick.plays.find((p) => p.seat === viewer)?.card;
  if (won.card.suit === 'wizard') return `${who} won it with a Demon, which beats everything.`;
  let line: string;
  if (trump !== null && lead !== null && lead !== trump && suitOf(won.card) === trump) {
    line = `${who} trumped with ${cardName(won.card)}: any trump beats every card of the suit led.`;
  } else if (lead !== null) {
    line = `${who} won it with ${cardName(won.card)}, the highest ${SUIT_NAME[lead].toLowerCase().replace(/s$/, '')} played.`;
  } else {
    line = `${who} won it with ${cardName(won.card)}.`;
  }
  // A big card of another suit that took nothing: the commonest first-hand surprise.
  if (!you && aim !== 'avoid' && mine && !isSpecialCard(mine) && lead !== null && suitOf(mine) !== lead && suitOf(mine) !== trump && mine.rank > won.card.rank) {
    line += ` Your ${cardName(mine)} could not win: it was not of the suit led.`;
  }
  return line;
}
