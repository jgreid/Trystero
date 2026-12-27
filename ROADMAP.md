# Roadmap

What is open after 5.2.0, grouped by kind and roughly in order of value within
a group. Each item is scoped to ship as one pull request with its own tests and
evidence (see "Evidence" in [`CLAUDE.md`](./CLAUDE.md)). The plan this file
replaced, with the design notes for everything that shipped between 2.4.0 and
3.1.0, is [`docs/history/ROADMAP-3.0.md`](./docs/history/ROADMAP-3.0.md).

## Rules and variants

- **Under the Rose: what only play can say.** The game is at the table (the
  back room), with one card of each player's choice face down. The bench
  models that choice as always the strongest card; what players really hide,
  and whether a caught bluff feels as good as it should, only play can say:
  the game is a beta (`src/ui/data/beta.ts`) and asks its players after each
  hand. Read the answers (`npm run feedback -- --game=underTheRose`) before
  the next rule change, and change the entry's `rules` name with it.
  The bots' choice is plain (strongest three hands in four) and unmeasured
  against alternatives. The edges between bots that search are fractions of
  a point on hands worth seven (`lab/bot-experiments.md`, `rose-cheap-bluff`):
  the Expert leads by reading and calling, not by playing the cards
  better, and nothing tried raised the share of bids made. Test rules played
  by the real game (`lab/under-the-rose.md`, last section) say a right call
  that wins two stakes would double the bluffs caught, at the price of calls
  deciding half the hands: it is a house rule, off by default, for players to
  judge. A friends' table cannot turn a house rule on (the server deals the
  default rules), so only a table against bots can try it. Not built: "how you were read" after a hand (the
  table's belief about your bid, trick by trick) and a daily hand. On a phone the
  guided hand's first bid stands where the other seats' cards were (the coach
  counts them for you), and the open call picker covers the side seats'
  cards; close it to look again.
- **The Muted Horn: what the table still lacks.** A friends' table always
  starts at lot 1 (the stage a table has reached is kept in the browser, not
  in the room). The dead letter (three players) is shown at the briefing and
  in the score column, not on the felt. The guided hand is lot 1, which is
  often one trick. The intro's "From?" lists the circuits; what each
  lot took (attempts) and a lot-by-lot map are kept nowhere. A friends' table plays the Standard level whatever
  the intro says (remote rooms play the default house rules). On a phone the
  intro's Begin is a scroll down (about 170 px on a 393×660 screen). A lot that has failed three deals is dealt with more
  postcards; a bot sends its second only in the first trick, by the same
  list as its first (a postcard chosen later, from what the play has shown,
  is not built), and the eased lots are measured at four players only.
  Take back can land on a
  seat's postcard that arrived after it was placed. On a 393×660 phone a
  ten-card hand still leaves the lower fifth of the trick's row under the
  dock (the cards themselves show).
- **The Muted Horn: tuning.** Postmarks are judged among the letters dealt
  face up: a turned-up letter or a bundle is not counted by a First or a Last,
  so no lot sets the two together (a test holds it); making the marks count
  every delivery means the judge, the solver and the rules bot together. Measured with bots only (lab/muted-horn.md,
  "The second layout"); people at the table are the next measurement, and
  the target they were tuned to (about 90 % at lot 1 down to about 35 % at
  lot 49, bots in every chair) is a guess at what suits them. A lot is
  measured on 80 to 120 deals, so a single lot's rate is good to about ten
  points: the slope is real, a five-point step between neighbours is not.
  Three players are still too easy (seven in ten on circuits 4 to 6) though
  most lots carry more letters there: a tighter whistle or a second extra at
  three, lot by lot, is the next dial. Five is rougher than four.
  The rules bot leaves the whistle to the search, and plays a bundle and a
  turned-up letter plainly; a search bot plans for partners who play its
  rules. The marks and the card alone are not told apart by the bots.
- **The post-mortem (a friend's play of the daily board beside yours).** Bridge
  only: the daily hands of Hearts and Spades keep no play (their pass and
  bids need letters in the record first). Today's board only: a past day's
  rows are not shown, so its plays are kept and never read. On a phone the
  two tables follow one another, so the parting card is a scroll apart. The
  sentences name the first call and card that differ and do not say which
  line was better (double dummy could, for the card). Not yet tried by people:
  the trial with Jeff's Bridge players is its first measurement.
- **The dailies' villain is one in name only.** Vibe sits on the player's left
  at every daily table of Bridge, Hearts and Spades, and plays the same even
  game as the other seats (the field must stay a fair comparison). Open: a
  line from them at the end of a daily for players who have the Claude voices
  on, and their record against you across the dailies. An earlier day's hand
  opened from a friend's link is not scored against its field and cannot be
  compared with the friend's play.
- **The daily hand (Hearts, Spades).** The field's eight tables take about
  15 seconds to play on a laptop, on the other-table worker while the player
  plays; a hand played faster than that waits for them. The field seats bots
  in the player's chair, so a deal where every bot is forced the same way
  gives eight equal tables and little to beat. One hand only: a three-hand set
  would steady the luck, and was left out to keep the day short. Largest text
  and the five other looks were not checked on the page. Its friends board
  shares the Bridge board's friends and link, one table per game; the three
  tables are not shown together anywhere, and a board's week counts tables
  beaten, which favours whoever plays every day.
- **The Muted Horn: the daily dispatch.** Its recorded picks
  (`PICKS`, `src/ui/data/hornDaily.ts`) end on 2028-12-18; past that the day's
  first deal is dealt unvetted, so extend the record before then
  (`bench/horn-daily.ts`, never the days already played). No friends board
  yet (a board keeps Bridge, Hearts and Spades; the dispatch's tries would be a fourth table). The picks were vetted by bot
  tables: a deal the bots clear two times in eight on a
  Sunday is a deal with a clearing line, and may still be one these partners
  rarely find. The record was played again for the second layout of the
  lots, by the bots as they were on 2026-12-15; any later change to a lot, to
  how orders are dealt or to the pack changes the deals, and the record must
  then be made again from the day it ships.
- **The Muted Horn: orders that could follow.** A deadline on one letter
  rather than all of them; a letter that must be taken with a Horn; a split
  shift for three. The proposal's sealed order (claimed before the hands are
  looked at) was dropped: nothing about it can be planned for.

- **Ninety-Nine:** declare and reveal premiums are still decided at the same
  time rather than in turn, and there is no 100-point game premium.
- **Five Hundred:** the joker's leader may name a suit already shown out of,
  and a beaten misère is played out to the last card.
- **Romanian Whist:** streak bonuses, and the blind one-card hands some tables
  play.
- **Bid Whist:** a match to 7 is about three hands (11 and 21 are offered);
  sporting the kitty; the Boston bonus.
- **Pinochle:** the double-deck game (80 cards, twenty each, bids from 500)
  and three-handed Auction Pinochle with a widow; "pass with help" and other
  bidding conventions; throwing in a hand that could still make.
- **Rook:** the game with the 1s (Kentucky Rook: 45 cards, the 1 high and
  worth 15, 180 points, bids from 100, to 500) and the full 57-card pack,
  which need a pack chosen by house rule; Call Partner for four or five; the
  redeal a hand with no counters may ask for (`applyMove` has no PRNG); the
  table rule that no counters go in the nest.
- **Skat:** Bock rounds, and Ramsch's own variants (Schieberamsch, a Grand
  Hand in place of it); claiming or conceding the rest (schenken); Kontra's
  table variants (until the defender's first card, barred after a pass at
  18) and bots that double a Grand or a Null; four at a table with the dealer
  sitting out; a list scored over 36 or 48 deals; the German-suited pack.
- **Pitch:** the off-jack and jokers (ten-point Pitch), cutthroat for three.
- **Black Maria:** a match counted in deals, as the books end it, rather than
  to a score.
- **Hearts:** shooting the sun.

## Bots

- **The Strategist is no stronger than the Forecaster.** It beats the
  Tactician in thirteen games and only equals it in Knockout Whist,
  Diminishing Whist, Pitch, Black Maria and Pinochle (150 deals each); the
  Forecaster's anchor on the Tactician's card (4.0) is the first thing to try
  there. In Bid Whist the Tactician's card play as bidder trails the
  Forecaster by more than a point a hand. `lab/bot-experiments.md` lists what
  has been tried.
- **Special plays the bots still miss.** In Hearts the expert plays to the
  match score (`heartsReward`), but no seat shoots because it is far behind
  and the standard bot still gives the queen to whoever wins the trick; Black
  Maria and the bidding games do not read the match at all. The planned moon is the
  Forecaster's alone: the Strategist's tree search does not try one. A
  defender does not yet take a pointless trick to get the lead off a
  shooter. `bench/moon-probe.ts` and `bench/moon-plan.ts` are the pattern for
  checking another one: a seat that tries the play, the same deals without
  it, and what it was worth.
- **The standard bot is barely ahead of a beginner in several games.** The
  Novice's first build (lead high, win when you can, otherwise the lowest
  card; no mistakes on purpose) was not detectably worse than the Tactician
  in a dozen games and scored more in Hearts, Wizard and two Whist variants
  (`lab/bot-experiments.md`, 2026-12-12). The Novice was then given real
  beginner's mistakes. Counted in whole matches the Tactician is a step up in
  every game (`lab/bot-experiments.md`, 2026-12-17); the thin steps left are
  Knockout Whist (34 % of matches against three Novices, even 25 %: one bot
  level is offered there) and the Pinochle expert (57.5 % ± 6.9 of 200 against
  Tacticians, even 50 %). The expert (Forecaster) is the bot tables seat and beats both.
