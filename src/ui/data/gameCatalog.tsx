// UI-side catalog of the games: tagline, era, intro paragraph fragments,
// and numbered concept cards for the welcome modal. Ported from
// the Stage 1 artifact; Diminishing Whist added as a 6th option
// validating the variable-hand-size dimension (G-1 in PROJECT.md §10.3).
//
// The engine's GameDef carries the rulesText (long-form, for the Settings
// rules tab); this file carries the *welcome* copy: short, evocative,
// onboarding-flavored.

import type { ReactNode } from 'react';
import {
  bridge,
  bridgeImps,
  cutthroatWhist,
  diminishingWhist,
  euchre,
  hearts,
  knockoutWhist,
  ninetyNine,
  fiveHundred,
  blackMaria,
  pitch,
  bidWhist,
  pinochle,
  rook,
  skat,
  mutedHorn,
  ohHell,
  romanianWhist,
  contractWhist,
  sloppySeconds,
  spades,
  whist,
  wizard,
  type GameId,
} from '../../games/index.js';
import type { GameDef } from '../../core/types.js';

/** The registry's own key type (`keyof typeof GAMES`), re-exported for the UI. */
export type { GameId };

export interface GameCatalogEntry {
  readonly id: GameId;
  readonly def: GameDef;
  readonly era: string;
  readonly tagline: string;
  /** Numbered concept cards on the intro page. */
  readonly concepts: readonly { readonly num: string; readonly text: string }[];
  /** Render the intro paragraph. Takes a render callback to keep this file JSX-free. */
  readonly renderIntro: (h: IntroHelpers) => ReactNode;
}

/**
 * Helpers passed to renderIntro so the catalog stays free of inline styles
 * and JSX. The welcome modal supplies these with the right typography.
 */
export interface IntroHelpers {
  readonly name: (text: string) => ReactNode;
  readonly emphasis: (text: string, color?: string) => ReactNode;
  readonly italic: (text: string) => ReactNode;
}

