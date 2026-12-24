// The guided first hand of every game (4.0): what the coach says before each
// kind of decision, what tricks are for (`aim`, read by data/coach.ts), and the
// deal the lesson is played on.
//
// The deal each lesson is played on, and how many hands it lasts, are in
// data/lessonDeals.ts (the table needs them before this chunk has loaded).
//
// UI copy, so it may know each game by id (the engine never does). The rules
// stay in each game's entry in `games/rulesText.ts`; this says what to think about.

import type { HandPhaseKind } from '../../core/types.js';
import type { Aim } from './coach.js';
import type { GameId } from '../../games/index.js';

export interface Lesson {
  readonly aim: Aim;
  /** The game in one sentence, said before the first decision. */
  readonly goal: string;
  /** What this kind of decision is and what to weigh, said the first time it comes up. */
  readonly at: Partial<Record<HandPhaseKind, string>>;
  /** How the hand was scored, said on the hand's summary. */
  readonly scoring: string;
}

const FOLLOW = 'You must follow the suit led if you can.';

export const LESSONS: Readonly<Record<GameId, Lesson>> = {
  whist: {
    aim: 'tricks',
    goal: 'You and North are partners. Each round of four cards is a trick: your side wants more than six of the thirteen.',
    at: { playing: `${FOLLOW} The highest card of that suit wins, unless someone who is out of it plays a trump.` },
    scoring: 'Your side scores 1 for every trick past six. First side to 7 wins.',
  },
  cutthroatWhist: {
    aim: 'tricks',
    goal: 'No partners here. Each round of four cards is a trick, and every trick you take is a point.',
    at: { playing: `${FOLLOW} The highest card of that suit wins, unless someone who is out of it plays a trump.` },
    scoring: 'One point for each trick. First to 30 wins.',
  },
  diminishingWhist: {
    aim: 'tricks',
    goal: 'Every trick you take is a point. The hands get shorter: seven cards now, six next, down to one.',
    at: { playing: `${FOLLOW} The highest card of that suit wins, unless someone who is out of it plays a trump.` },
    scoring: 'One point for each trick. First to 14 wins.',
  },
  knockoutWhist: {
    aim: 'tricks',
    goal: 'Take at least one trick each hand or you are knocked out. Most tricks gets to name the next trump.',
    at: {
      playing: `${FOLLOW} The highest card of that suit wins, unless someone who is out of it plays a trump.`,
      trumpSelection: 'You took the most tricks, so you choose the trump suit: pick the suit you hold most of.',
    },
    scoring: 'Anyone with no trick is out. The hands shrink by a card each time until one player is left.',
  },
  ohHell: {
    aim: 'exact',
    goal: 'Say how many tricks you will take, then take exactly that many: one more or one fewer and the bonus is gone.',
    at: {
      bidding: 'Count the cards you expect to win with: aces, and high trumps. Low cards and short suits win nothing.',
      playing: `${FOLLOW} Win the tricks you counted on, and get under everything else.`,
    },
    scoring: '1 point a trick, and 10 more for taking exactly your bid.',
  },
  contractWhist: {
    aim: 'exact',
    goal: 'Say how many tricks you will take, then take exactly that many: one more or one fewer and the bonus is gone.',
    at: {
      bidding: 'Count the cards you expect to win with: aces, and high trumps. Low cards and short suits win nothing.',
      playing: `${FOLLOW} Win the tricks you counted on, and get under everything else.`,
    },
    scoring: '1 point a trick, and 10 more for taking exactly your bid.',
  },
  romanianWhist: {
    aim: 'exact',
    goal: 'Bid the exact number of tricks you will take. The first four hands are one card each: your card wins, or it does not.',
    at: {
      bidding: 'With one card, bid 1 only on an ace or a high trump. Later, count aces and high trumps.',
      playing: `${FOLLOW} If you cannot, you must play a trump when you have one.`,
    },
    scoring: 'An exact bid scores 5 plus the bid. A miss costs 1 for each trick you were off.',
  },
  wizard: {
    aim: 'exact',
    goal: 'Bid the exact number of tricks you will take. The first round is one card each, and a card is added every round.',
    at: {
      bidding: 'A Demon is a sure trick and a Jester a sure loss. Otherwise count aces and high trumps.',
      trumpSelection: 'A Demon was turned up, so the dealer names the trump suit. That is you: name the suit you hold most of.',
      playing: `${FOLLOW} A Demon or a Jester may be played at any time: the first Demon wins the trick, a Jester never does.`,
    },
    scoring: 'An exact bid scores 20 plus 10 a trick. A miss loses 10 for each trick you were off.',
  },
  spades: {
    aim: 'exact',
    goal: 'You and North are partners. Each of you bids a number of tricks; together you must take at least the total.',
    at: {
      bidding: 'Count aces and kings, and your high spades: spades are always trump. Bid what you are sure of.',
      passing: 'A blind nil swaps two cards with your partner: send your highest, and hope for low ones back.',
      playing: `${FOLLOW} Spades cannot be led until one has been played on another suit.`,
    },
    scoring: 'Make the total and score 10 a trick bid, plus 1 for each extra. Ten extras in a match cost 100, so do not pile them up.',
  },
  hearts: {
    aim: 'avoid',
    goal: 'Tricks are bad here. Each heart you take costs 1 point and the queen of spades costs 13. Lowest score wins.',
    at: {
      passing: 'First you pass three cards to another player. Get rid of the dangerous ones: the Q♠, the A♠ and K♠ that might catch her, and high hearts.',
      playing: `${FOLLOW} When you are out of the suit led, you may throw any card: that is the moment to get rid of a heart or the Q♠.`,
    },
    scoring: 'Each heart taken is 1 point, the Q♠ 13. The game ends when someone reaches 100, and the lowest score wins.',
  },
  blackMaria: {
    aim: 'avoid',
    goal: 'Tricks are bad here. Hearts cost 1 each, and the top spades cost a lot: the ace 7, the king 10, the queen 13.',
    at: {
      passing: 'First you pass three cards to the player on your right. Get rid of high spades and high hearts, unless you hold plenty of low ones to hide behind.',
      playing: `${FOLLOW} When you are out of the suit led, you may throw any card: that is the moment to get rid of a penalty card.`,
    },
    scoring: 'Hearts 1 each, A♠ 7, K♠ 10, Q♠ 13. When someone reaches 100, the lowest score wins.',
  },
  sloppySeconds: {
    aim: 'second',
    goal: 'In each suit, the player who wins the second-most points scores them. Take some of a suit, but not the most.',
    at: {
      playing: `${FOLLOW} There is no trump at first: the second suit that somebody fails to follow becomes trump. Watch who is collecting which suit.`,
    },
    scoring: 'Each suit pays the player with the second-highest total in it. Every hand scores at least 5. First to 300.',
  },
  ninetyNine: {
    aim: 'exact',
    goal: 'Three cards you lay aside are your bid, and you must take exactly that many of the nine tricks.',
    at: {
      passing: 'Each card laid aside counts by its suit: ♦ 0, ♠ 1, ♥ 2, ♣ 3. Choose three that add up to the tricks you expect, and that you can do without.',
      playing: `${FOLLOW} There is no trump in the first hand. Win the tricks you bid, and get under the rest.`,
    },
    scoring: 'A point a trick. Players who make their bid share a bonus: 30 for one alone, 20 each for two, 10 each for all three.',
  },
  euchre: {
    aim: 'tricks',
    goal: 'You and North are partners. There are five tricks: the side that chooses trump must take at least three.',
    at: {
      trumpSelection: 'A card is turned up. Order it up to make its suit trump, or pass. The jack of trumps is the best card, and the other jack of the same colour is second.',
      playing: `${FOLLOW} The other jack of the trump colour counts as a trump, not as its own suit.`,
    },
    scoring: 'The side that chose trump scores 1 for three or four tricks, 2 for all five. With fewer than three, the other side scores 2. First to 10.',
  },
  bridge: {
    aim: 'tricks',
    goal: 'You and North are partners. First an auction: the highest bid becomes the contract, a promise to take that many tricks past six.',
    at: {
      auction: 'A bid names tricks past six and a trump suit (or NT, no trumps). Count points: ace 4, king 3, queen 2, jack 1. About 12 is enough to open.',
      playing: `${FOLLOW} The declarer plays two hands: their own and their partner’s, the dummy, which is laid face up.`,
    },
    scoring: 'Make the contract and score its tricks, with a bonus for a game or a slam. Fall short and the other side scores for each trick you were down.',
  },
  bridgeImps: {
    aim: 'tricks',
    goal: 'Bridge, with the same cards played at nine other tables. What counts is how you did against them, not the cards you were dealt.',
    at: {
      auction: 'A bid names tricks past six and a trump suit (or NT, no trumps). Count points: ace 4, king 3, queen 2, jack 1. About 12 is enough to open.',
      playing: `${FOLLOW} The declarer plays two hands: their own and their partner’s, the dummy, which is laid face up.`,
    },
    scoring: 'Your score on the board is compared with each other table’s and turned into IMPs: a small gain is 1 or 2, a game missed is about 10.',
  },
  fiveHundred: {
    aim: 'tricks',
    goal: 'You and North are partners. The highest bidder names trump and must take the tricks they bid, out of ten.',
    at: {
      auction: 'A bid is a number of tricks, six or more, and a trump suit. Bid when you hold five or more of a suit with high cards. A pass is final.',
      trumpSelection: 'You won the bid: you take the three kitty cards, then throw three away. Keep your trumps and aces.',
      playing: `${FOLLOW} The joker is the highest trump, then the jack of trumps, then the other jack of the same colour.`,
    },
    scoring: 'Make the bid and score its value; miss and lose it. The other side scores 10 a trick. First to 500.',
  },
  pitch: {
    aim: 'tricks',
    goal: 'You and North are partners. Four points are played for each hand: High, Low, Jack and Game.',
    at: {
      auction: 'Bid how many of the four points your side will win, or pass. The winner’s first card sets trump, so bid on a suit with an ace or king and some company.',
      playing: 'If you can follow suit you must follow or play a trump. Aces, kings and above all tens add up to the Game point.',
    },
    scoring: 'High: dealt the top trump. Low: took the lowest trump. Jack: took the jack of trumps. Game: most card points. Miss your bid and you lose it.',
  },
  bidWhist: {
    aim: 'tricks',
    goal: 'You and North are partners. The highest bidder chooses trump and must take six tricks plus the number bid.',
    at: {
      auction: 'A bid is a number, 3 to 7, and a way: uptown (high cards win), downtown (low cards win) or no trump. Bid on a long suit with its top cards.',
      trumpSelection: 'You won the bid: name the trump suit, take the six kitty cards, and throw six away. Keep trumps and winners.',
      playing: `${FOLLOW} The two jokers are the highest trumps.`,
    },
    scoring: 'Make the bid and score every trick past six. Miss and lose the bid. First side to 7.',
  },
  underTheRose: {
    aim: 'exact',
    goal: 'Every hand is face up but for one card, and every bid is secret. Write down how many tricks you will take, then take exactly that many.',
    at: {
      passing: 'Choose the card the others will not see. Hide a winner and your hand looks weaker than it is; hide a small card and it looks just as it is.',
      bidding: 'You can nearly see who beats what, so count the tricks you can really win. Only you know your face-down card: the others must guess your number without it.',
      playing: `${FOLLOW} Every card you play hints at your number. When you are about to lead, you may call another player\u2019s bid: right and they pay you, wrong and you pay them.`,
    },
    scoring: '10 and a point a trick for taking exactly your bid, nothing for a miss. A call moves its stake between the caller and the player called.',
  },
  mutedHorn: {
    aim: 'tricks',
    goal: 'Everyone at the table is on the same side. The lot sets orders, and the table clears it only if every order is met.',
    at: {
      briefing: 'Take the order your hand can carry: a letter is delivered when its owner wins the trick it falls in.',
      playing: `${FOLLOW} A Horn beats any suit card, and a higher Horn beats a lower one.`,
    },
    scoring: 'The lot is cleared when every order is met, and lost the moment one fails.',
  },
  pinochle: {
    aim: 'tricks',
    goal: 'You and North are partners. Points come twice: from the combinations you show (meld) and from aces, tens and kings taken in tricks.',
    at: {
      auction: 'A bid promises that many points for your side from meld and tricks together. The winner names trump. Pass unless you hold a long suit and some meld.',
      trumpSelection: 'You won the bid: name your longest, strongest suit as trump.',
      passing: 'The bidder and partner swap four cards. Send trumps and aces to the bidder; the bidder sends back what it does not need.',
      playing: 'Follow suit and beat the best card so far if you can. If you have none of the suit, you must trump. The ten ranks just below the ace.',
    },
    scoring: 'Meld, plus 10 for each ace, ten and king taken and 10 for the last trick. The bidding side must reach its bid or lose it.',
  },
  rook: {
    aim: 'tricks',
    goal: 'You and North are partners. Only some cards count: each 5 is worth 5, each 10 and 14 is worth 10, and the Rook 20. There are 120 points in a hand.',
    at: {
      auction: 'A bid promises that many of the 120 points for your side. The winner takes the five cards of the nest and names trump, which is worth a good deal: an ordinary hand can bid 75 or 80. Bid higher with the Rook or a long colour headed by its 14.',
      trumpSelection: 'You won the bid. Lay five cards away, then name trump. Keep your long colour and your 14s. Loose 5s and 10s are safe in the nest if you win the last trick, which takes it.',
      playing: 'Follow the colour led if you can. The Rook is the highest trump and may be played to any trick. Put counters on tricks your partner is winning.',
    },
    scoring: 'Each side counts its 5s, 10s, 14s and the Rook; the last trick takes the nest. The bidding side must reach its bid or lose it. First side to 300.',
  },
  skat: {
    aim: 'tricks',
    goal: 'One player takes on the other two. The bidding decides who: the winner picks a game and needs 61 of the 120 points in the cards.',
    at: {
      auction: 'A bid is a number: the least your game will be worth. The line under the buttons says what each game is worth on your cards. Bid only as high as a game you would be glad to play.',
      trumpSelection: 'You won the bidding. Pick up the two skat cards, lay away two, then name your game: your longest suit as trumps, Grand with jacks and aces, Null if your cards are all low.',
      playing: 'The four jacks are the highest trumps, and the ten ranks just under the ace. Aces and tens are the points: win them, and give the other side nothing.',
    },
    scoring: 'The declarer scores the game’s value for 61 points or more, and loses twice the value otherwise. The defenders score nothing.',
  },
};
