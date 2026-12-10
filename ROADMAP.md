# Roadmap

What is open after 3.4.0, grouped by kind and roughly in order of value within
a group. Each item is scoped to ship as one pull request with its own tests and
evidence (see "Evidence" in [`CLAUDE.md`](./CLAUDE.md)). The plan this file
replaced, with the design notes for everything that shipped between 2.4.0 and
3.1.0, is [`docs/history/ROADMAP-3.0.md`](./docs/history/ROADMAP-3.0.md).

## Rules and variants

- **Euchre: going alone.** The one canonical rule the game still lacks. Needs
  a seat that sits out a hand (the Five Hundred misère already does this) and
  the 4-point lone march.
- **Ninety-Nine:** declare and reveal premiums are still decided at the same
  time rather than in turn, and there is no 100-point game premium.
- **Five Hundred:** the joker's leader may name a suit already shown out of,
  and a beaten misère is played out to the last card. Bots bid on the hand
  alone, not on the match score.
- **Romanian Whist:** streak bonuses, and the blind one-card hands some tables
  play.
- **Bid Whist:** a match to 7 is about three hands (11 and 21 are offered);
  sporting the kitty; the Boston bonus.
- **Pinochle:** the double-deck game (80 cards, twenty each, bids from 500)
  and three-handed Auction Pinochle with a widow; "pass with help" and other
  bidding conventions; throwing in a hand that could still make.
- **Pitch:** the off-jack and jokers (ten-point Pitch), cutthroat for three.
- **Black Maria:** a match counted in deals, as the books end it, rather than
  to a score.
- **Hearts:** shooting the sun.

## Bots

- **Experts that are not yet expert.** In Euchre the Forecaster is weaker than
  the Tactician, and the search bots are close to the Tactician in Knockout
  Whist and Sloppy Seconds. In Bid Whist the Tactician's card play as bidder
  trails the Forecaster by more than a point a hand. `lab/bot-experiments.md`
  lists what has been tried.
- **Bots that bid by the match score** (Five Hundred, Bid Whist, Pinochle,
  Pitch's novice bidder, which calls Smudge one time in five).
- **Pinochle's bots bid on their own hand alone.** They read nothing from a
  partner's bid and send no signal with their own, and the Forecaster searches
  only the card play: it wins the same hands as the Tactician by a few more
  points. A search over the four cards to pass is the next thing to try.
- **A remote table's bots are not the bots a player meets alone**, Bridge
  apart (`server/serverBots.ts`). The Worker seats the Tactician where the
  game alone recommends the Forecaster (Sloppy Seconds, Ninety-Nine, Five
  Hundred, Black Maria, Romanian Whist, Pitch, Bid Whist, Pinochle); the
  recommendation
  lives in the UI (`RECOMMENDED_BOT`) and would move to the `GameDef`. At
  Bridge the Worker's Strategist solves 20 layouts a card, a player's own
  browser up to 60, and remote bots bid Standard American whatever the table
  chose.
- **Bridge on a device where DDS does not load** falls back to the rules
  until seven cards are left and gives away 3.5 tricks a board. "Copy
  diagnostics" now says which engine played (`bridge play: …`); Safari on
  iOS has not been checked.
- **Bridge:** signals on discards and suit preference; simulation in
  competitive decisions (doubles, sacrifices); grand slams; Stayman and
  transfers over 2NT (and over 2♣ – 2♦ – 2NT), a second negative after 2♣,
  control cue-bids, Michaels and the Unusual 2NT; bidding
  personas at the player's own table (today only the field's tables use them).

## Bridge and the daily board

- Matchpoints over the same nine-table field.
- The double-dummy table shown after the play.
- A player's own bid card shared with the other people at a remote table
  (needs a wire field).

## The table

- The table looks (`docs/DESIGN_ETHOS.md`): a light Ledger and a dark Compass (they
  own one palette each and ignore the Night/Light theme); card faces and backs
  of their own; a phone layout per look (a phone gets the style only).
- A landscape phone layout (today a sideways phone is asked to turn upright).
- **A seat of your choice at a table with friends.** The host and the first
  friend to join are seated as opponents; partners have to arrange it by who
  joins when.
- **What a call would mean, on a touch screen.** The auction picker explains a
  call when it is pointed at; a tap makes the call, so a phone never sees it.
- A hand of seventeen (Black Maria) takes two rows on an iPad on its side; a
  desktop fits it in one.
- **Pinochle:** your own meld is not marked in your hand at the showing; a
  remote table says "waiting for the others to pass" where a local one names
  the seat; on a short laptop screen the bid-and-meld panel pushes the auction
  ledger below the fold.
- When the viewer is dummy the dock shows two fans and the felt gets short
  (on an iPad in the Theatre look the trick's cards reach their smallest size).
- The daily board's field takes 15 to 25 seconds to play its nine tables on a
  phone, behind the result card.
- Sounds.
- Scripted teaching hands for the Learn level.
- Per-match wins in the tournament harness's summary (it reports per hand).

## Platform

- **The rules text still rides in both workers.** Every game's `rulesText`
  (about 3 KB gzipped in all) is bundled where only the Rules tab reads it;
  moving it out of `GameDef` would give the worker budgets that room back.
- **Five or more seats**, and player-count options for Oh Hell and Wizard:
  Phase 2 of [`docs/N_SEAT_PLAN.md`](./docs/N_SEAT_PLAN.md). Three-player
  games already work on an empty fourth chair.
- **Retire the bench's single-seed mode.** `npm run bench` without `--seeds`
  still compares against the Stage 1 artifact's numbers with hand-kept
  offsets; the multi-seed gate replaced it for everything but the advisory PR
  job.
- **Drop `typescript` 6** once typescript-eslint supports TypeScript 7.
- **The Arena's `--baseline-ref` for Bridge** runs too fast to be exercising
  the bidder (most likely the baseline's Bridge bot kit is never installed);
  until that is fixed, Bridge bidder A/Bs go through
  `bench/bridge-dd-eval.ts --baseline`.
