// Every game's rules in prose: the text of Settings → Rules.
//
// It lived on `GameDef` (`rulesText`) until 4.6, which put about 3 KB of
// gzipped prose that only one dialog reads into the first-paint chunk and
// into both workers (the bot worker and the Cloudflare Worker import the
// defs). Here it is imported by the Rules tab alone, so it loads with the
// Settings dialog. `GameDef` is what the engine asks questions of; nothing
// in the engine, the wire or the server reads a word of this.
//
// A game that plays at several table sizes says what changes with the size
// (the pack, the cards each, who leads), so its entry is a function of the
// seat count. The record is keyed by `GameId`: a new game without an entry
// here does not compile. Change the `gameCopy` concepts with it when a
// rule's wording changes.

import type { GameDef, SeatCount } from '../core/types.js';
import type { GameId } from './index.js';

// Hearts: what is left out of the pack at each size, and the club that leads.
const LOW_CLUB: Readonly<Record<SeatCount, string>> = { 3: '2♣', 4: '2♣', 5: '3♣', 6: '4♣' };
const LEFT_OUT: Readonly<Record<SeatCount, string>> = {
  3: 'Three play with 51 cards, 17 each: the 2♦ is left out. ',
  4: '',
  5: 'Five play with 50 cards, 10 each: the 2♦ and 2♣ are left out. ',
  6: 'Six play with 48 cards, 8 each: the twos and threes of clubs and diamonds are left out. ',
};

// Wizard: the rounds of the full game (60 cards / players), in words.
const NUMBER = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];

const MUTED_HORN =
  'A co-operative game: the whole table wins or loses each hand together. ' +
  'The pack is forty cards: Ace to 9 in four suits, with the Ace low, and four Horns numbered I to IV. The Horns are always trump. ' +
  'Each hand is one lot, with orders the table must meet. A letter is a card turned up at the start: whoever claims it must win the trick that holds it. ' +
  'Whoever holds Horn IV is the Postmaster, who says so, claims first and leads first. Starting with the Postmaster, each courier in turn claims one order until none are left. ' +
  'A stamped letter must be delivered First, Last, or in its numbered order among the numbered letters. ' +
  'A courier who lies low must win no tricks. A courier who takes the count names a number and must win exactly that many tricks. ' +
  'A courier who lies low takes no other order, and lie low cannot be added to an order already held. ' +
  'Later lots bring more. The whistle: every letter must be delivered within a set number of tricks. The roll call: every courier must win at least one trick. ' +
  'A split shift is taken by two couriers, who must end the hand on the same number of tricks, and not on none. ' +
  'A hand delivery names a card that must itself win a trick. A dead drop names a card that must be thrown away: played to a trick led in another suit. ' +
  'Small change asks that some trick be won by an Ace or a 2 of a suit. These belong to the whole table. ' +
  'A bundle is two cards tied together: whoever claims it must win the one trick that holds both. ' +
  'A turned-up letter names only a suit: the first card led in that suit is the letter, and whoever claimed it must win that trick. ' +
  'Horn I may be sent on an errand: it must win a trick that holds a letter, and the letter must still reach its own courier. The errand is dealt in the open to the courier who holds Horn I, and the last letter unclaimed is kept for them while they have none. ' +
  'A courier may have to win the first trick, or the last, in which case the hand is played to its last card. The Postmaster may take neither of those orders. ' +
  'Some nights have a rule that stands as long as the hand does. Quiet Horns: no trick may be won by a Horn, which means nobody may play one, so the table must meet its other orders before a courier has nothing else left to play. Or: nobody may win two tricks in a row. ' +
  'Some lots deal their letters to couriers blind, with nothing to choose; a lie low in such a lot is dealt too, to a courier with no Horn where there is one. ' +
  'Nobody may talk about their cards. Each courier has one postcard a hand: turn one suit card of your hand face up, never a Horn. ' +
  'It is marked as your highest card of that suit, your lowest, your only one, or a middle card that is none of those. It stays in your hand and is played as usual. ' +
  'Before the first lead each courier in turn may send theirs or hold it; a held postcard may be sent later, on your own turn before you play. ' +
  'Lots often change the postcard rule: it may say how many of the suit you hold in place of the mark, show the card alone, be shared by the table, or be forbidden. ' +
  'Follow suit if you can; if you cannot, play anything. The highest Horn wins the trick, or else the highest card of the suit led. ' +
  'The hand stops the moment every order is met, or one can no longer be. A lot that fails is dealt again; a lot that clears moves the table on to the next. ' +
  'A lot that has failed three deals running is dealt with more postcards until it clears: one more for each courier, two more where the table shares them, and one for the whole table on a lot that allows none.';

