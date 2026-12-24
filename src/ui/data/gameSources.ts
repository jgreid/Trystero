// Where each game comes from and which rulebook our table follows: the
// "History and sources" section of the Rules tab. One entry per game id:
// a short history, the standard game our default is measured against, the
// places our table still differs from it (kept honest: an entry leaves this
// list when the default changes or the rule becomes an option), the popular
// variants worth knowing, and the sources a player can read further.
//
// Every URL here was opened or returned by a search on 2026-12-07; the rule
// claims are from the page cited first for that game unless a line says
// otherwise. Loaded lazily with the Rules tab (its own chunk), never on the
// first-paint path.

import type { GameId } from '../../games/index.js';

export interface GameSource {
  readonly title: string;
  readonly url: string;
  /** What the reader will find there. */
  readonly note: string;
}

export interface GameSourcesEntry {
  /** Two or three sentences: where and when the game comes from. */
  readonly history: string;
  /** The standard game our default is measured against, in a sentence. */
  readonly standard: string;
  /** Where our table differs from that standard today. Empty when it does not. */
  readonly differences: readonly string[];
  /** Popular variants a table might know the game by. */
  readonly variants: readonly string[];
  readonly sources: readonly GameSource[];
}

const PAGAT = 'John McLeod’s pagat.com, the standard online reference for card game rules';

const BRIDGE_SOURCES: readonly GameSource[] = [
  {
    title: 'Contract Bridge (pagat.com)',
    url: 'https://www.pagat.com/auctionwhist/bridge.html',
    note: 'The rules, with rubber, Chicago and duplicate scoring side by side.',
  },
  {
    title: 'Laws of Duplicate Bridge (Wikipedia)',
    url: 'https://en.wikipedia.org/wiki/Laws_of_Duplicate_Bridge',
    note: 'The World Bridge Federation’s laws, 2017 edition, and where to read them.',
  },
  {
    title: 'Bridge scoring (Wikipedia)',
    url: 'https://en.wikipedia.org/wiki/Bridge_scoring',
    note: 'Every bonus and penalty, and the IMP table.',
  },
  {
    title: 'History of contract bridge (Wikipedia)',
    url: 'https://en.wikipedia.org/wiki/History_of_contract_bridge',
    note: 'From Biritch and Bridge-Whist through Auction Bridge to Contract.',
  },
  {
    title: 'Rubber bridge (Wikipedia)',
    url: 'https://en.wikipedia.org/wiki/Rubber_bridge',
    note: 'The kitchen-table form: games, rubbers and scoring below the line.',
  },
];