export const GAME_CATALOG: Readonly<Record<GameId, GameCatalogEntry>> = {
  sloppySeconds: {
    id: 'sloppySeconds',
    def: sloppySeconds,
    era: 'c. 1998',
    tagline: 'Score second.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Sloppy Seconds')} is a trick-taking game with one twist: you score
        the {emphasis('second-most')} points in each suit. Not the most. Not the
        least. {italic('Second.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Win some tricks. Never the most.' },
      { num: '02', text: 'Trump emerges mid-hand from the second suit broken.' },
      { num: '03', text: 'First to 300 wins. Every hand scores at least 5.' },
    ],
  },
  whist: {
    id: 'whist',
    def: whist,
    era: '1742',
    tagline: 'Partners. Trump. Odd tricks.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Whist')} is the classic partnership trick-taker, the game Bridge
        grew from. You and the player opposite score only the tricks you take{' '}
        {emphasis('beyond six')}.
      </>
    ),
    concepts: [
      { num: '01', text: '13 cards each. The dealer’s last card is turned up: its suit is trump.' },
      {
        num: '02',
        text: 'You and the player opposite are partners. Follow suit if you can; the highest trump, or the highest card of the suit led, wins.',
      },
      { num: '03', text: 'Your side scores 1 for each trick over six. First side to 7 wins.' },
    ],
  },
  cutthroatWhist: {
    id: 'cutthroatWhist',
    def: cutthroatWhist,
    era: '—',
    tagline: 'Whist, every player for themselves.',
    renderIntro: ({ name }) => (
      <>
        {name('Cutthroat Whist')} is the plainest trick-taker there is: no
        partners, no bidding. Win as many tricks as you can; every trick is a
        point.
      </>
    ),
    concepts: [
      { num: '01', text: '13 cards each. The dealer’s last card is turned up: its suit is trump.' },
      {
        num: '02',
        text: 'Follow suit if you can. Highest of led suit takes the trick — unless trumped.',
      },
      { num: '03', text: 'First to 30 tricks wins.' },
    ],
  },
  ohHell: {
    id: 'ohHell',
    def: ohHell,
    era: '1930s',
    tagline: 'Bid exactly. Someone must miss.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Oh Hell')} rewards bidding the {emphasis('exact')} number of
        tricks you'll take, over hands that shrink to a single card and
        grow back. Hit your bid for the bonus; the dealer's bid makes sure
        someone can't.
      </>
    ),
    concepts: [
      { num: '01', text: 'Hands shrink a card at a time to 1, then grow back (four players start at 10 cards each). The next card of the deck is turned up: its suit is trump.' },
      {
        num: '02',
        text: "Each player bids their exact tricks before play. Dealer bids last and can't make the bids total to hand size (the hook).",
      },
      { num: '03', text: '1 point a trick, plus 10 for taking exactly your bid. Highest total after the last hand wins.' },
    ],
  },
  hearts: {
    id: 'hearts',
    def: hearts,
    era: '1880s',
    tagline: 'Avoid the queen. Or take her all.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Hearts')} is the inverse trick-taker: you want to {emphasis('avoid')}
        {' '}points, not collect them. Each heart costs 1, the queen of spades costs
        13. Lowest score wins.
      </>
    ),
    concepts: [
      { num: '01', text: 'The pack dealt out: 13 cards each for four players. No trump. The lowest club dealt (the 2♣ for four) leads the first trick.' },
      {
        num: '02',
        text: 'Hearts can’t be led until "broken" — once any heart has been played — unless hearts is all you hold. No point cards on the first trick.',
      },
      {
        num: '03',
        text: 'Before each hand (except every 4th), pass 3 cards: hand 1 left, 2 right, 3 across, 4 hold (three or five players: left, right, hold).',
      },
      {
        num: '04',
        text: 'Shoot the moon: take ALL 26 points and your opponents each get 26. If that would end the match with you behind, 26 comes off your own score instead. First to 100 LOSES; lowest wins.',
      },
    ],
  },
  wizard: {
    id: 'wizard',
    def: wizard,
    era: '1984',
    tagline: 'Demons win. Jesters lose.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Maxwell’s Demon')} is Oh Hell with two new cards: four{' '}
        {emphasis('Demons', '#c9b67e')} that sort any trick they're played
        in their holder's way, and four {emphasis('Jesters', 'var(--t-text-muted)')} that
        always lose.
      </>
    ),
    concepts: [
      {
        num: '01',
        text: '60-card deck (52 + 4 Demons + 4 Jesters). Round one deals 1 card each, round two 2, until the pack runs out (fifteen rounds for four players). The next card turned sets trump: a Jester means none, a Demon lets the dealer choose.',
      },
      {
        num: '02',
        text: 'Bid exact tricks. No hook rule. Demons/Jesters always legal to play.',
      },
      {
        num: '03',
        text: 'First Demon played wins the trick; a led Demon frees everyone from following suit. Jester led? The next real card (not a Demon or Jester) sets the suit to follow — and a trick of all Jesters goes to the leader.',
      },
      { num: '04', text: 'Hit bid: 20 + 10 × bid. Miss: −10 per trick off. Highest total after the last round wins.' },
    ],
  },
  diminishingWhist: {
    id: 'diminishingWhist',
    def: diminishingWhist,
    era: '—',
    tagline: 'Hand sizes shrink. Then start over.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Diminishing Whist')} is Whist that {emphasis('contracts')}: hand
        1 deals seven cards each, then six, five, four, three, two, one — then
        the cycle restarts at seven. Score is just tricks won, cumulative.
      </>
    ),
    concepts: [
      { num: '01', text: 'Hand sizes follow 7-6-5-4-3-2-1 then loop.' },
      { num: '02', text: "Trump is the top card of the stock, turned at the deal: nobody holds it. (House rule: the dealer's own last card, as in Whist.)" },
      { num: '03', text: 'Score = tricks won, cumulative. First to 14 tricks wins.' },
      {
        num: '04',
        text: 'A 1-card hand is its own miniature endgame: pick your suit, pray for trump.',
      },
    ],
  },
  spades: {
    id: 'spades',
    def: spades,
    era: '1930s',
    tagline: 'Partners. Spades win.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Spades')} is the {emphasis('partnership')} trick-taker: South &
        North vs. West & East. Spades is always trump. Each player bids; partner
        bids combine. Hit the team total: {italic('+10 per bid')}. Miss it:{' '}
        {italic('−10 per bid')}.
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 13 cards each. Spades = trump.' },
      { num: '02', text: 'Each player bids 0..13. Team bid = sum of partner bids.' },
      {
        num: '03',
        text: 'Spades may not be led until broken (a spade played off-suit).',
      },
      {
        num: '04',
        text: 'Made bid: 10 × team bid + 1 per overtrick ("bag"). Missed: −10 × team bid. But every 10 bags a team piles up costs it 100 points. First team to 500 wins.',
      },
      {
        num: '05',
        text: 'Bid 0 to go nil: +100 to the team if you take no tricks, −100 if you take any. A nil bidder’s tricks never count toward the team contract — only as bags.',
      },
    ],
  },
  bridge: {
    id: 'bridge',
    def: bridge,
    era: '1920s',
    tagline: 'The auction. The dummy. The contract.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Bridge')} is the {emphasis('partnership')} masterpiece. A
        multi-round {italic('auction')} sets the contract; the declarer’s partner
        becomes the {emphasis('dummy')}, laid face-up and played by the declarer.
        Make your contract for points — or set the opponents.
      </>
    ),
    concepts: [
      { num: '01', text: 'Partners (S, N) vs (W, E). 13 cards each. Dealer opens the auction.' },
      {
        num: '02',
        text: 'Bid a level (1–7) and a strain (♣ ♦ ♥ ♠ NT), or Pass / Double / Redouble. Three passes after a bid end it; four opening passes pass the board out.',
      },
      {
        num: '03',
        text: 'The final bid is the contract; its strain is trump (or No-Trump). The first of the side to name it declares.',
      },
      {
        num: '04',
        text: 'Left of declarer leads; the dummy is exposed and played by the declarer.',
      },
      {
        num: '05',
        text: 'Make the contract for trick points + bonuses; go down and the defenders score. Vulnerability follows the 16-board cycle.',
      },
    ],
  },
  bridgeImps: {
    id: 'bridgeImps',
    def: bridgeImps,
    era: '1960s',
    tagline: 'Bridge scored against a field.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Duplicate Bridge (IMPs)')} plays exactly like {emphasis('Bridge')}, but every
        board is also played at nine other tables by bots holding the same cards. You
        score the {italic('difference')} in IMPs against each table, averaged, so bad
        cards don’t lose a match: out-bidding and out-playing the field wins it.
      </>
    ),
    concepts: [
      { num: '01', text: 'Identical play to Bridge: auction, contract, exposed dummy, 13 tricks.' },
      {
        num: '02',
        text: 'Each board is replayed at nine other tables by bots, same cards, same seats. Some of those pairs bid boldly, some soundly, like a real club field.',
      },
      {
        num: '03',
        text: 'Your result is IMPed against every table on the standard table (20 points = 1, a missed game ≈ 10, a missed slam ≈ 13) and averaged, so a board reads in tenths.',
      },
      { num: '04', text: 'A match is 8, 16 or 24 boards. More IMPs wins.' },
    ],
  },
  euchre: {
    id: 'euchre',
    def: euchre,
    era: '1850s',
    tagline: 'Bowers. Five tricks. Ten points.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Euchre')} is the fast {emphasis('partnership')} game: 24 cards, five
        each, and a card turned up. Order it up or pass; name a suit or pass. The
        {' '}{emphasis('jack of trump')} is the best card in the deck, and the other
        jack of its colour is the second best — {italic('and counts as a trump.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 9 to ace only: 24 cards, 5 each, 4 in the kitty.' },
      {
        num: '02',
        text: 'The top kitty card is turned up. From the dealer’s left: order it up (its suit is trump; the dealer takes it and discards one) or pass.',
      },
      {
        num: '03',
        text: 'All four pass: it is turned down. Now name any other suit or pass — the dealer must name one.',
      },
      {
        num: '04',
        text: 'The jack of trump (right bower) is the highest trump; the jack of the same colour (left bower) is next, and it follows as a trump, not as its own suit.',
      },
      {
        num: '05',
        text: 'The makers score 1 for three or four tricks, 2 for all five (a march). Fewer than three: euchred, the defenders score 2. First team to 10.',
      },
    ],
  },
  knockoutWhist: {
    id: 'knockoutWhist',
    def: knockoutWhist,
    era: '1900s',
    tagline: 'Take a trick or go home.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Knockout Whist')} shrinks every hand — seven cards, then six,
        down to one — and anyone who takes {emphasis('no tricks')} is in
        trouble. Win the most and you {emphasis('name trump')} for the next
        hand. {italic('Last one standing wins.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seven cards each in the first hand, one fewer every hand after, down to one.' },
      { num: '02', text: 'First hand: the top card of the stock is turned for trump. After that, whoever took the most tricks names trump and leads; on a tie, trump is turned again and whichever tied player won a trick last leads.' },
      { num: '03', text: 'Follow suit if you can. Highest trump wins, otherwise the highest card of the suit led.' },
      { num: '04', text: 'Take no tricks and you are out. The first player it happens to (or players, on the same hand) gets a dog’s life: one card next hand, and a trick with it puts them back in.' },
      { num: '05', text: 'Take every trick of a hand, or be the last one left, to win. After the one-card hand, whoever takes that trick wins.' },
    ],
  },
  ninetyNine: {
    id: 'ninetyNine',
    def: ninetyNine,
    era: '1968',
    tagline: 'Your discard is your bid.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Ninety-Nine')} is David Parlett’s game for {emphasis('three')}. You
        bid by laying three cards aside, and their {emphasis('suits')} are the
        number: ♦ nothing, ♠ one, ♥ two, ♣ three. Then take exactly that many of
        the nine tricks. {italic('Every card you bid with is one you can’t play.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Three players, 36 cards (six to ace), twelve each. Lay three aside face down as your bid; play the other nine.' },
      { num: '02', text: 'Each bid-card counts by suit: ♦ 0, ♠ 1, ♥ 2, ♣ 3. Three clubs bid nine tricks; three diamonds bid none.' },
      { num: '03', text: 'Every trick scores 1. Take exactly your bid for a bonus: 30 if you are the only one, 20 each for two, 10 each for all three.' },
      { num: '04', text: 'Declare (bid-cards shown, ±30) or reveal (hand shown too, ±60). Fail, and each opponent scores it. Only one premium stands; a reveal beats a declaration.' },
      { num: '05', text: 'The first hand has no trump. Then the number who made their bid sets it: none ♦, one ♠, two ♥, all three ♣. First to 100 wins.' },
    ],
  },
  fiveHundred: {
    id: 'fiveHundred',
    def: fiveHundred,
    era: '1900s',
    tagline: 'Bid it. Make it. Or lose it.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Five Hundred')} is Euchre with an {emphasis('auction')}: ten cards
        each, three in the kitty, and the joker above both bowers. Bid how many
        tricks your side will take and in what; the highest bid takes the kitty.
        {' '}{italic('Only a made bid can carry you to 500.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 43 cards: 5 to ace, the red 4s and a joker. Ten each, three in the kitty.' },
      {
        num: '02',
        text: 'From the dealer’s left: bid 6 to 10 tricks in ♠ ♣ ♦ ♥ or no-trumps (ranked in that order), or pass. A pass is final. Every bid must outrank the last. Misère (250, after a bid of seven) and open misère (500) are bids to lose every trick, alone, at no-trumps.',
      },
      {
        num: '03',
        text: 'The highest bidder takes the kitty, discards three, and leads. The joker is the top trump, then the jack of trump and the other jack of its colour. In no-trumps the joker wins any trick, but only when you cannot follow suit; lead it and you name the suit to follow.',
      },
      {
        num: '04',
        text: 'Bids are worth 40 for 6♠, +20 a strain, +100 a trick (10NT = 520). Make it and score it (all ten tricks score at least 250); miss and lose it. The defenders score 10 a trick.',
      },
      { num: '05', text: 'Reach 500 by making a bid to win: defending stops at 490. Fall to −500 and you lose.' },
    ],
  },
  blackMaria: {
    id: 'blackMaria',
    def: blackMaria,
    era: '1939',
    tagline: 'The queen brought her king and her ace.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Black Maria')} is the British Hearts for {emphasis('three')}. Every
        heart costs a point, but the game is in the top of the spade suit: the
        ace costs 7, the king 10, and the queen, Black Maria herself, {emphasis('13')}.
        {' '}{italic('You pass three cards to your right before you play. Choose them well.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Three players, 51 cards (no 2♣), seventeen each. No trump, and no partners.' },
      { num: '02', text: 'Pass three cards to the player on your right, then pick up the three from your left.' },
      { num: '03', text: 'The player on the dealer’s left leads anything, hearts included. Follow suit if you can; if you can’t, throw whatever you like.' },
      { num: '04', text: 'Each heart you take costs 1, the A♠ 7, the K♠ 10 and the Q♠ 13: 43 points a hand.' },
      { num: '05', text: 'When someone reaches 100, the lowest score wins.' },
    ],
  },
  romanianWhist: {
    id: 'romanianWhist',
    def: romanianWhist,
    era: '—',
    tagline: 'One card to eight and back. Every miss costs.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Romanian Whist')} is Romania's national card game: bid the{' '}
        {emphasis('exact')} tricks you will take, from nervy one-card hands up
        to eight cards with no trump at all. A trick too many hurts as much as
        a trick too few, and you must trump when you cannot follow.
      </>
    ),
    concepts: [
      { num: '01', text: '32 cards, ace down to seven. Four hands of 1 card each, then 2, 3, up to 7, four hands of 8, and back down to four hands of 1.' },
      { num: '02', text: 'The next card is turned up: its suit is trump. The eight-card hands use the whole pack and have no trump.' },
      {
        num: '03',
        text: "Each player bids their exact tricks. Dealer bids last and can't make the bids total to hand size (the hook).",
      },
      { num: '04', text: 'Follow suit if you can. If you cannot, you must play a trump if you have one.' },
      { num: '05', text: 'Exact bid: 5 points plus the bid. A miss: −1 for every trick over or under. Highest total after the last hand wins.' },
    ],
  },
  contractWhist: {
    id: 'contractWhist',
    def: contractWhist,
    era: '1930s',
    tagline: 'Seven down to one and back. Nominate your tricks.',
    renderIntro: ({ name, emphasis }) => (
      <>
        {name('Contract Whist')} is the British pub and family game of{' '}
        {emphasis('nominating')} your tricks: thirteen quick hands, seven cards
        down to one and back up. A point a trick, ten more for calling it
        exactly, and the dealer is never allowed to make the sums come out.
      </>
    ),
    concepts: [
      { num: '01', text: '7 cards each, then 6, down to 1, and back up to 7. The next card of the deck is turned up: its suit is trump.' },
      {
        num: '02',
        text: "Each player bids their exact tricks before play. Dealer bids last and can't make the bids total to hand size.",
      },
      { num: '03', text: '1 point a trick, plus 10 for taking exactly your bid. Highest total after the last hand wins.' },
    ],
  },
  pitch: {
    id: 'pitch',
    def: pitch,
    era: '1850s',
    tagline: 'Six cards. Four points. One brave bid.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Pitch')}, or Setback, is America’s {emphasis('High-Low-Jack')} game.
        Bid how many of the four points your side will win; the high bidder’s
        first card names trump. Fall short and you are set back by your bid.
        {' '}{italic('The tens and the jack are worth more than the tricks.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). Six cards each from a full pack; the rest sit out.' },
      {
        num: '02',
        text: 'From the dealer’s left, one bid each: 2, 3, 4 or Smudge, or pass. The dealer bids last, may steal the bid by matching it, and must bid 2 if everyone passes.',
      },
      {
        num: '03',
        text: 'The high bidder leads, and the suit of that first card is trump. Follow suit or play a trump, as you like; with none of the suit led, play anything.',
      },
      {
        num: '04',
        text: 'Four points: High (dealt the top trump in play), Low (win the lowest trump in a trick), Jack (win the jack of trumps, if it was dealt) and Game (most card points: ace 4, king 3, queen 2, jack 1, ten 10).',
      },
      {
        num: '05',
        text: 'Make your bid and score your points; miss and lose the bid. The other side keeps what it wins. Smudge is all six tricks and all four points, for 5. First to 21, and you can only go out by making a bid.',
      },
    ],
  },
  bidWhist: {
    id: 'bidWhist',
    def: bidWhist,
    era: '1900s',
    tagline: 'Uptown, downtown, or no trump at all.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Bid Whist')} is partnership whist with an {emphasis('auction')},
        two jokers and a six-card kitty. Bid how many books over six your side
        will take, and whether high cards win or low ones. The best bid names
        trump and takes the kitty.
        {' '}{italic('Seven points is game, so one bold bid can settle it.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 54 cards with both jokers: twelve each and six face down in the kitty.' },
      {
        num: '02',
        text: 'One bid each from the dealer’s left: 3 to 7 books over six, uptown (high cards win), downtown (low cards win) or no trump, or pass. A higher number wins; at the same number no trump beats the other two. If the others pass, the dealer must bid.',
      },
      {
        num: '03',
        text: 'The high bidder names the trump suit (after a no-trump bid: uptown or downtown), takes the kitty and throws six cards away. Those six are the bidder’s first book. The bidder leads.',
      },
      {
        num: '04',
        text: 'With a trump suit the big joker, then the little joker, are the top trumps. Downtown the ace still leads, then 2, 3, 4 … with the king lowest. At no trump the jokers are dead: they never win, and go only when you cannot follow.',
      },
      {
        num: '05',
        text: 'Make the bid and score every book over six; miss and lose the bid. No trump counts double. The defenders score nothing. First side to 7 wins, and a side at −7 loses.',
      },
    ],
  },
  pinochle: {
    id: 'pinochle',
    def: pinochle,
    era: '1880s',
    tagline: 'Count your meld, then go and earn the rest.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Pinochle')} is two games in one hand. First the {emphasis('meld')}:
        runs, marriages and the pinochle itself, laid on the table for points.
        Then the tricks, where every ace, ten and king you capture counts. You
        bid on the two together, and your partner sends four cards across to
        help you get there.
        {' '}{italic('Two of every card, and the ten outranks the king.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 48 cards: two each of A, 10, K, Q, J, 9 in every suit, ranking in that order. Twelve each.' },
      {
        num: '02',
        text: 'Bid a number from 250, in tens, or pass for good. It is a promise for your side’s meld plus its points in the tricks. If three pass, the dealer is stuck with 250. The high bidder names trumps.',
      },
      {
        num: '03',
        text: 'The bidder’s partner passes four cards across; the bidder passes any four back. Then everyone shows their meld: a run in trumps 150, marriages 20 (40 in trumps), a pinochle (Q♠ J♦) 40, aces around 100, and more.',
      },
      {
        num: '04',
        text: 'The bidder leads. Follow suit and beat the best card so far if you can; with none of the suit, you must trump. Of two identical cards the first played wins.',
      },
      {
        num: '05',
        text: 'Each ace, ten and king you take counts 10, the last trick 10 more: 250 a hand. Reach your bid and score it all; miss and lose the bid. The defenders keep their meld only if they take a point. First side to 1500.',
      },
    ],
  },
  rook: {
    id: 'rook',
    def: rook,
    era: '1900s',
    tagline: 'No kings, no queens: four colours and one bird.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Rook')} is the pack Parker Brothers printed in 1906 for homes
        that would not have playing cards in them: numbers in four colours,
        and one Rook. Bid for the {emphasis('nest')}, name your colour, and
        take the cards that count: fives, tens, fourteens and the bird.
        {' '}{italic('The last trick takes whatever the bidder buried.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Seats (S, N) partner against (W, E). 41 cards: 5 to 14 in red, yellow, green and black, and the Rook. Nine each and five face down in the nest.' },
      {
        num: '02',
        text: 'Bid a number from 70 to 120, in fives, or pass for good: the points your side will take. If three pass, the dealer is stuck with 70.',
      },
      {
        num: '03',
        text: 'The high bidder picks up the nest, lays any five cards away, and then names the trump colour. The player on the dealer’s left leads.',
      },
      {
        num: '04',
        text: 'Follow the colour led if you can. The Rook is the highest trump, and it alone may be played to any trick, even when you could follow.',
      },
      {
        num: '05',
        text: 'Each 5 counts 5, each 10 and 14 counts 10, the Rook 20: 120 a hand. The last trick takes the five laid away. Reach your bid and score what you took; miss and lose the bid. The other side always scores its own. First side to 300.',
      },
    ],
  },
  skat: {
    id: 'skat',
    def: skat,
    era: '1810s',
    tagline: 'One against two, and the bidding is a dare.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('Skat')} is Germany’s national game. Three players bid numbers,
        and each number is a dare: {emphasis('“my game will be worth this much”')}.
        The winner plays alone against the other two, picks up the two cards
        of the skat, and names the game. The four jacks are the best cards in
        the pack, and tens count almost as much as aces.
        {' '}{italic('The table shows what your hand is worth before you bid.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Three players, 32 cards (7 to ace), ten each. Two cards lie face down: the skat. One player, the declarer, plays alone against the other two.' },
      {
        num: '02',
        text: 'Bidding is in numbers, from 18. A number is the least your game will be worth. One player names numbers; the other says “hold” or passes; then the third bids on to the survivor. The last one in is the declarer.',
      },
      {
        num: '03',
        text: 'The declarer may pick up the skat and lay away two cards, then names the game: a suit as trumps, Grand (only the jacks are trumps) or Null (no trumps; lose every trick).',
      },
      {
        num: '04',
        text: 'The jacks are the highest trumps: clubs, spades, hearts, diamonds. Then A, 10, K, Q, 9, 8, 7. Follow suit if you can. A jack follows trumps, not its own suit.',
      },
      {
        num: '05',
        text: 'Ace 11, ten 10, king 4, queen 3, jack 2: 120 in all. The declarer needs 61, counting the skat. A game is worth its base (♦9 ♥10 ♠11 ♣12 Grand 24) times one more than your run of top trumps. Win it and score it; lose and pay double.',
      },
    ],
  },
  mutedHorn: {
    id: 'mutedHorn',
    def: mutedHorn,
    era: '2026',
    tagline: 'One table, one side, and almost nothing you may say.',
    renderIntro: ({ name, emphasis, italic }) => (
      <>
        {name('The Muted Horn')} is played {emphasis('together')}. You are
        couriers of a post that officially does not exist, and each lot hands
        the table its orders: letters that must reach the right courier, a
        courier who must take no trick at all. Every order met and the lot is
        cleared; one missed and it is dealt again.
        {' '}{italic('You may not talk about your hand. You may send one postcard.')}
      </>
    ),
    concepts: [
      { num: '01', text: 'Forty cards: ace (low) to nine in four suits, and four Horns, I to IV, which are the trumps. Whoever holds Horn IV is the Postmaster: first to choose an order, and first to lead.' },
      { num: '02', text: 'A letter is a card named by the lot. The courier who takes it must win the trick it is played to, whoever holds it. Postmarks set the order letters must arrive in.' },
      { num: '03', text: 'Other orders: lie low (take no trick), the count (take exactly the number you named), hand delivery (a named card must itself win a trick). Later lots bring more; each says what it asks.' },
      { num: '04', text: 'One postcard each a hand: show a suit card and say whether it is your highest, lowest or only card of that suit, or none of those. Some lots change what a postcard may say.' },
      { num: '05', text: 'The hand stops the moment every order is met or one is lost. A sitting is a run of lots, each harder than the last.' },
    ],
  },
};