- **Temperament is three dials, two of them in two games.** A regular's name
  draws its nerve, aim and tempo (`bots/temperament.ts`), at a table alone and
  at a friends' table alike; none is printed anywhere. Nerve shades the
  planned moon in Hearts (`bots/moon.ts`) and the misère bid in Five Hundred
  (`MISERE_NERVE`); aim (how much the seat that is winning counts for) is
  read in Hearts alone; tempo (forcing leads or waiting ones, `bots/tempo.ts`)
  is read by the expert's card search in every game but Bridge; at Bridge a
  pair of bots bids in the style its nerve gives (`bots/tableStyles.ts`).
  Next: nerve and aim in the other games, tempo for the Tactician. A stand-in for a player who is away
  plays the even temperament.
- **A regular's worst games are a level down; its best games are not a level up.** Five of the six kinds of
  regular play one level below the table's in one or two games (`bots/form.ts`). Nothing makes a regular
  stronger than the level chosen, so "best at" is only "not worst at" plus what its temperament suits. Two
  pairings were left off because one of the two steps did not show (the Gambler at Ninety-Nine: the Standard
  bot is no better than the Beginner there by hand score; the Philosopher at Pitch: the expert is no better than
  the Standard bot), so the Gambler and the Philosopher have one worst game each. A friends' table does not
  know who a player's Coach is, so the Coach is spared only at a table alone; and a fill bot whose partner is
  away plays down until the partner returns (the leftover the Bridge styles have).