export const GAME_SOURCES: Readonly<Record<GameId, GameSourcesEntry>> = {
  whist: {
    history:
      'Classic Whist grew out of the older English game Ruff and Honours and was the serious card game of the 18th and 19th centuries; Edmond Hoyle’s 1742 treatise on it made his name a byword for rules. Bridge displaced it in the 20th century, though it is still played in Britain at whist drives.',
    standard:
      'Four players in two fixed partnerships, thirteen cards each, the dealer’s last card turned for trump. The side with more tricks scores one point for each trick over six; game is 5 points in Britain (often best of three, a rubber) and 7 in America.',
    differences: [
      'Honours are not scored, and a match is a single game rather than a rubber of three.',
      'Game is 7, the American custom; pick 5 for the English game.',
    ],
    variants: [
      'Honours: 4 points for holding all four top trumps, 2 for three (many modern players leave them out, and so does this table).',
      'Long Whist, played to 10.',
      'A fixed rotation of trump suits instead of a turned card, usual at whist drives.',
    ],
    sources: [
      { title: 'Whist (pagat.com)', url: 'https://www.pagat.com/whist/whist.html', note: `The rules as played today. ${PAGAT}.` },
      { title: 'Whist (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Whist', note: 'History, and the family of games that came from it.' },
      { title: 'Edmond Hoyle (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Edmond_Hoyle', note: 'The man behind “according to Hoyle”.' },
      { title: 'The Whist group (pagat.com)', url: 'https://www.pagat.com/whist/', note: 'Whist’s relatives: Solo, Bid, Knockout, German and more.' },
    ],
  },

  cutthroatWhist: {
    history:
      'Whist without partners is how the game is often first taught, and how this table played Whist until it moved to the classic partnership game. “Cutthroat” is the usual card-table word for every player for themselves.',
    standard: 'There is no outside standard: it is classic Whist with the partnerships and the book of six taken away, every trick a point.',
    differences: [],
    variants: ['Classic Whist, with partners (its own game here).', 'German Whist, the two-player game.'],
    sources: [
      { title: 'Whist (pagat.com)', url: 'https://www.pagat.com/whist/whist.html', note: 'The classic game this is cut down from.' },
      { title: 'The Whist group (pagat.com)', url: 'https://www.pagat.com/whist/', note: 'Whist’s relatives, with and without partners.' },
    ],
  },

  hearts: {
    history:
      'Hearts appeared at the end of the 19th century as one of a family of games where the aim is to avoid winning certain cards. The queen of spades and the passing of cards were later American additions; the version on most computers since the 1990s fixed the form most people now know.',
    standard:
      'Thirteen cards each; pass three left, right, across, then hold; the 2♣ leads; hearts cannot be led until one has been discarded; each heart is 1 and the Q♠ 13; the game ends when someone reaches 100 and the lowest score wins. A player who takes all 26 chooses: 26 off their own score, or 26 on everyone else’s.',
    differences: [
      'No points on the first trick. Pagat lists this as a variant; it is the rule most computer versions play, and ours.',
      'The shooter’s choice is made for you: 26 goes on the other three unless that would end the match with you behind, when it comes off your own score. That is the only time taking it off is the better play.',
    ],
    variants: [
      'Omnibus Hearts: the J♦ is worth minus 10 to whoever takes it. Offered here under Settings, Game.',
      'Shooting the sun: taking all thirteen tricks, often scored as 52.',
      'The Q♠ breaks hearts.',
      'Black Maria, the British three-player form, and Spot Hearts, where hearts score their pips.',
    ],
    sources: [
      { title: 'Hearts (pagat.com)', url: 'https://www.pagat.com/reverse/hearts.html', note: `The standard American rules and their variants. ${PAGAT}.` },
      { title: 'Hearts variations (pagat.com)', url: 'https://www.pagat.com/invented/hearts_vars.html', note: 'Readers’ variants, for a table that wants something new.' },
      { title: 'Hearts (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Hearts_(card_game)', note: 'History, from Reversis to the computer age.' },
    ],
  },

  spades: {
    history:
      'Spades was invented in the United States in the 1930s and stayed an American game until online card rooms carried it round the world in the mid-1990s. Online play also settled what had been a tangle of local rules into something close to a standard.',
    standard:
      'Partners, thirteen cards each, spades always trump. One round of bids, summed per side; 10 points a trick bid if made, minus that if not; overtricks are bags, and every ten bags cost 100. Nil is worth 100 either way, blind nil 200. First side to 500.',
    differences: [],
    variants: [
      'Blind nil: a nil bid before looking at your cards, worth 200 either way, for a side at least 100 behind, with two cards swapped between the partners. Some tables allow it; offered here under Settings, Game. (Here the two partners choose their cards at the same time; at a table the bidder passes first.)',
      'Jokers and the “big” 2s as extra trumps.',
      'Partners agreeing one bid between them, with a minimum of four.',
      'Boston: a bonus for taking all thirteen tricks.',
      'Games to 300 or 1000, and different bag penalties.',
    ],
    sources: [
      { title: 'Spades (pagat.com)', url: 'https://www.pagat.com/auctionwhist/spades.html', note: `The standardised online rules, then the regional ones. ${PAGAT}.` },
      { title: 'Spades (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Spades_(card_game)', note: 'History and a long catalogue of house rules.' },
    ],
  },

  euchre: {
    history:
      'Euchre probably descends from Jucker, a game of Alsace, and reached the United States in the early 19th century. It was the country’s most popular card game for decades, and the joker was added to the pack in the 1850s for it. It is still the game of the American Midwest, Ontario, and parts of Britain and Australia.',
    standard:
      'Partners, 24 cards, five each, a card turned up. Order it up or pass; then name another suit or pass; if all pass again the hand is thrown in. Makers score 1 for three or four tricks and 2 for all five; euchred, the defenders score 2. A maker may go alone, without their partner, and scores 4 for all five tricks. Game is 10.',
    differences: [
      'Stick the dealer: if everyone passes twice our dealer must name a suit. The textbook rule throws the hand in; stick the dealer is the most popular variant.',
    ],
    variants: [
      'Dealer’s partner must go alone to order up (Canada, England, Australia). Ours offers a milder cousin as an option: the dealer’s partner cannot order up at all.',
      'A joker as the top trump (the “Benny”), usual in Britain.',
      'Defending alone against a lone maker: 4 points for a euchre.',
      'Buck Euchre and Bid Euchre, for players without partners or with an auction.',
    ],
    sources: [
      { title: 'Euchre (pagat.com)', url: 'https://www.pagat.com/euchre/euchre.html', note: `The rules country by country. ${PAGAT}.` },
      { title: 'Euchre (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Euchre', note: 'History, terms and regional play.' },
    ],
  },

  ohHell: {
    history:
      'Oh Hell first appeared in London and New York in the 1930s and spread widely. Its name was thought improper, so the books call it Oh Pshaw, Blackout, Blob, Up and Down the River, Contract Whist and a dozen other things.',
    standard:
      'A series of hands of changing size: for four players ten cards each, down one a hand to a single card, then back up to ten. A card is turned for trump. Everyone bids in turn; the dealer, last, may not make the bids add up to the number of tricks (the hook). The most widespread scoring is 1 point a trick plus 10 for making your bid exactly; highest total after the last hand wins.',
    differences: [],
    variants: [
      'Shorter series: seven cards down to one and back, or ten down to one only (both are match lengths here).',
      'Seven cards every hand (an option in Settings).',
      'Starting at one card and going up.',
      'No hook, or everyone bidding at once with fingers.',
      'No trump on the hands that deal out the whole pack.',
      'Losing points for a miss: 10 for every trick over or under.',
    ],
    sources: [
      { title: 'Oh Hell! (pagat.com)', url: 'https://www.pagat.com/exact/ohhell.html', note: `The rules, eleven scoring systems and the variants. ${PAGAT}.` },
      { title: 'Oh hell (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Oh_hell', note: 'History and names.' },
      { title: 'Oh Pshaw (Bicycle)', url: 'https://bicyclecards.com/how-to-play/oh-pshaw/', note: 'The United States Playing Card Company’s rules.' },
    ],
  },

  romanianWhist: {
    history:
      'In Romania this is simply Whist, the country’s everyday card game, played at home, on trains and in organised competitions; abroad it is called Romanian Whist to tell it from the English game. It belongs to the Oh Hell family of exact-bidding games. Andrei Georgescu and Dudu Danet’s book of rules and strategy (2000) is the reference Romanian clubs use.',
    standard:
      'Three to six players, eight cards of the pack per player (32 cards for four). Hands grow from one card to eight and shrink back to one, with the one-card and eight-card hands each dealt once per player: 24 hands for four. A card is turned for trump; eight-card hands have none. The dealer bids last and may not make the bids add up. A player who cannot follow suit must trump. An exact bid scores 5 plus the bid; a miss loses 1 a trick over or under.',
    differences: [],
    variants: [
      'Eights first: the eight-card hands at the start and end, the one-card hands in the middle (an option in Settings).',
      'A short game with one hand of each size (a match length here).',
      'Every size dealt once per player (1, 1, 1, 1, 2, 2, 2, 2 and so on), the competition series.',
      'Streak bonuses: 10 points for five exact bids in a row, or 30 for ten, and penalties for runs of misses.',
      'One-card hands played blind, or with the card held to the forehead so that you see every card but your own.',
      'Triangular scoring, where bigger bids and bigger misses count for more.',
    ],
    sources: [
      { title: 'Romanian Whist (pagat.com)', url: 'https://www.pagat.com/exact/romwhist.html', note: `The rules, the dealing series and the scoring variants. ${PAGAT}.` },
      { title: 'Romanian whist (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Romanian_whist', note: 'Overview, streak bonuses and tie-breaks.' },
    ],
  },

  contractWhist: {
    history:
      'Contract Whist, also called Nomination Whist, is the name Oh Hell goes by in Britain, where it has been a family and pub game since the 1930s. It has nothing to do with Contract Bridge beyond the idea of naming your tricks in advance. Played by the book it is Oh Hell’s seven-card series; what sets many British tables apart are rotating trumps and exact-only scoring, both options here.',
    standard:
      'As Peter Arnold’s Chambers Card Games gives it: thirteen hands, seven cards each down to one and back up to seven. A card is turned for trump. Everyone bids in turn; the dealer, last, may not make the bids add up to the number of tricks. 1 point a trick plus 10 for making your bid exactly; highest total after the last hand wins.',
    differences: [],
    variants: [
      'Trumps in rotation: hearts, clubs, diamonds, spades, with no card turned (an option in Settings).',
      'Only exact bids score: 10 plus the bid, nothing for a miss (an option in Settings). This is the scoring of Blackout and Blob.',
      'The first half only: seven cards down to one (a match length here).',
      'A no-trump hand added to the rotation.',
      'No restriction on the dealer’s bid.',
    ],
    sources: [
      { title: 'Oh hell (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Oh_hell', note: 'The British game after Arnold’s Chambers Card Games (2011), with the rotating-trump variation.' },
      { title: 'Oh Hell! (pagat.com)', url: 'https://www.pagat.com/exact/ohhell.html', note: `The family of games, British names and scoring systems. ${PAGAT}.` },
    ],
  },

  wizard: {
    history:
      'Ken Fisher of Ontario designed Wizard in 1984 as Oh Hell with eight extra cards, and it was first printed in 1986. U.S. Games Systems has published it since 1994; the German edition from Amigo (1996) made it a staple there.',
    standard:
      'A 60-card pack: the usual 52, four Wizards and four Jesters. Round one deals one card each, round two two, until the pack runs out: fifteen rounds for four players. A card is turned for trump; a Jester means no trump, a Wizard lets the dealer choose, and the last round has none. Bid exactly: 20 plus 10 a trick if right, minus 10 for each trick out if wrong. Highest total wins.',
    differences: ['The names: “Wizard” is the publisher’s trademark, so the game is Maxwell’s Demon here and its Wizards are Demons, after the sorting demon of The Crying of Lot 49.'],
    variants: [
      'The dealer may not make the bids add up to the tricks (the hook, borrowed from Oh Hell; used in tournament play).',
      'Hidden bids, revealed together.',
      'A short game of every other round, and seven cards every hand (a match length and an option here).',
      'Wizard Camelot and the Amigo editions, with extra special cards.',
    ],
    sources: [
      { title: 'Wizard (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Wizard_(card_game)', note: 'History, the published rules and the editions.' },
      { title: 'Wizard FAQ (U.S. Games Systems)', url: 'https://www.usgamesinc.com/Wizard-FAQ.html', note: 'The publisher’s rulings on the questions that come up.' },
      { title: 'Oh Hell! (pagat.com)', url: 'https://www.pagat.com/exact/ohhell.html', note: 'The game Wizard was built on.' },
    ],
  },

  knockoutWhist: {
    history:
      'Knockout Whist is a British game, often the first trick-taking game a child learns there, and sometimes just called Trumps. In North America it goes by Scrounge or Rat.',
    standard:
      'Two to seven players. Seven cards each, then six, down to one. The first trump is turned; after that whoever took most tricks chooses it, and tied players cut for the right. Take no tricks and you are out, except that the first player this happens to gets a dog’s life: one card next hand, played to any trick they like. The winner takes the last trick, or is the last one left.',
    differences: [
      'A tie for most tricks: the standard is a cut of the cards for the right to name trump. Ours turns a card for trump and gives the lead to the tied player who won a trick last (a cut handed one seat the final hand too often).',
    ],
    variants: [
      'A dog’s life for every player, the first time each takes no tricks. Offered here under Settings, Game.',
      'No dog’s life at all.',
      'The winner of a hand deals and leads the next.',
      'Exchanging cards with the stock after trump is named.',
    ],
    sources: [
      { title: 'Knock-Out Whist (pagat.com)', url: 'https://www.pagat.com/whist/kowhist.html', note: `The rules and variants. ${PAGAT}.` },
      { title: 'The Whist group (pagat.com)', url: 'https://www.pagat.com/whist/', note: 'Where it sits among Whist’s relatives.' },
    ],
  },

  diminishingWhist: {
    history:
      'A house game of this table: Knockout Whist’s shrinking deal with nobody knocked out, scored as plain Whist. It has no rulebook of its own; it was built to try hands that change size.',
    standard: 'There is no outside standard. Its nearest relative with published rules is Knockout Whist.',
    differences: [],
    variants: ['Dealer keeps the trump card, as in Whist (an option in Settings; it favours the dealer heavily in short hands).'],
    sources: [
      { title: 'Knock-Out Whist (pagat.com)', url: 'https://www.pagat.com/whist/kowhist.html', note: 'The game this one borrows its deal from.' },
      { title: 'Whist (pagat.com)', url: 'https://www.pagat.com/whist/whist.html', note: 'The game it borrows its scoring from.' },
    ],
  },

  ninetyNine: {
    history:
      'David Parlett, the English games inventor and historian, devised Ninety-Nine in 1968 to be a good trick-taking game for exactly three players. It was first published in 1975 and he revised the rules in 1990. He has said he wishes he had called it Sphinx.',
    standard:
      'Three players, 36 cards, twelve each. Three cards laid aside are your bid: ♣ 3, ♥ 2, ♠ 1, ♦ 0. A point a trick; 10, 20 or 30 for making your bid, more the fewer who make it. Declaring is worth 30, revealing 60. The first deal has no trump; after that the number of players who made their bid last time sets it. Game is 100.',
    differences: [
      'Premiums are chosen with the discard, all at once, rather than offered in turn after the bids are laid aside.',
      'A match is one game to 100. The standard adds 100 for each player who reaches it, and plays a rubber of three games.',
    ],
    variants: [
      'The 1975 original: a joker added, and the last card turned for trump.',
      'The declarer chooses trump.',
      'Versions for two, four and five players.',
    ],
    sources: [
      { title: 'Ninety-Nine (David Parlett)', url: 'https://parlettgames.uk/oricards/ninety9.html', note: 'The inventor’s own page: rules, strategy and how the game came about.' },
      { title: 'Ninety-Nine (pagat.com)', url: 'https://www.pagat.com/exact/99.html', note: `The revised rules and the variants. ${PAGAT}.` },
      { title: 'Ninety-nine (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Ninety-nine_(trick-taking_card_game)', note: 'History and editions.' },
    ],
  },

  fiveHundred: {
    history:
      'Five Hundred was devised in the United States as Euchre with an auction, and the United States Playing Card Company copyrighted its rules in 1904. America moved on to Bridge; Australia adopted Five Hundred as its national card game, and packs with the extra cards for six players are still sold there.',
    standard:
      'Partners, 43 cards (the joker, and no 2s, 3s or black 4s), ten each and three in the kitty. Bid tricks and a suit, from 6♠ to 10 no-trumps; the winner takes the kitty. Joker, right bower, left bower are the top trumps. Bids score by the Avondale table; the defenders get 10 a trick; game is 500, reached by making a bid. There is no single official rulebook: tables differ on the joker, the auction and misère.',
    differences: [
      'A contractor holding the joker cannot name its suit before the first lead; here the joker belongs to no suit unless it is led. In a misère that makes it a card to throw into the kitty.',
      'A misère that has already been beaten is still played out to the last trick.',
      'If everyone passes the hand is thrown in and the deal moves on; many tables play it at no-trumps for 10 a trick instead.',
    ],
    variants: [
      'The American auction, one bid each, against the Australian, where you may keep bidding until you pass.',
      'The declarer’s partner sitting out certain contracts.',
      'Three-, five- and six-player games with a smaller or larger pack.',
    ],
    sources: [
      { title: 'Five Hundred (pagat.com)', url: 'https://www.pagat.com/euchre/500.html', note: `The Australian and American rules and the points tables disagree on. ${PAGAT}.` },
      { title: '500 (Wikipedia)', url: 'https://en.wikipedia.org/wiki/500_(card_game)', note: 'History, and the game’s place in Australia.' },
    ],
  },

  pitch: {
    history:
      'Pitch is the American descendant of the old English game All Fours, known in America as Seven Up or Old Sledge. It began as Blind All Fours, in which the first card led, the pitch, names trump instead of a turned-up card. The version with bidding played here came up in the middle of the nineteenth century and is properly Auction Pitch or Setback; High-Low-Jack is another name for it.',
    standard:
      'There is no governing body, so the partnership game set out on pagat.com is the reference: four players, six cards each, one round of bidding from 2 to 4 with Smudge above it, the dealer able to steal the bid and forced to bid when all pass. Follow suit or trump. The points are High, Low (to whoever wins it), Jack and Game; a failed bid is set back; game is 21, and you can only go out on a hand where you made your bid.',
    differences: [],
    variants: [
      'Low going to the player who was dealt it, as in the old game, instead of whoever wins it. Offered here as an option.',
      'The dealer having to outbid rather than match. Offered here as an option.',
      'Game at 7 or 11 instead of 21. The match length can be set here.',
      'Extra points: the off-jack (the other jack of trump’s colour), jokers and the five of trumps, which make ten-point Pitch and its relatives.',
      'Cutthroat for three or more, every player for themselves; and a draw or widow to refill hands after the bid.',
    ],
    sources: [
      { title: 'Pitch (pagat.com)', url: 'https://pagat.com/allfours/pitch.html', note: `The partnership game followed here, and the many regional versions. ${PAGAT}.` },
      { title: 'Pitch (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Pitch_(card_game)', note: 'The game’s names, history and scoring variants.' },
      { title: 'All Fours (Wikipedia)', url: 'https://en.wikipedia.org/wiki/All_Fours', note: 'The parent game and its long history.' },
    ],
  },
  bidWhist: {
    history:
      'Bid Whist is an American descendant of Whist with an auction added. It is played above all in African American communities and in the US armed forces, and it has been passed on at the table rather than in rulebooks, which is why houses differ on the jokers, the kitty and the lowest bid. The 54-card game with two jokers and a six-card kitty is the one most widely described.',
    standard:
      'Partners, 54 cards with a big and a little joker, twelve each and a kitty of six. One round of bidding: 3 to 7 books over six, uptown, downtown or no trump, with no trump beating a trump bid of the same number; the dealer must bid if the others pass. The bidder names trump (or the direction at no trump), takes the kitty, discards six as a first book, and leads. Jokers are the top trumps, and worthless at no trump. The bidders score their books over six or lose their bid, doubled at no trump; the other side scores nothing. Game is 7, and a side at −7 loses.',
    differences: [],
    variants: [
      'No bids of three: the lowest bid is four (a house rule here).',
      'Downtown outranking uptown at the same number (a house rule here).',
      'The defenders scoring their books over six (a house rule here).',
      'Sporting the kitty: the bidder turns the kitty face up for the table before taking it.',
      'One joker and a five-card kitty, or a 52-card game with no jokers, played to 21.',
      'A Boston, all thirteen books, counting four times over or as two games.',
    ],
    sources: [
      { title: 'Bid Whist (pagat.com)', url: 'https://www.pagat.com/auctionwhist/bidwhist.html', note: `The rules followed here, and the variations between houses. ${PAGAT}.` },
      { title: 'Bid whist (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Bid_whist', note: 'Scoring, the Boston, and the game’s other forms.' },
    ],
  },

  mutedHorn: {
    history:
      'Written for Trystero in 2026. Co-operative trick-taking, where the table wins or loses together against a set of tasks and may say very little, became a genre of its own in the late 2010s; this is an original game in that family, with its own pack, orders and lots. The name and the four Horns are the muted post horn, the mark of the secret mail.',
    standard:
      'No older game to measure against: the rules on this tab are the game.',
    differences: [],
    variants: [
      'An easier table: two postcards each (a house rule here).',
      'A harder table: two postcards for the whole table, and one letter more (a house rule here).',
    ],
    sources: [{ title: 'Trick-taking game (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Trick-taking_game', note: 'The family, including its co-operative branch.' }],
  },

  underTheRose: {
    history:
      'Written for Trystero in 2026. Exact-bid games (Oh Hell and its family) have you name your tricks aloud. Here nearly every card is shown and every bid is hidden, so the bid has to be read from the play. Dealing a few thousand hands settled two rules. A right call is paid by the player read, because when the bank paid nobody bid anything but the obvious number. And each player turns one card face down, because with every card shown a plain bid was caught two hands in three: a toll, not a guess. The player chooses the card, because a card hidden by the deal made the odd bid a losing one, and then there was no bluff left to catch. "Under the rose" (sub rosa) is the old phrase for what is said in confidence, and the title of a 1961 story by Thomas Pynchon.',
    standard:
      'No older game to measure against: the rules on this tab are the game.',
    differences: [],
    variants: [],
    sources: [
      { title: 'Oh Hell (pagat.com)', url: 'https://www.pagat.com/exact/ohhell.html', note: `The exact-bid family. ${PAGAT}.` },
    ],
  },

  pinochle: {
    history:
      'Pinochle descends from the French game Bezique by way of Binokel, played in Switzerland and southern Germany. German immigrants brought it to America in the last quarter of the nineteenth century, where the name was respelled as it sounded; the usual derivation is the French binocle, "two eyes". It was popular enough to be banned in Syracuse, New York, during the First World War for being German. The two-hand game is the oldest; the four-hand partnership game with an auction is the one most people now mean.',
    standard:
      'Partners, a 48-card pack (two each of A, 10, K, Q, J, 9), twelve cards each. Bidding in numbers from 250 in tens, a pass is final, and the dealer takes the bid at 250 if the others pass. The bidder names trumps, the partner passes four cards and the bidder four back, and everyone melds. Follow suit, head the trick, trump when void. Aces, tens and kings count 10 each and the last trick 10. The bidders score meld plus tricks if that reaches the bid and lose the bid if not; the others score theirs if they take a point. Game is 1500, and the bidding side wins if both get there together.',
    differences: [
      'A hand is thrown in only when the bid cannot be reached at all; the bidder cannot concede one that still could be made.',
      '"Pass with help", a pass that tells partner you have meld, is not offered.',
    ],
    variants: [
      'No passing between the bidder and partner, sometimes called cutthroat (a house rule here).',
      'Only a trump lead has to be beaten: no duty to head a side suit or to overtrump (a house rule here).',
      'The older count of ace 11, ten 10, king 4, queen 3, jack 2 (a house rule here).',
      'No extra score for a single spare king or queen beside a run, and all scores divided by ten.',
      'Double-deck Pinochle: 80 cards with no nines, twenty each, bidding from 500. The tournament game.',
      'Auction Pinochle for three, each for themselves, with a widow of three cards for the bidder.',
      'Two-hand Pinochle, drawing from a stock and melding after each trick won.',
    ],
    sources: [
      { title: 'Pinochle (pagat.com)', url: 'https://pagat.com/marriage/pinmain.html', note: `The rules followed here: the bidding, the pass, the meld table and the scoring. ${PAGAT}.` },
      { title: 'Double Deck Pinochle (pagat.com)', url: 'https://www.pagat.com/marriage/pindd.html', note: 'The 80-card game, for comparison.' },
      { title: 'Pinochle (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Pinochle', note: 'The game’s history, its name, and its two-, three- and four-hand forms.' },
    ],
  },

  rook: {
    history:
      'Parker Brothers brought Rook out in 1906. George S. Parker and his wife Grace made it for households that would not keep ordinary playing cards, which they tied to gambling and fortune-telling: the pack has no kings, queens or jacks, only the numbers 1 to 14 in four colours and the Rook Bird, 57 cards in all. Grace Parker named it. It has been played ever since, above all in Eastern Kentucky and in Mennonite communities in Ontario, Manitoba, Pennsylvania and Ohio. The pack carries many games; the partnership game with a nest, known as Kentucky Discard, is the one printed as the tournament rules.',
    standard:
      'Tournament Rook (Kentucky Discard). Partners, 41 cards (the 1s, 2s, 3s and 4s are left out), nine each and a nest of five. Bidding from the dealer’s left, 70 to 120 in fives, and a pass is final. The bidder takes the nest, lays any five cards away and names trumps. The player on the dealer’s left leads. Follow suit; the Rook Bird is the highest trump and may be played at any time. Fives count 5, tens and fourteens 10, the Rook 20. The winner of the last trick takes the nest. The bidders score their counters or lose their bid; the others always score theirs. Game is 300.',
    differences: [
      'A player dealt no counters cannot call for a new deal.',
      'When the first three players pass, the dealer takes the bid at 70. The printed rules do not say what happens.',
    ],
    variants: [
      'The Rook as the lowest trump instead of the highest (a house rule here).',
      'The Rook following suit like any other trump, with no right to be played at any time (a house rule here).',
      'Kentucky Rook with the 1s: 45 cards, the 1 the highest card of each colour and worth 15, 180 points a hand, bidding from 100, game 500, and no counters laid away in the nest.',
      'Call Partner: all 57 cards, each player for themselves. The bidder names a card, and whoever holds it is the partner for that hand.',
      'Rook with a standard pack: aces for the 1s, kings for the 14s, and a joker for the bird.',
    ],
    sources: [
      { title: 'Rook (pagat.com)', url: 'https://www.pagat.com/kt5/rook.html', note: `Kentucky Rook, Kentucky Discard and the other partnership games, with their variations. ${PAGAT}.` },
      { title: 'Rook (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Rook_(card_game)', note: 'The game’s history and the tournament rules followed here.' },
    ],
  },
  skat: {
    history:
      'Skat was put together between 1810 and 1817 by the members of a Tarock club in Altenburg, Thuringia, from the Wendish game Schafkopf (the jacks as permanent top trumps), with the two laid-away cards of Tarock and the bidding of l’Hombre; the name is the Italian scarto, the discard. Students carried it through the German universities, the first congress met in Altenburg in 1886, and the German Skat Association was founded there in 1899. Altenburg still makes the cards and seats the Skat Court that rules on disputes. German emigrants took the game to the American Midwest and Texas, where a simpler relative, Texas Skat, is still played. The German and international rules were unified as the International Skat Order on 1 January 1999.',
    standard:
      'The International Skat Order (Internationale Skatordnung), kept by the German Skat Association (DSkV) and the International Skat Players Association (ISPA). Three active players, 32 cards, ten each and two in the skat. Bidding by game value from 18; forehand may play at 18 if the others pass. The declarer takes the skat or plays Hand, and announces a suit game, Grand or Null; schneider, schwarz and ouvert may be announced only in Hand games (Null Ouvert also after the skat). 61 card points win. Game value is base times matadors plus the multipliers; Null is 23, 35, 46 or 59. A won game scores its value and a lost game, or an overbid one, costs twice its value.',
    differences: [
      'The declarer cannot claim or concede: a hand is played out, unless a trick has already lost it beyond recall (a Null that takes a trick, a game with every trick announced that loses one), when it stops there.',
      'A hand all three pass is thrown in and the deal moves on (Ramsch is a house rule here). The ISkO deals it again with the next dealer too.',
      'With four at a table the dealer sits out each hand; here the game is for exactly three.',
      'A match is a set number of deals at the plain game values; the league’s 50-point bonuses are a house rule.',
      'An overbid Null is scored as lost at its own value; the rules give no multiple to raise it to.',
    ],
    variants: [
      'Ramsch: a hand nobody bids on is played with no declarer, jacks as trumps, and the most card points loses (a house rule here).',
      'Tournament (Fabian-Seeger) scoring: 50 extra for each game won, 50 off for each lost, and 40 to each defender of a lost game (a house rule here).',
      'Kontra and Re: before the first card a defender may double the hand’s score and the declarer double it back (a house rule here). Not in the official rules; many tables allow Kontra until the defender’s first card, or bar it to a player who passed at 18.',
      'Bock rounds: a round of doubled scores after a special event, often played with compulsory Ramsch.',
      'Schieberamsch: in Ramsch each player in turn may take the skat and pass two cards on.',
      'Texas Skat and the older North American game, with tournee (turning a skat card for trumps) and guckser.',
    ],
    sources: [
      { title: 'Skat (pagat.com)', url: 'https://www.pagat.com/schafkopf/skat.html', note: `The rules followed here: the bidding, the game values, hand games and announcements, and the variations. ${PAGAT}.` },
      { title: 'Internationale Skatordnung (DSkV)', url: 'https://dskv.de/app/uploads/sites/18/2020/08/ISKO.pdf', note: 'The official rules, in German, from the German Skat Association.' },
      { title: 'The Skatordnung in English (weddslist.com)', url: 'https://weddslist.com/skat/ordnung/skatordnung0.html', note: 'An English translation of the official rules.' },
      { title: 'Skat (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Skat_(card_game)', note: 'The game’s history from Altenburg, the associations, and the scoring tables.' },
      { title: 'David Parlett: Skat', url: 'https://www.parlettgames.uk/skat/skatplay.html', note: 'An English introduction to play and to the variants, by a card-game historian.' },
    ],
  },

  bridge: {
    history:
      'Bridge descends from Whist by way of Biritch (rules printed in 1886), Bridge-Whist and Auction Bridge. Contract Bridge, where only the tricks you bid count toward game, dates from the 1920s and was made a craze in America by Ely Culbertson. Milton Work’s 4-3-2-1 point count comes from the same decade.',
    standard:
      'Partners; an auction of bids, doubles and redoubles sets the contract; the declarer plays their own hand and the dummy. Three ways to keep score are all standard: rubber bridge (games and rubbers, at home), Chicago (four deals), and duplicate (each board scored on its own, with vulnerability set by the board number).',
    differences: [
      'Every board is scored on its own, the duplicate way, and the match is a race to a points total. Rubber bridge’s games below the line, part scores carried forward and honours are not played.',
    ],
    variants: [
      'Rubber bridge and Chicago.',
      'Teams, scored in IMPs against other tables (our Duplicate Bridge).',
      'Pairs, scored in matchpoints.',
    ],
    sources: BRIDGE_SOURCES,
  },

  bridgeImps: {
    history:
      'Duplicate play, the same cards played at more than one table so the luck of the deal cancels, is older than Contract Bridge itself: it was used for Whist in the 19th century. International Match Points, which flatten big swings so one board cannot decide a match, are how teams matches have been scored since the mid-20th century.',
    standard:
      'A teams match: your side plays each board at one table while your teammates hold the other cards at a second table, and the difference between the two results converts to IMPs on the standard table. Cross-IMPs compare one result with every other table’s and average them.',
    differences: [
      'The other tables are played by bots rather than teammates, and there are nine of them, so a board’s result is an average in tenths of an IMP (cross-IMPs) rather than a whole number from one comparison.',
    ],
    variants: ['Victory points across several matches.', 'Board-a-match: each board simply won, lost or tied.'],
    sources: BRIDGE_SOURCES,
  },

  sloppySeconds: {
    history:
      'Sloppy Seconds is the game Trystero was first built to play. Its rules are published on pagat.com’s pages of invented games, credited to Peter Schell (page last updated 2002); it circulated as a free game in the late 1990s.',
    standard:
      'Three or four players, the whole pack dealt. No trump to begin with: the first suit thrown off on another suit’s lead can never be trump, the second becomes trump. Cards score their face value, jack 11, queen 12, king 13, ace 1. In each suit only the player with the second-most points scores them. Play to 300, or to 364, the points in the pack.',
    differences: [
      'Four players only; the published game also plays with three, the 2♣ removed.',
    ],
    variants: [
      'Play to 364 instead of 300 (a target you can pick here).',
      'A blank hand scores nothing, with only scores of 1 to 4 raised to 5: how Trystero played it before. Offered under Settings, Game.',
    ],
    sources: [
      { title: 'Sloppy Seconds (pagat.com, invented games)', url: 'https://pagat.com/invented/sloppy_seconds.html', note: 'The published rules, by Peter Schell.' },
      { title: 'Trick-taking games (pagat.com)', url: 'https://www.pagat.com/class/trick.html', note: 'The family it belongs to, for a sense of what is unusual about it.' },
    ],
  },

  blackMaria: {
    history:
      'Black Maria is the British member of the Hearts family, named for the queen of spades. Hubert Phillips, the puzzle-setter and bridge writer, said he invented it during the First World War; its rules were first printed in his and B. C. Westall’s Complete Book of Card Games (1939), which called it the best of all games for three. It also goes by Dirty Lady and Slippery Anne.',
    standard:
      'Three players, 51 cards (the 2♣ removed), seventeen each. Everyone passes three cards to the right; the player on the dealer’s left leads, and hearts may be led at any time. Each heart costs 1, the A♠ 7, the K♠ 10 and the Q♠ 13, which is 43 a deal. The lowest score after an agreed number of deals wins.',
    differences: [
      'A match ends when someone reaches 100 (or the target you choose). The books play an agreed number of deals, usually a multiple of three so that everyone deals equally often.',
    ],
    variants: [
      'Only the queen counts: Q♠ 13 and a point a heart, as in American Hearts. Offered here as a house rule.',
      'Passing to the left: “the books say right, but some players pass left” (pagat). Offered here as a house rule.',
      'Shooting the moon: take every penalty card and 43 comes off your score (Arnold, 1995). Most rulebooks leave it out; offered here as a house rule.',
      'Four or more players, with the whole pack dealt out or a few low cards removed to make the deal even.',
      'Spot Hearts scoring: hearts cost their pips, the Q♠ 25, played to 500.',
    ],
    sources: [
      { title: 'Black Maria (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Black_Maria_(card_game)', note: 'The rules as Phillips gave them, the history and the variants.' },
      { title: 'Hearts (pagat.com)', url: 'https://www.pagat.com/reverse/hearts.html', note: `Black Maria among the Hearts variations, with three ways to score it. ${PAGAT}.` },
      { title: 'Hearts (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Hearts_(card_game)', note: 'The family the game belongs to.' },
    ],
  },
};