/**
 * Games in the registry that the table cannot seat yet: they are played from
 * the text seat and measured in the Lab, and stay off the picker until their
 * screens exist (The Muted Horn needs a claim step and a postcard).
 */
export const NOT_AT_THE_TABLE_YET: readonly GameId[] = [];

/**
 * Games teased on the picker as "coming next". Kept here, beside the catalog,
 * so a shipped game cannot linger in the teaser: tests/ui/gameCatalog.test.ts
 * fails when a name here matches a catalog entry (Euchre did, 2026-10 to 12).
 */
export const COMING_NEXT: readonly string[] = [];

export const GAME_ORDER: readonly GameId[] = [
  'sloppySeconds',
  'whist',
  'cutthroatWhist',
  'ohHell',
  'hearts',
  'wizard',
  'diminishingWhist',
  'spades',
  'bridge',
  'bridgeImps',
  'euchre',
  'knockoutWhist',
  'ninetyNine',
  'fiveHundred',
  'blackMaria',
  'romanianWhist',
  'contractWhist',
  'pitch',
  'bidWhist',
  'pinochle',
  'rook',
  'skat',
  'mutedHorn',
] as const;

/**
 * Scoreboard kind hint per game. Drives which scoreboard component renders in
 * the sidebar. 'suits' is the Sloppy-Seconds per-suit grid; 'tricks' is the
 * Whist/Oh Hell/Wizard/Diminishing Whist tricks-board; 'avoidance' is the
 * Hearts running board.
 */
export type ScoreboardKind = 'suits' | 'tricks' | 'avoidance';

export const scoreboardKind: Readonly<Record<GameId, ScoreboardKind>> = {
  sloppySeconds: 'suits',
  whist: 'tricks',
  cutthroatWhist: 'tricks',
  ohHell: 'tricks',
  hearts: 'avoidance',
  wizard: 'tricks',
  diminishingWhist: 'tricks',
  spades: 'tricks',
  bridge: 'tricks',
  bridgeImps: 'tricks',
  euchre: 'tricks',
  knockoutWhist: 'tricks',
  ninetyNine: 'tricks',
  fiveHundred: 'tricks',
  blackMaria: 'avoidance',
  romanianWhist: 'tricks',
  contractWhist: 'tricks',
  pitch: 'tricks',
  bidWhist: 'tricks',
  pinochle: 'tricks',
  rook: 'tricks',
  skat: 'tricks',
  mutedHorn: 'tricks',
};