- **Five Hundred: the misère bidder judges a hand by a count of dangerous
  cards** (`MISERE_MAKE`), which cannot tell a hand with a long safe suit
  from one without. Both sides of the play are solved
  (`src/bots/misereDefence.ts`); against a hidden hand the defenders beat
  about three in four of the misères that could be beaten, the gap being what
  they cannot know of each other's cards. Working the kitty discards out by
  the solver was tried and gained nothing (`lab/bot-experiments.md`).
- **Pitch's novice bidder** calls Smudge one time in five. (The bidding
  games' bots all read the match score now: Five Hundred `matchSwing`, Bid
  Whist, Pinochle and Rook `goOut` / `block`, Pitch's Smudge.)
- **Rook's bots** bid to about ten points past what their hand expects, and
  62 % of their bids are made: the side that holds the bid names trumps and
  buries its losers, so the bid pays at well under an even chance, and a
  bolder bar still won matches (`lab/bot-experiments.md`) at the cost of a
  set every other hand. The bar is one number for every hand; a bid chosen
  by its expected score against passing is the next step. They read nothing
  from a partner's bid, the Forecaster searches only the card play (not the
  five cards laid away), and the Tactician's defence is the weaker half of
  its play (the Forecaster pair wins 62.5 % of hands from it).
- **Skat's bots judge a hand by a fitted formula, and defend by rule.** The
  bidder's model (`bots/skatBot.ts`) reads nothing from the bidding:
  who passed at 18, who held to 30. The defenders do not signal to each other
  or count the declarer's hand, and the bid does not read the match score.
  The expert's search plays out the cards; it does not search the choice of
  game or the two cards laid away.
