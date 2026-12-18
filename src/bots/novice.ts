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
//     the lowest trump that does; otherwise throw the lowest card. It goes on
//     taking tricks after its bid is made.
//   - Avoiding points (Hearts, Black Maria, its own misère): always the
//     lowest card, which keeps the dangerous high ones for later; with none
//     of the suit led, the card worth the most points, then the highest.
//   - Bids a trick for each ace, king and high trump. Passes its three
//     highest cards.
//   - Auctions, naming trump and discards are the standard bot's: a
//     beginner who bids from the card on the table in front of them.

import { rankingOf, type Card } from '../core/types.js';
import { wouldWin } from '../modules/trickWinner.js';
import { sealedPlay } from './botKits.js';
import { avoidancePenalty, tacticianBot } from './tactician.js';
import type { BotContext, BotStrategy } from './types.js';

function noviceChooseCard(ctx: BotContext): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('novice: no legal moves');
  if (legal.length === 1 || state.phase.kind !== 'playing') return legal[0]!;
  // In a co-operative game a partner who ignores the orders loses every lot for the table
  // (lab/muted-horn.md): the Novice plays the orders' rules there, as the Tactician does.
  if (def.coop) return tacticianBot.chooseCard(ctx);
  // Under the Rose: it plays toward its number by rule, reads nobody and never calls.
  if (def.challenge) return sealedPlay(ctx, legal, 0);
  const trump = state.trump.suit;
  const ranking = rankingOf(def, state);
  const rv = (c: Card): number => ranking.rankValue(c, trump);
  const isTrump = (c: Card): boolean => trump !== null && ranking.effectiveSuit(c, trump) === trump;
  const byValue = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) => Number(isTrump(a)) - Number(isTrump(b)) || rv(a) - rv(b));
  const low = (cards: readonly Card[]): Card => byValue(cards)[0]!;
  const high = (cards: readonly Card[]): Card => byValue(cards)[cards.length - 1]!;
  const trick = state.phase.trick;
  const leading = trick.plays.length === 0;
  const avoiding =
    def.botHints.tacticianStyle === 'pointAvoidance' || (state.contract?.misere !== undefined && state.contract.declarer === seat);

  if (avoiding) {
    const penalty = def.botHints.tacticianStyle === 'pointAvoidance' ? avoidancePenalty(def, state) : () => 0;
    // "Get the big cards out of the way": it leads its highest harmless card.
    if (leading) {
      const harmless = legal.filter((c) => penalty(c) === 0);
      return high(harmless.length > 0 ? harmless : legal);
    }
    const lead = trick.leadSuit;
    const following = lead !== null && legal.some((c) => ranking.effectiveSuit(c, trump) === lead);
    // Following, it throws a high card on a trick that looks harmless so far, and goes low once a point is down.
    if (following) return trick.plays.some((p) => penalty(p.card) > 0) ? low(legal) : high(legal);
    // None of the suit: its highest card, whatever it is worth.
    return [...legal].sort((a, b) => rv(b) - rv(a))[0]!;
  }

  // Its best card first, trumps and all.
  if (leading) return high(legal);
  const winners = legal.filter((c) => wouldWin(c, trick, trump, ranking));
  // It wins with its best card (and ruffs with its biggest trump) ...
  if (winners.length > 0) return high(winners);
  // ... and when it cannot win it does not think to save the high ones: a card from the middle.
  const sorted = byValue(legal);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function noviceBid(ctx: BotContext): number {
  const { state, def, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const max = def.bidding?.maxBid(hand.length) ?? hand.length;
  // Hopeful: a trick for each ace, king and queen, and for every trump. (Counting
  // only aces and kings was tried and made it stronger: lab/bot-experiments.md.)
  const trump = state.trump.suit;
  const ranking = rankingOf(def, state);
  let bid = 0;
  for (const c of hand) {
    const isTrump = trump !== null && ranking.effectiveSuit(c, trump) === trump;
    if (c.rank >= 12 || isTrump) bid++;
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
  // Bid-by-discard (Ninety-Nine): it lays aside its three lowest cards without reading what they bid.
  chooseDiscard: (ctx) => ({
    cards: [...(ctx.state.hands[ctx.seat] ?? [])].sort((a, b) => a.rank - b.rank).slice(0, ctx.def.passing?.passSize ?? 3),
    premium: null,
  }),
  ...(tacticianBot.chooseCall ? { chooseCall: tacticianBot.chooseCall } : {}),
  ...(tacticianBot.chooseTrumpCall ? { chooseTrumpCall: tacticianBot.chooseTrumpCall } : {}),
  ...(tacticianBot.chooseClaim ? { chooseClaim: tacticianBot.chooseClaim } : {}),
  ...(tacticianBot.chooseSignal ? { chooseSignal: tacticianBot.chooseSignal } : {}),
  ...(tacticianBot.prepare ? { prepare: tacticianBot.prepare } : {}),
};