const UNDER_THE_ROSE =
  'Every hand is dealt face up, all but one card: you can see six of each player\u2019s seven. What you cannot see is that last card, or a bid. ' +
  'Seven cards each from the standard pack. The next card of the pack is turned up: its suit is trump. ' +
  'Look at your own hand and turn one card of your choice face down. When everyone has, the other six cards of every hand are laid face up. Your face-down card stays in your hand, yours to play like any other, and only you know it until you play it. ' +
  'Each player in turn writes down exactly how many tricks they will take. Nobody is told. ' +
  'The player on the dealer\u2019s left leads. Follow suit if you can; if you cannot, play anything. The highest trump wins the trick, or else the highest card of the suit led. ' +
  'Take exactly the tricks you wrote down and you score 10, and a point for each trick. One more or one fewer scores nothing. ' +
  'The call: once in a hand, when you are about to lead to any trick after the first, you may name another player\u2019s bid aloud. ' +
  'If you are right, they pay you the stake and their bid lies face up for the rest of the hand. If you are wrong, you pay them the stake, and everyone knows that number is not theirs. ' +
  'The stake is the number of tricks still to play: 6 before the second trick, down to 1 before the last. ' +
  'A bid that lies face up cannot be called again. You then lead as usual. ' +
  'So every card you play tells the table something about your number, and the card you hold face down is where a number can hide. ' +
  'All bids are shown when the hand ends. A match is seven hands, and the highest total wins.';