- **Pinochle's bots bid on their own hand alone.** They read nothing from a
  partner's bid and send no signal with their own, and the Forecaster searches
  only the card play: it wins the same hands as the Tactician by a few more
  points. A search over the four cards to pass is the next thing to try.
- **Bridge at a remote table:** the Worker's Strategist solves 20 layouts a
  card, a player's own browser up to 60, and remote bots bid Standard
  American whatever the table chose.
- **Bridge on a device where DDS does not load** falls back to the rules
  until seven cards are left and gives away 3.5 tricks a board. "Copy
  diagnostics" now says which engine played (`bridge play: …`); Safari on
  iOS has not been checked.
- **Bridge:** signals on discards and suit preference; simulation in
  competitive decisions (doubles, sacrifices); grand slams; Stayman and
  transfers over 2NT (and over 2♣ – 2♦ – 2NT), a second negative after 2♣,
  control cue-bids, Michaels and the Unusual 2NT. Bidding styles at a
  friends' table follow who is a bot at the moment, so a stand-in taking a
  person's chair mid-hand can change its bot partner's style (and the
  explanations of that partner's earlier calls) until the person is back; a
  friends' table shows no bid cards yet, so a style there is read from the
  explanations alone.
- **Bridge bidding in competition** (`bench/bridge-bid-audit.ts`): the opener's
  reopening double is written and switched off (`REOPENING_DOUBLE`, not yet
  measured); about 2.7 boards in 100 still see a bot pass because the
  opponents took the bid it meant (mostly a minimum opener, rightly), and
  0.4 in 100 a call with no better words than "Natural"; Lebensohl over
  interference with our 1NT; a balancing 1NT (12–15) is answered as if it
  were 15–18.

## Bridge and the daily board

- Matchpoints over the same nine-table field.
- The double-dummy table shown after the play.
- A player's own bid card shared with the other people at a remote table
  (needs a wire field).

## The table

- **Claude at the table, what is left** (step 1 shipped behind two switches that are off; the plan is the
  proposal linked from its pull request). Nobody has heard a real line yet: run `npm run voices`, read it
  blind and set `REGULARS_MODEL` by ear. The cast (six roles and the Coach) is settled on paper and unheard. Next steps, each
  to earn its place: a line at the end of a notable hand; a regular's memory moving its play (the dials, a
  hand at a time); the Coach seeing more than two kinds of misplay (leading into a void, a nil broken by its
  partner, overbidding as a habit over many matches); friends' tables; the greeting on a phone (it is said in the speech bubble, which a phone does not show, so there it is spent unseen). The Claude seat plays Hearts only and
  its strength is unmeasured (`npm run arena` cannot seat it: it needs the network).

- The table looks (`docs/DESIGN_ETHOS.md`; three since 2026-12-21): Paris by day could shed
  frames, as Tokyo did; London's seat names are a small italic on a phone.
