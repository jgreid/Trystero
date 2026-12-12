// The novice: a beginner who knows the rules and one habit, and plays one
// trick at a time. It replaces the Random bot as the easy opponent (Random
// stays as the benches' floor): a random card teaches a new player nothing
// and beats nobody, where a beginner's habits lose in ways a person can see
// and learn to punish.
//
// What it does not do is what the levels above add: it remembers no card
// that has gone, never thinks about its partner (it will trump partner's
// ace), plans no set piece (a moon, a nil, a misère), and looks no further
// than the trick on the table.
//
//   - Taking tricks (most games): lead the highest card held, off trumps
//     while there is one; follow with the highest card that wins, ruff with
//     the lowest trump that does; otherwise throw the lowest card. Once its
//     own bid is made it ducks.
//   - Avoiding points (Hearts, Black Maria, its own misère): always the
//     lowest card, which keeps the dangerous high ones for later; with none
//     of the suit led, the card worth the most points, then the highest.
//   - Bids a trick for each ace, king and high trump. Passes its three
//     highest cards.
//   - Auctions, naming trump and discards are the standard bot's: a
//     beginner who bids from the card on the table in front of them.

import { rankingOf, type Card } from '../core/types.js';
import { wouldWin } from '../modules/trickWinner.js';
import { avoidancePenalty, tacticianBot } from './tactician.js';
import type { BotContext, BotStrategy } from './types.js';

function noviceChooseCard(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('novice: no legal moves');
  if (legal.length === 1 || state.phase.kind !== 'playing') return legal[0]!;
  const trump = state.trump.suit;
  const ranking = rankingOf(def, state);
  const rv = (c: Card): number => ranking.rankValue(c, trump);
  const isTrump = (c: Card): boolean => trump !== null && ranking.effectiveSuit(c, trump) === trump;
  const low = (cards: readonly Card[]): Card => [...cards].sort((a, b) => Number(isTrump(a)) - Number(isTrump(b)) || rv(a) - rv(b))[0]!;
  const high = (cards: readonly Card[]): Card => [...cards].sort((a, b) => Number(isTrump(a)) - Number(isTrump(b)) || rv(b) - rv(a))[0]!;
  const trick = state.phase.trick;
  const leading = trick.plays.length === 0;

  const bid = state.bids[seat];
  const won = state.completedTricks.filter((t) => t.winner === seat).length;
  const avoiding =
    def.botHints.tacticianStyle === 'pointAvoidance' ||
    (state.contract?.misere !== undefined && state.contract.declarer === seat) ||
    false;

  if (avoiding) {
    if (leading) return low(legal);
    const lead = trick.leadSuit;
    const following = lead !== null && legal.some((c) => ranking.effectiveSuit(c, trump) === lead);
    if (following) return low(legal);
    // None of the suit: the card it least wants to be left with.
    const penalty = def.botHints.tacticianStyle === 'pointAvoidance' ? avoidancePenalty(def, state) : () => 0;
    return [...legal].sort((a, b) => penalty(b) - penalty(a) || rv(b) - rv(a))[0]!;
  }

  if (leading) return high(legal);
  const winners = legal.filter((c) => wouldWin(c, trick, trump, ranking));
  if (winners.length === 0) return low(legal);
  const inSuit = winners.filter((c) => !isTrump(c) || ranking.effectiveSuit(c, trump) === trick.leadSuit);
  // Following suit it spends its best card; ruffing, its smallest trump.
  return inSuit.length > 0 ? [...inSuit].sort((a, b) => rv(b) - rv(a))[0]! : [...winners].sort((a, b) => rv(a) - rv(b))[0]!;
}

function noviceBid(ctx: BotContext): number {
  const { state, def, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const trump = state.trump.suit;
  const ranking = rankingOf(def, state);
  const max = def.bidding?.maxBid(hand.length) ?? hand.length;
  // A trick for each ace and king, and for each trump from the jack up.
  let bid = 0;
  for (const c of hand) {
    const isTrump = trump !== null && ranking.effectiveSuit(c, trump) === trump;
    if (c.rank >= 13 || (isTrump && c.rank >= 11)) bid++;
  }
  bid = Math.max(0, Math.min(max, bid));
  if (state.phase.kind === 'bidding' && state.phase.hookForbidden === bid) bid = bid < max ? bid + 1 : bid - 1;
  return bid;
}

function novicePass(ctx: BotContext): readonly Card[] {
  const { state, def, seat } = ctx;
  if (def.botHints.tacticianStyle !== 'pointAvoidance') return tacticianBot.choosePass!(ctx);
  const size = def.passing?.passSize ?? 3;
  return [...(state.hands[seat] ?? [])].sort((a, b) => b.rank - a.rank).slice(0, size);
}

export const noviceBot: BotStrategy = {
  id: 'novice',
  name: 'Novice',
  chooseCard: noviceChooseCard,
  chooseBid: noviceBid,
  choosePass: novicePass,
  ...(tacticianBot.chooseDiscard ? { chooseDiscard: tacticianBot.chooseDiscard } : {}),
  ...(tacticianBot.chooseCall ? { chooseCall: tacticianBot.chooseCall } : {}),
  ...(tacticianBot.chooseTrumpCall ? { chooseTrumpCall: tacticianBot.chooseTrumpCall } : {}),
  ...(tacticianBot.prepare ? { prepare: tacticianBot.prepare } : {}),
};