const TEXT: Readonly<Record<GameId, string | ((n: SeatCount) => string)>> = {
  sloppySeconds: 
    'Score the second-most card-points in each suit — ranked by distinct total, so if seats tie at that second-highest value they all credit it (aces count 1, not their face 14). Trump emerges mid-hand from the second suit broken (the first off-suit play marks a suit ineligible; the second sets trump). Every hand scores at least 5: anything less, a blank hand included, is raised to 5. First to 300 wins.',
  whist: 
    'Partnership trick-taker: you and the player opposite against the other two. Thirteen cards each; the dealer’s last card is turned up and its suit is trump. The player left of the dealer leads; follow suit if you can, otherwise play anything. The highest trump wins the trick, or the highest card of the suit led. The side that takes more than six tricks scores 1 point for each trick over six; the other side scores nothing. First side to 7 points wins.',
  cutthroatWhist: 
    'Whist with no partners: every player for themselves. Thirteen cards each; the dealer’s last card is turned up and its suit is trump. Follow suit if you can. Each trick you win is 1 point. First to 30 wins.',
  ohHell: (n) =>
    (n === 6
      ? 'A series of hands that shrink and grow. With six at the table the pack allows eight cards each, so the hands are eight cards, down to one, then back up to eight.'
      : 'A series of hands that shrink and grow: ten cards each, then nine, down to one, then back up to ten.') +
    ' After the deal the next card is turned up: its suit is trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The hook: the dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can. You score 1 point for every trick you take, and 10 more if you took exactly what you bid. The highest total after the last hand wins.',
  hearts: (n) =>
    `${LEFT_OUT[n]}Avoid points. Each heart = 1, Q♠ = 13. Can't lead hearts until broken (unless hearts is all you hold), and no point cards may be played on the first trick (unless that's all you hold). Player with ${LOW_CLUB[n]} leads first trick. Shoot the moon: take all 26 and opponents each get 26 instead; if that would end the match with you behind, 26 comes off your own score instead. The first to 100 ends the match and the lowest score wins. Pass 3 cards in rotation: ${n % 2 === 0 ? 'L, R, A, hold' : 'L, R, hold'}.`,
  wizard: (n) =>
    `60-card deck: the usual 52, four Demons and four Jesters. ${NUMBER[60 / n]} rounds: one card each in the first, two in the second, up to all ${NUMBER[60 / n]!.toLowerCase()}. After the deal the next card is turned up: its suit is trump. A Jester turned means no trump; a Demon turned lets the dealer choose trump after looking at their hand; the last round has no card to turn and no trump. Each player bids exactly how many tricks they will take. Follow suit if you can, but a Demon or Jester may always be played. The first Demon played wins the trick, and leading a Demon frees everyone from following suit. Jesters always lose — except a trick of nothing but Jesters, which goes to the player who led. Hit your bid: 20 + 10 a trick. Miss: −10 for each trick over or under. The highest total after the last round wins.`,
  diminishingWhist: 
    "Hand 1 dealt 7 cards each, hand 2 dealt 6, …, hand 7 dealt 1, then repeat at 7. Trump is the top card of the undealt stock, turned face up (house rule: the dealer's own last card, as in Whist). Score = tricks won, cumulative. First to 14 tricks wins.",
  spades: 
    'Partnership trick-taker: you and the player opposite against the other two. Spades are always trump. Each player bids 0 to 13 tricks and partners’ bids are added together. Make the total and your side scores 10 for each trick bid plus 1 for each extra; miss it and lose 10 for each trick bid. Bid 0 for nil: +100 to the team if you take no tricks, −100 if you take any; tricks the nil bidder wins never count toward the team contract, only as bags. Blind nil (a house rule, off unless the table turns it on): when your side is at least 100 behind you may bid nil before looking at your cards, for +200 or −200, and you then swap two cards with your partner. Spades may not be led until broken. Sandbags: every 10 accumulated overtricks cost the team 100 points. First team to 500 wins.',
  bridge: 
    'Contract Bridge. You and the player opposite are partners. A multi-round auction of calls — level 1–7 × ' +
    'strain (♣<♦<♥<♠<NT) plus Pass/Double/Redouble — ends after three consecutive passes follow a ' +
    'bid (four opening passes with no bid at all pass the board out, scored zero). The ' +
    'final bid sets the contract: its strain is trump (or No-Trump), and the declarer is the first ' +
    'of the contract side to have named that strain. The player to declarer’s left leads; the ' +
    'declarer’s partner becomes the dummy, exposed face-up and played by the declarer. Score per ' +
    'board: made contracts earn trick points + part-score/game/slam bonuses (doubled/redoubled and ' +
    'vulnerability adjust the stakes); defeated contracts pay undertrick penalties to the defenders. ' +
    'Vulnerability follows the standard 16-board cycle, raising both the bonuses and the penalties. ' +
    'First partnership to the target wins.',
  bridgeImps: 
    'Contract Bridge scored against a field, as at a duplicate club. Play is identical to Bridge: the ' +
    'auction sets the contract, the declarer plays the dummy, vulnerability follows the 16-board cycle. ' +
    'Every board is also played at nine other tables by bots holding the same cards, some bidding boldly, ' +
    'some soundly. Your score less each table’s becomes IMPs on the standard scale (20 points = 1 IMP, ' +
    '500 = 11, 4000+ = 24), minus when that table did better, and the board is the average of the nine, ' +
    'in tenths. So going down can gain, when the field went down more. Your opponents stand at the ' +
    'reverse of your figure. A passed-out board is compared like any other result. A match is 8, 16 or ' +
    '24 boards; finish above the field to win.',
  euchre: 
    'Partnership trick-taker with 24 cards (9 to ace), five each; partners sit opposite. The top card of the four left over is turned up. From the dealer’s left, each player may order it up (its suit is trump; the dealer takes the card and discards one) or pass. If all four pass it is turned down, and each player in turn may name any other suit as trump or pass — the dealer must name one. The jack of trump (right bower) is the highest trump, the jack of the same colour (left bower) the second highest, and the left bower counts as a trump, not as its own suit, for following. Player left of the dealer leads; follow suit if able. The side that made trump scores 1 point for three or four tricks and 2 for all five; if it takes fewer than three it is euchred and the other side scores 2. Whoever makes trump may go alone: their partner lays their cards down and sits the hand out, and all five tricks alone score 4 (three or four still score 1). First team to 10 wins.',
  knockoutWhist: 
    'Seven cards each, then six, down to one. The first trump is turned from the stock; after that, whoever took the most tricks names trump and leads (on a tie, trump is turned again, and whichever tied player won a trick last leads). Take no tricks and you are out, except that the first player this happens to (or players, if several blank on the same hand) gets a dog’s life: one card next hand, and a trick puts them back in. Take every trick of a hand, or be the last one standing, to win; after the one-card hand, whoever takes that trick wins.',
  ninetyNine: 
    'Three players, 36 cards (six to ace), twelve each. Bid by laying three cards aside face down: each ♦ counts 0, ♠ 1, ♥ 2, ♣ 3, and the total is how many of the nine tricks you must take, exactly. Every trick scores 1. Make your bid and score 30 if you are the only one, 20 each if two make it, 10 each if all three do. With your discard you may declare (your bid-cards are shown: +30 if you make it, otherwise each opponent scores 30) or reveal (your whole hand is shown too: ±60). Only one premium stands: a reveal beats a declaration, then the player nearest the dealer’s left. The first hand has no trump; after that, trump is ♦ if nobody made their bid last hand, ♠ if one did, ♥ if two, ♣ if all three. Bids are shown when the hand ends. First to 100 wins.',
  fiveHundred: 
    'Partnership trick-taker with 43 cards (5 to ace, the red 4s and a joker), ten each and three in the kitty; partners sit opposite. From the dealer’s left, each player bids how many tricks of the ten their side will take, 6 to 10, in spades, clubs, diamonds, hearts or no-trumps (ranked in that order), or passes; a pass is final. Each bid must be worth more than the last. The highest bidder picks up the kitty, discards three cards, and leads. The joker is the highest trump, then the jack of trump (right bower) and the jack of the same colour (left bower), which counts as a trump. In no-trumps the joker wins any trick it is played to, but may only be played when you have none of the suit led; if you lead it you name the suit the others must follow, one that has not been led before. Misère is a bid to lose every trick at no-trumps, playing alone while your partner sits out: worth 250, it outranks every bid of seven and is outranked by every bid of eight, and may be bid only after someone has bid seven. Open misère is the same with your hand face up after the first trick: worth 500, it ranks between 10♦ and 10♥ and may be bid at any time. In a misère, a player with none of the suit led must play the joker, and the defenders score nothing. Bids are worth 40 for 6♠, 20 more for each strain up and 100 more for each trick up (10 no-trumps = 520). Make your bid and score it (all ten tricks on a bid worth less than 250 scores 250); fail and lose it. The defenders score 10 for each trick they take. A side wins only by making a bid that takes it to 500: the defenders’ trick points stop at 490. A side at −500 loses. If everyone passes the hand is thrown in.',
  blackMaria: 
    'Three players, 51 cards (no 2♣), seventeen each. Before play everyone passes three cards to the player on their right. The player on the dealer’s left leads any card; follow suit if you can, otherwise play anything. There is no trump, and hearts may be led at any time. Highest card of the suit led takes the trick. Each heart you take costs 1 point, the A♠ 7, the K♠ 10 and the Q♠ (Black Maria) 13: 43 points a hand. When someone reaches 100 the lowest score wins.',
  romanianWhist: 
    '32 cards: ace high down to the seven. Twenty-four hands: four hands of one card each, then two, three, up to seven, four hands of eight, and back down the same way to four hands of one. After the deal the next card is turned up: its suit is trump. An eight-card hand uses the whole pack, so it has no trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The hook: the dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can; if you cannot, you must play a trump if you have one. Take exactly your bid and you score 5 plus the bid. Miss and you lose 1 point for every trick over or under. The highest total after the last hand wins.',
  contractWhist: 
    'Thirteen hands: seven cards each, then six, down to one, then back up to seven. After the deal the next card is turned up: its suit is trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can. You score 1 point for every trick you take, and 10 more if you took exactly what you bid. The highest total after the last hand wins.',
  pitch: 
    'Partnership trick-taker for four, partners sitting opposite, six cards each from a full pack. From the dealer’s left each player in turn passes or bids 2, 3, 4 or Smudge, each bid higher than the last. The dealer speaks last and may steal the bid by matching it; if the other three pass, the dealer must bid 2. The high bidder is the pitcher, and the suit of the first card they lead is trump. If you hold the suit led you must follow suit or play a trump (you may trump even when you could follow); with none of the suit led you may play anything. Four points are at stake: High, to the side dealt the highest trump in play; Low, to the side that wins the lowest trump in play in a trick; Jack, to the side that wins the jack of trumps, if it was dealt; and Game, to the side whose tricks hold more card points (ace 4, king 3, queen 2, jack 1, ten 10; a tie gives it to nobody). The pitching side scores the points it won if they cover its bid; if not it is set back, losing its bid. The other side always scores what it won. Smudge is a bid to win all four points and all six tricks: 5 if made, set back 5 if not. Scores can go below zero. First side to 21 wins, but a side can only go out at the end of a hand in which it made its own bid.',
  bidWhist: 
    'Partnership trick-taker for four, partners sitting opposite, with 54 cards: the full pack and a big and a little joker. Twelve cards each; six go face down as the kitty. From the dealer’s left each player in turn passes or makes one bid: a number from 3 to 7 (the books, or tricks, their side will take over six) and uptown, downtown or no trump. A bid must outrank the last: a higher number, or no trump over a trump bid of the same number; uptown and downtown are equal. If the first three pass, the dealer must bid. The high bidder names the trump suit, or after a no-trump bid says whether the hand is played uptown or downtown, then picks up the kitty and discards six cards face down. Those six are the bidder’s first book, so there are thirteen books in all. The bidder leads; follow suit if you can. Uptown, cards rank ace high down to the two. Downtown the ace is still highest, then the 2, 3, 4 and so on, with the king lowest. With a trump suit the big joker is the highest trump and the little joker the second. At no trump the jokers are dead: they can never win a trick, may be played only when you cannot follow suit, and if one is led the next card played sets the suit. If the bidding side takes at least six books plus its bid it scores one point for every book over six; if not it loses its bid. A no-trump hand counts double. The other side scores nothing. The first side to 7 wins, and a side that falls to −7 loses.',
  pinochle: 
    'Partnership trick-taker for four, partners sitting opposite, with 48 cards: two each of the ace, ten, king, queen, jack and nine in every suit. Cards rank ace, ten, king, queen, jack, nine: the ten is the second-highest card. Twelve cards each. From the dealer’s left each player in turn passes or bids a number, starting at 250 and rising in tens; once you pass you are out of the bidding. If the first three pass, the dealer has the bid at 250. The high bidder names trumps. The bidder’s partner then passes four cards across the table, and the bidder passes any four back. Everyone now lays down their meld, scores it and picks it up again. With trumps: a run (A 10 K Q J of trumps) 150, or 190 with a second king or queen and 230 with both; two runs 1500; a king and queen of trumps 40; each nine of trumps 10. A king and queen of another suit 20. A pinochle (queen of spades and jack of diamonds) 40, both pinochles 300. An ace of every suit 100, kings 80, queens 60, jacks 40; two of every suit ten times as much. A card may count in one meld of each kind: a run, marriage or nine; a pinochle; an around. The bidder leads. You must follow suit; you must play a card that beats the best card so far in the suit led if you can; with none of the suit led you must play a trump, and beat any trump already played if you can; with neither you may play anything. Of two identical cards the first played wins. Each ace, ten and king taken in tricks counts 10 and the last trick counts 10, making 250 in a hand. If the bidding side’s meld and trick points come to at least its bid it scores them all; if not it scores nothing for the hand and loses its bid. If the bid is more than the bidders’ meld plus 250 the hand is not played: they lose the bid and the other side scores its meld. The other side scores its meld and trick points, but only if it took at least one point in tricks; with none it keeps only its nines of trumps. Scores can go below zero. First side to 1500 wins; if both get there on the same hand, the bidding side wins.',
  rook: 
    'Partnership trick-taker for four, partners sitting opposite, with 41 Rook cards: the 5 to the 14 in red, yellow, green and black, and the Rook Bird. The 14 is the highest card of a colour and the 5 the lowest. Nine cards each; five go face down as the nest. From the dealer’s left each player in turn passes or bids a number, from 70 to 120 in fives: the points their side will take. Once you pass you are out of the bidding, and if the first three pass the dealer has the bid at 70. The high bidder picks up the nest, lays any five cards face down in its place, and then names the trump colour. The player on the dealer’s left leads. Follow the colour led if you can; with none of it play anything. The highest trump wins the trick, or the highest card of the colour led if there is no trump. The Rook Bird is the highest trump. It may be played to any trick, even when you could follow; if it is led the others must play trumps, and if trumps are led and it is your only trump you must play it. Each 5 taken in tricks counts 5, each 10 and each 14 counts 10, and the Rook Bird 20, making 120 in a hand. The five cards laid away go to the side that wins the last trick, counters and all. If the bidding side takes at least its bid it scores everything it took; if not it scores nothing for the hand and loses its bid. The other side always scores what it took. Scores can go below zero. The first side to 300 wins; if both get there on the same hand, the higher score wins.',
  skat: 
    'Three players, 32 cards (7 to ace), ten each and two face down: the skat. One player, the declarer, plays alone against the other two. Who declares is settled by bidding numbers. Each number is the least value of the game its bidder is willing to play; 18 is the lowest. The player after the dealer’s left-hand neighbour bids first, to that neighbour, who answers each number with “hold” (I would play at that too) or passes; whoever passes is out. The dealer then bids on to the survivor in the same way. The last player in is the declarer, at the last number named. If nobody bids, the dealer’s left-hand neighbour may play at 18 or the hand is thrown in. The declarer may pick up the skat and discard any two cards, or leave it and play “Hand”, then announces the game. In a suit game that suit is trumps; in a Grand only the four jacks are. In both, the jacks are the highest trumps, ranking clubs, spades, hearts, diamonds, and in every suit the ten ranks just below the ace: A 10 K Q 9 8 7. A jack belongs to the trump suit, not the suit printed on it. The dealer’s left-hand neighbour leads; follow suit if you can, otherwise play anything. The cards count: ace 11, ten 10, king 4, queen 3, jack 2, which is 120 in all, and the declarer needs 61, counting the two cards of the skat. Taking 90 is schneider; taking every trick is schwarz. In Null there are no trumps, the cards rank A K Q J 10 9 8 7, and the declarer must lose every trick: the hand stops the moment the declarer takes one. What a game is worth: its base value (diamonds 9, hearts 10, spades 11, clubs 12, Grand 24) times a multiplier. Count the matadors: the top trumps in unbroken sequence from the jack of clubs that the declarer holds (“with”) or lacks (“without”), counting the skat. Add 1 for the game, 1 for Hand, 1 for schneider, 1 for schwarz. A Hand player may also announce schneider (1 more), schwarz (1 more) or play Ouvert, cards face up, undertaking every trick (1 more). Clubs with two matadors is 3 × 12 = 36. Null is worth 23, Null Hand 35, Null Ouvert 46, Null Ouvert Hand 59. A declarer who wins scores the game’s value; one who loses, or whose game turns out worth less than the bid, loses twice the value. The defenders score nothing. After the agreed number of deals the highest score wins.',
  mutedHorn: (n) =>
    n === 3 ? `${MUTED_HORN} At a table of three, one card is left over and turned face up: the dead letter. It is never a Horn and no order names it.` : MUTED_HORN,
  underTheRose: UNDER_THE_ROSE,
};

/** The rules of `def` in prose, at its table size; empty for a def that is not a shipped game. */
export function rulesText(def: GameDef): string {
  if (!Object.hasOwn(TEXT, def.id)) return '';
  const text = TEXT[def.id as GameId];
  return typeof text === 'string' ? text : text(def.seatCount ?? 4);
}