- **Comfort (4.8), what is left.** The larger text sizes lift everything set in
  type but the decision pickers and the cards; the eleven front-page games
  fit the smallest phones (375 × 667) at all three sizes, but on a 320 px
  phone Five Hundred's auction keeps its two lines of buttons and scrolls,
  and a game's intro scrolls on a laptop. The back room's games were not measured. With the four-colour pack the suit signs
  off the cards that have a colour of their own (the trump badge, a bid's
  suit) follow the pack, but the ones written in red and black (the trick
  list, a seat's card, a call on a seat, the score sheets) still say a
  diamond in red and a club in black. A whole hand of each front-page game played by
  keyboard alone and with a screen reader has still not been done by a
  person. The help page (`?help`) has not been read by a player who needs
  it.
- A hand of seventeen (Black Maria) takes two rows on an iPad on its side; a
  desktop fits it in one.
- **Pinochle:** your own meld is not marked in your hand at the showing; a
  remote table says "waiting for the others to pass" where a local one names
  the seat.
- The daily board's field takes 15 to 25 seconds to play its nine tables on a
  phone, behind the result card.
- Per-match wins in the tournament harness's summary (it reports per hand).
- The Muted Horn in play on a phone: in a heavy lot (every courier an order and a postcard, as in Lot 47) the
  three couriers' rows are two lines each and the trick is partly under the hand; the page scrolls by 40 to 140 px
  at 390 × 844. The hand summary's "How was that hand?" is cut at the left on an upright tablet.
- From the fit review of 2026-12-21 (every dialog measured; `hooks/useFit.ts`), what still scrolls: The Muted
  Horn's briefing on a phone and an upright tablet when a lot's orders are new to the player (the page scrolls
  and the hand goes under the fold; from lot 30 by about 230 px); its intro on a phone (three questions; the
  buttons stay in reach); Duplicate Bridge's field of nine tables in a phone's summary; Settings on a phone
  held sideways; the daily result pages were not measured (they need a played board). A hand thrown in before
  its first trick (Pinochle) reopens on the game list, not on its summary.
- Settings' Rules tab (the rules' own text) and Network tab scroll on a phone. A Bridge auction of five rounds or more still scrolls the column on a short laptop.
- From the 2026-12-14 screen audit (`docs/DESIGN_ETHOS.md` rules 15 to 21), not yet done: the intro's step
  numbers and the long rules text were not reviewed line by line; Pinochle's pass of four from twenty cards
  was not looked at on the felt (it follows an auction the audit rig does not play).
- A first-run question ("New to this game?") adds its own height on the smallest phones (375 × 553) for the one
  hand it shows.

## Platform

- **The Muted Horn's lots still ride in both workers.** The 49 lots' names
  and texts (about 2 KB gzipped) are bundled with the def where only a screen
  reads them; they could follow the rules text out (`src/games/rulesText.ts`).
- **Widen the seat types honestly.** Oh Hell, Wizard and Hearts play at
  three to six, but `SeatIndex` is still typed 0–3 and `SeatTuple` as four
  long: a table of five or six carries longer arrays behind those types
  (the note on `SeatIndex` in `core/types.ts`). Typing them by table size
  touches about a thousand sites; see [`docs/N_SEAT_PLAN.md`](./docs/N_SEAT_PLAN.md).
- **More games at other table sizes:** Knockout Whist at three to six (its
  knocked-out state is indexed by four), Spades and Sloppy Seconds for
  three, and a guided first hand at sizes other than the usual one.
- **Retire the bench's single-seed mode.** `npm run bench` without `--seeds`
  still compares against the Stage 1 artifact's numbers with hand-kept
  offsets; the multi-seed gate replaced it for everything but the advisory PR
  job.
- **Drop `typescript` 6** once typescript-eslint supports TypeScript 7.
- **The Arena's `--baseline-ref` for Bridge** runs too fast to be exercising
  the bidder (most likely the baseline's Bridge bot kit is never installed);
  until that is fixed, Bridge bidder A/Bs go through
  `bench/bridge-dd-eval.ts --baseline`.
