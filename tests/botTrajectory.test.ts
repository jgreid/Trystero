// Golden fixed-seed trajectories for the bot drivers (V3_HARDENING_PLAN C3,
// C4). Every hash below was recorded BEFORE the Tactician's bid table was
// keyed on the deck (C3) and before the five move drivers were folded into
// one `chooseMoveForPhase` (C4): both are refactors, so every driver must
// make exactly the moves, and draw exactly the random numbers, it made
// before. A change that moves a hash changes bot behaviour — re-record only
// on purpose, and say why in the CHANGELOG.
//
// Re-recorded on purpose: the eight Spades rows on 2026-09-30, when the
// Tactician became partner-aware in games that declare `partnerships`
// (ROADMAP 5: team-aware bids and nil, covering partner's nil, ducking bags
// once the contract is made). Every other row, Bridge included, is unchanged.
// Added 2026-09-30: the eleven Euchre rows (ROADMAP 6); the card-ranking seam
// that shipped with them moved no existing row.
// Re-recorded on purpose 2026-12-04: every `tournament …` row, when the
// in-app tournament moved onto the shared runner (src/sim/runner.ts) and began
// dealing hands in real match order (dealer rotating, hand number advancing)
// with the runner's standard RNG pool. Every fixtures, UI-loop and LocalClient
// row is unchanged.
// Re-recorded on purpose 2026-12-04: the eight Euchre rows whose Tacticians
// call trump, when the order-up thresholds came to depend on the seat (the
// dealer counts the turned card; partner and opponents do not). No other row
// moved.
// Re-recorded on purpose 2026-12-04: the four `fixtures bridgeImps` and four
// `tournament bridgeImps` rows,
// when Duplicate Bridge (IMPs) became a fixed-length match in boards scored against an
// other table (matchLength 'hands'): matches now end on a board count, not a
// score. The other table draws from its own seeded pool, so no other row moved.
// Re-recorded on purpose 2026-12-05: the same eight bridgeImps rows, when a
// board came to be cross-IMPed against a field of nine other tables instead of
// one (referenceTable.fieldSize). The moves at the table are unchanged; the
// hand scores (in tenths now) are not. No other row moved.
// Re-recorded on purpose 2026-12-05: the seven Sloppy Seconds rows that seat a
// Tactician (the tournament rows play one against every bot), when the
// Sloppy Seconds Tactician began looking one trick ahead and scoring the
// expected end-of-hand standings (bots/ssLookahead.ts). No other row moved.
// Re-recorded on purpose 2026-12-05: the eleven Diminishing Whist rows, when
// its trump came to be turned from the stock instead of being the dealer's
// last card (the dealer won 44.5 % of hands). No other row moved.
// Re-recorded on purpose 2026-12-06: the fourteen bridge / bridgeImps rows
// whose seats run the Bridge bidder (every row but `fixtures bridge random`
// and `saboteur+tactician`), when the bidder stopped underbidding (Rule-of-20
// openings, five-card majors, Losing-Trick Count raises, 1NT invitations,
// second calls in competition, slam tries; bench/bridge-dd-eval.ts). No other
// row moved.
// Re-recorded on purpose 2026-12-07: the Oh Hell and Wizard rows, when both
// became a series of hands of changing size (hand 1 is ten cards in Oh Hell,
// one in Wizard) and Oh Hell took the standard scoring.
//
// Re-recorded on purpose 2026-12-07: `fixtures whist forecaster` and the new
// whist rows, when Whist became the partnership game; the old rows moved to
// cutthroatWhist unchanged.
//
// Re-recorded on purpose 2026-12-06 (later): the fifteen bridge / bridgeImps
// rows whose seats run the Bridge bidder, when it learned agreed-suit Blackwood,
// Jacoby 2NT, splinters, the slam check, opener's second suits and jump
// shifts, five-card overcalls, weak jump and 1NT overcalls, negative doubles
// and balancing. No other row moved.
// Re-recorded on purpose 2026-12-11: `fixtures whist forecaster`, when the
// Forecaster's card choice came to be anchored on the Tactician's card (it
// leaves it only for a card better by more than the sampling explains). No
// other row moved.
// Re-recorded on purpose 2026-12-11 (later): the seven Hearts rows that seat a
// Tactician (three `fixtures`, four `tournament`), when the Tactician began to
// stop a seat that is shooting the moon and to finish a moon of its own
// (bots/moon.ts). No other row moved.

// Re-recorded on purpose 2026-12-12: five Hearts rows that seat a Tactician
// (fixtures tactician, saboteur+tactician and specialist; tournament random
// and saboteur, which play one), when a defender against a seat alone on the
// points began keeping a card in every suit instead of throwing its highest
// harmless card (bots/moon.ts `spareCard`). No other row moved.
// Re-recorded on purpose 2026-12-13: the 4 `tournament bidWhist` rows, when the
// Bid Whist bidder came to read the match scores (goOut / block / ruin in
// bots/bidWhistBot.ts): from the second hand of a match a side near the
// target, or facing one, bids differently. No other row moved.
// Re-recorded on purpose 2026-12-13: five `tournament` bridge / bridgeImps
// rows (bridge specialist and tactician; bridgeImps random, specialist and
// tactician), when the Bridge bidder learned its replies to the opponents'
// bidding (free bids, negative doubles to the three level, bids over
// interference with 1NT, the opener's calls in competition) and stopped
// passing a forcing bid (bench/bridge-bid-audit.ts). No other row moved.
// Added 2026-12-14: the eleven Skat rows; the seams that shipped with it (a
// pairless auction, the declarer's game step) moved no existing row.
// `fixtures skat random` was recorded again the same day, when a Null that
// takes a trick began to end there (`GameDef.settledInPlay`): the Random bot
// plays one, the hand is shorter, and no other row moved.
// Re-recorded on purpose 2026-12-17: the nineteen Oh Hell, Contract Whist and Wizard rows that seat a
// Tactician, when it began to duck once its own bid is made, and to bid a trick for every five or six
// cards held in Wizard (Maxwell's Demon). No other row moved.
// Re-recorded on purpose 2026-12-17: the Euchre rows whose seats call trump, when a maker came to be able
// to go alone (the Tactician does with the right bower and three trumps and an ace's worth). No other row moved.
// Added 2026-12-18: the eleven Under the Rose rows (sealed bids, open hands,
// the call). The seams that shipped with it moved no existing row.
// Re-recorded on purpose 2026-12-24: eight Under the Rose rows, when each seat came to turn one card face
// down before the bidding and the bots to read a table with cards they cannot see. No other row moved.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GAMES } from '../src/games/index.js';
import { BOTS, forecasterBot, randomBot, saboteurBot, specialistBot, tacticianBot } from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';
import { ohHell } from '../src/games/index.js';
import { InProcessServer, LocalClient } from '../src/server/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { runTournamentSync } from '../src/ui/data/tournament.js';
import { runBotRequest } from '../src/ui/workers/botProtocol.js';
import { budget, nextMove, playHand } from './fixtures.js';

/** FNV-1a over a JSON rendering: a short, stable fingerprint of a trajectory. */
function fingerprint(value: unknown): string {
  const s = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const terminal = (s: HandState) => ({
  tricks: s.completedTricks.map((t) => [t.winner, t.plays.map((p) => p.card.id)]),
  bids: s.bids,
  scores: s.phase.kind === 'scoring' ? s.phase.result.handScores : null,
});

const MIXES: readonly [string, readonly BotStrategy[]][] = [
  ['tactician', [tacticianBot, tacticianBot, tacticianBot, tacticianBot]],
  ['random', [randomBot, randomBot, randomBot, randomBot]],
  ['saboteur+tactician', [saboteurBot, tacticianBot, tacticianBot, tacticianBot]],
  ['specialist', [specialistBot, specialistBot, specialistBot, specialistBot]],
];

/** Whose decision it is (for the in-thread UI driver). */
function actor(def: GameDef, state: HandState): SeatIndex {
  switch (state.phase.kind) {
    case 'bidding':
      return state.phase.bidder;
    case 'auction':
      return state.phase.toCall;
    case 'trumpSelection':
    case 'briefing':
      return state.phase.toAct;
    case 'passing':
      return state.phase.pass.selections.findIndex((x) => x === null) as SeatIndex;
    case 'playing':
      return state.phase.currentPlayer;
    default:
      throw new Error('scoring');
  }
}

/** The local UI's driver (useMatch → runBotRequest), one seat stream each. */
function playWithUiDriver(def: GameDef, strategyId: string, seed: number): HandState {
  let state = dealHand(def, makeMatch(def), mulberry32(seed));
  const rngs = [0, 1, 2, 3].map((i) => mulberry32(seed + 1000 + i).state());
  for (let n = 0; n < 1500 && state.phase.kind !== 'scoring'; n++) {
    const seat = actor(def, state);
    const reply = runBotRequest({ id: 0, strategyId, defId: def.id, state, seat, rngState: rngs[seat]! });
    if (!reply.ok || !reply.move) throw new Error(`ui driver: ${reply.ok ? 'no move' : reply.error}`);
    rngs[seat] = reply.rngState;
    state = applyMove(def, state, reply.move);
  }
  return state;
}

function trajectories(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of Object.values(GAMES)) {
    for (const [name, bots] of MIXES) {
      out[`fixtures ${def.id} ${name}`] = fingerprint([11, 12].map((seed) => terminal(playHand(def, bots, seed))));
    }
    for (const seat of ['tactician', 'random', 'saboteur', 'specialist'] as const) {
      const results = runTournamentSync({ def, seats: [seat, 'tactician', 'tactician', 'tactician'], target: 2, seed: 21 });
      out[`tournament ${def.id} ${seat}`] = fingerprint(results);
    }
    for (const strategyId of ['tactician', 'random', 'saboteur']) {
      out[`ui ${def.id} ${strategyId}`] = fingerprint(terminal(playWithUiDriver(def, strategyId, 31)));
    }
  }
  out['fixtures whist forecaster'] = fingerprint(terminal(playHand(GAMES.whist!, forecasterBot, 5)));
  return out;
}

const GOLDEN: Record<string, string> = {
  'fixtures sloppySeconds tactician': '5c4c5e2d',
  'fixtures sloppySeconds random': '4290c924',
  'fixtures sloppySeconds saboteur+tactician': 'cefd435a',
  'fixtures sloppySeconds specialist': 'd9672a40',
  'tournament sloppySeconds tactician': '53422115',
  'tournament sloppySeconds random': 'e43bfcbe',
  'tournament sloppySeconds saboteur': '94719117',
  'tournament sloppySeconds specialist': '2f3bdf4b',
  'ui sloppySeconds tactician': '2144c048',
  'ui sloppySeconds random': '601dc8fe',
  'ui sloppySeconds saboteur': '8ffb9fd3',
  'fixtures cutthroatWhist tactician': '4e9409c2',
  'fixtures cutthroatWhist random': 'd15d9f2e',
  'fixtures cutthroatWhist saboteur+tactician': '71fc14e0',
  'fixtures cutthroatWhist specialist': '4e9409c2',
  'tournament cutthroatWhist tactician': '7f1c2be2',
  'tournament cutthroatWhist random': 'ab3e684e',
  'tournament cutthroatWhist saboteur': '9260d569',
  'tournament cutthroatWhist specialist': '7f1c2be2',
  'ui cutthroatWhist tactician': '12c0e72e',
  'ui cutthroatWhist random': '7ed31312',
  'ui cutthroatWhist saboteur': '940bcd8f',
  'fixtures ohHell tactician': 'd31e79b1',
  'fixtures ohHell random': '0dd9f0f9',
  'fixtures ohHell saboteur+tactician': 'bd6364ea',
  'fixtures ohHell specialist': 'd31e79b1',
  'tournament ohHell tactician': '725e2a9b',
  'tournament ohHell random': 'ac755969',
  'tournament ohHell saboteur': 'e6628788',
  'tournament ohHell specialist': '725e2a9b',
  'ui ohHell tactician': '4f5a7da2',
  'ui ohHell random': '075b029e',
  'ui ohHell saboteur': 'a1189caa',
  'fixtures hearts tactician': 'db58e87b',
  'fixtures hearts random': '67b71c7b',
  'fixtures hearts saboteur+tactician': '2f269034',
  'fixtures hearts specialist': 'db58e87b',
  'tournament hearts tactician': '6ccace15',
  'tournament hearts random': '4970ba94',
  'tournament hearts saboteur': '5b355291',
  'tournament hearts specialist': '6ccace15',
  'ui hearts tactician': 'b37ba17f',
  'ui hearts random': '5fec520d',
  'ui hearts saboteur': '0256043b',
  'fixtures wizard tactician': '31abffec',
  'fixtures wizard random': 'ce3b15ac',
  'fixtures wizard saboteur+tactician': '90c91489',
  'fixtures wizard specialist': '31abffec',
  'tournament wizard tactician': '42ffb9ee',
  'tournament wizard random': '42ffb9ee',
  'tournament wizard saboteur': 'cde8fd36',
  'tournament wizard specialist': '42ffb9ee',
  'ui wizard tactician': 'bd8b2fa4',
  'ui wizard random': '3a7c28da',
  'ui wizard saboteur': '3a7c28da',
  'fixtures diminishingWhist tactician': 'db15ed37',
  'fixtures diminishingWhist random': 'be445f19',
  'fixtures diminishingWhist saboteur+tactician': 'b07610d9',
  'fixtures diminishingWhist specialist': 'db15ed37',
  'tournament diminishingWhist tactician': 'ed75c84f',
  'tournament diminishingWhist random': 'daecf4cd',
  'tournament diminishingWhist saboteur': '46257d91',
  'tournament diminishingWhist specialist': 'ed75c84f',
  'ui diminishingWhist tactician': 'f9d3b62c',
  'ui diminishingWhist random': 'c1004510',
  'ui diminishingWhist saboteur': 'a9ec17c3',
  'fixtures spades tactician': '48a7b801',
  'fixtures spades random': 'c8dcce8c',
  'fixtures spades saboteur+tactician': '4155ce25',
  'fixtures spades specialist': '48a7b801',
  'tournament spades tactician': 'f5a497b2',
  'tournament spades random': '5fd2ecce',
  'tournament spades saboteur': 'a9996916',
  'tournament spades specialist': 'f5a497b2',
  'ui spades tactician': 'f4bf4ab7',
  'ui spades random': '84d03d07',
  'ui spades saboteur': '80d6a9a5',
  'fixtures bridge tactician': 'bfb9d3f9',
  'fixtures bridge random': 'c6f5fb9f',
  'fixtures bridge saboteur+tactician': 'c45087f3',
  'fixtures bridge specialist': 'bfb9d3f9',
  'tournament bridge tactician': 'afea562a',
  'tournament bridge random': '84367982',
  'tournament bridge saboteur': '7d10a9f2',
  'tournament bridge specialist': 'afea562a',
  'ui bridge tactician': '3afde96b',
  'ui bridge random': '7ced5ea1',
  'ui bridge saboteur': '21e53f52',
  'fixtures bridgeImps tactician': '819809c9',
  'fixtures bridgeImps random': '20c8165f',
  'fixtures bridgeImps saboteur+tactician': 'a40a1bc3',
  'fixtures bridgeImps specialist': '819809c9',
  'tournament bridgeImps tactician': 'b53cfbe2',
  'tournament bridgeImps random': 'ed95aabe',
  'tournament bridgeImps saboteur': '811d13e0',
  'tournament bridgeImps specialist': 'b53cfbe2',
  'ui bridgeImps tactician': '8d948973',
  'ui bridgeImps random': 'e4345c0f',
  'ui bridgeImps saboteur': 'a6350340',
  'fixtures whist forecaster': 'e1da30ea',
  // Whist as the classic partnership game, recorded 2026-12-07 when its
  // default changed (canonical-rules review). The cutthroatWhist rows above
  // are the old whist rows, hash for hash: the old game plays exactly as before.
  'fixtures whist random': '481918a0',
  'fixtures whist saboteur+tactician': '2a8be048',
  'fixtures whist specialist': 'fd9ccaca',
  'fixtures whist tactician': 'fd9ccaca',
  'tournament whist random': '53cac442',
  'tournament whist saboteur': '1894c162',
  'tournament whist specialist': 'c8a6a7c2',
  'tournament whist tactician': 'c8a6a7c2',
  'ui whist random': '953378ab',
  'ui whist saboteur': '40de4d60',
  'ui whist tactician': 'e9a1697f',
  // Euchre (ROADMAP 6), recorded 2026-09-30 when the game shipped. The four
  // tournament rows coincide because the runner records only scores and
  // winners, and this seed's two-hand match to 2 pays the same team the same
  // points whoever sits in seat 0.
  'fixtures euchre tactician': 'ea777fc4',
  'fixtures euchre random': '81300709',
  'fixtures euchre saboteur+tactician': '546365d1',
  'fixtures euchre specialist': 'ea777fc4',
  'tournament euchre tactician': 'c8a6a7c2',
  'tournament euchre random': 'b109baea',
  'tournament euchre saboteur': 'c8a6a7c2',
  'tournament euchre specialist': 'c8a6a7c2',
  'ui euchre tactician': '3e5e378f',
  'ui euchre random': '7ea852c5',
  'ui euchre saboteur': '41a40b0d',
  // Knockout Whist (W6), recorded 2026-12-04 when the game shipped; every row
  // above was unchanged by the seats-in-play engine seam it needed.
  'fixtures knockoutWhist tactician': 'db15ed37',
  'fixtures knockoutWhist random': 'be445f19',
  'fixtures knockoutWhist saboteur+tactician': 'b07610d9',
  'fixtures knockoutWhist specialist': 'db15ed37',
  'tournament knockoutWhist tactician': 'ed75c84f',
  'tournament knockoutWhist random': 'ed3cbf23',
  'tournament knockoutWhist saboteur': 'ed3cbf23',
  'tournament knockoutWhist specialist': 'ed75c84f',
  'ui knockoutWhist tactician': 'f9d3b62c',
  'ui knockoutWhist random': 'c1004510',
  'ui knockoutWhist saboteur': 'a9ec17c3',
  // Ninety-Nine, recorded 2026-12-05 when the game shipped; every row above
  // was unchanged by the three-seat and bid-by-discard engine seams it needed.
  'fixtures ninetyNine tactician': 'c89724d8',
  'fixtures ninetyNine random': 'ce7d445a',
  'fixtures ninetyNine saboteur+tactician': 'af0ae819',
  'fixtures ninetyNine specialist': 'c89724d8',
  'tournament ninetyNine tactician': '19efacc3',
  'tournament ninetyNine random': '2810395d',
  'tournament ninetyNine saboteur': '789afd50',
  'tournament ninetyNine specialist': '19efacc3',
  'ui ninetyNine tactician': '05d63c63',
  'ui ninetyNine random': 'e4f11de4',
  'ui ninetyNine saboteur': '4811ce68',
  // Five Hundred, recorded 2026-12-05 when the game shipped; every row above
  // was unchanged by its engine seams (the joker, the kitty, the 6–10 auction)
  // and by void inference reading the effective suit.
  'fixtures fiveHundred tactician': '7b17cd22',
  'fixtures fiveHundred random': '25dfc7fd',
  'fixtures fiveHundred saboteur+tactician': '2371ecfd',
  'fixtures fiveHundred specialist': '7b17cd22',
  'tournament fiveHundred tactician': '5b250200',
  'tournament fiveHundred random': '6b761e5e',
  'tournament fiveHundred saboteur': '6b761e5e',
  'tournament fiveHundred specialist': '5b250200',
  'ui fiveHundred tactician': '559d898d',
  'ui fiveHundred random': 'd63f2f1b',
  'ui fiveHundred saboteur': '6a9ef8b5',
  // Black Maria, recorded 2026-12-07 when the game shipped; every row above
  // was unchanged by its engine seams (a pass that steps over the empty chair,
  // house rules on the hand, winners among the playing seats only).
  'fixtures blackMaria random': 'c95475e7',
  'fixtures blackMaria saboteur+tactician': '758e3e3b',
  'fixtures blackMaria specialist': '80b8a6af',
  'fixtures blackMaria tactician': '80b8a6af',
  'tournament blackMaria random': '7fe900dc',
  'tournament blackMaria saboteur': 'f6742f1c',
  'tournament blackMaria specialist': 'afd4d476',
  'tournament blackMaria tactician': 'afd4d476',
  'ui blackMaria random': '7e858c2e',
  'ui blackMaria saboteur': 'b812fb9a',
  'ui blackMaria tactician': 'e4fabc4e',
  // Romanian Whist and Contract Whist, recorded 2026-12-07 when the games
  // shipped. Romanian Whist's first hand is one card each, so drivers that
  // differ only in card play coincide on it.
  'fixtures contractWhist random': '14785550',
  'fixtures contractWhist saboteur+tactician': 'c4759fdd',
  'fixtures contractWhist specialist': 'ad9b31f7',
  'fixtures contractWhist tactician': 'ad9b31f7',
  'fixtures romanianWhist random': '4daa60f7',
  'fixtures romanianWhist saboteur+tactician': 'c69c5c14',
  'fixtures romanianWhist specialist': 'c69c5c14',
  'fixtures romanianWhist tactician': 'c69c5c14',
  'tournament contractWhist random': '02ad9240',
  'tournament contractWhist saboteur': '44d8f213',
  'tournament contractWhist specialist': '51867f7f',
  'tournament contractWhist tactician': '51867f7f',
  'tournament romanianWhist random': '4997c87f',
  'tournament romanianWhist saboteur': '4997c87f',
  'tournament romanianWhist specialist': '2c0cfb18',
  'tournament romanianWhist tactician': '2c0cfb18',
  'ui contractWhist random': '246c97ff',
  'ui contractWhist saboteur': '5c914a37',
  'ui contractWhist tactician': '6e1c1d36',
  'ui romanianWhist random': '253b0aa2',
  'ui romanianWhist saboteur': '253b0aa2',
  'ui romanianWhist tactician': '1e11e501',
  // Pitch (2026-12-07).
  'fixtures pitch tactician': 'af6be21c',
  'fixtures pitch random': '456d5bdc',
  'fixtures pitch saboteur+tactician': '2bf32c3e',
  'fixtures pitch specialist': 'af6be21c',
  'tournament pitch tactician': 'dfa2d56a',
  'tournament pitch random': '894ae600',
  'tournament pitch saboteur': '894ae600',
  'tournament pitch specialist': 'dfa2d56a',
  'ui pitch tactician': '4cc0dbe4',
  'ui pitch random': '088d632d',
  'ui pitch saboteur': '85f17709',
  // Bid Whist (2026-12-07).
  'fixtures bidWhist tactician': '714c7b30',
  'fixtures bidWhist random': '45972bc0',
  'fixtures bidWhist saboteur+tactician': '2022cebb',
  'fixtures bidWhist specialist': '714c7b30',
  'tournament bidWhist tactician': 'ca8f48e8',
  'tournament bidWhist random': 'e0cb66a8',
  'tournament bidWhist saboteur': '0d80f148',
  'tournament bidWhist specialist': 'ca8f48e8',
  'ui bidWhist tactician': '2a10dc71',
  'ui bidWhist random': '6004f100',
  'ui bidWhist saboteur': 'd4da8328',
  // Pinochle (2026-12-09).
  'fixtures pinochle tactician': 'bab2e970',
  'fixtures pinochle random': '6f0a015a',
  'fixtures pinochle saboteur+tactician': '1fd09acd',
  'fixtures pinochle specialist': 'bab2e970',
  'tournament pinochle tactician': 'fcc456e6',
  'tournament pinochle random': '42c4f416',
  'tournament pinochle saboteur': 'b9d56da4',
  'tournament pinochle specialist': 'fcc456e6',
  'ui pinochle tactician': '1acc3aa6',
  'ui pinochle random': 'ed2d5914',
  'ui pinochle saboteur': '83d1aad8',
  // Rook (2026-12-14).
  'fixtures rook tactician': 'b0ee91ba',
  'fixtures rook random': '3b504157',
  'fixtures rook saboteur+tactician': '31efc9c7',
  'fixtures rook specialist': 'b0ee91ba',
  'tournament rook tactician': 'ce4717bc',
  'tournament rook random': '07ab8b84',
  'tournament rook saboteur': 'b064aab0',
  'tournament rook specialist': 'ce4717bc',
  'ui rook tactician': '6d95533d',
  'ui rook random': 'c6ec8366',
  'ui rook saboteur': 'd97849d1',
  'fixtures skat random': '2d221274',
  'fixtures skat saboteur+tactician': '4b200670',
  'fixtures skat specialist': 'aeff13a6',
  'fixtures skat tactician': 'aeff13a6',
  'tournament skat random': '5dcb395d',
  'tournament skat saboteur': '5dcb395d',
  'tournament skat specialist': '5dcb395d',
  'tournament skat tactician': '5dcb395d',
  'ui skat random': '8044499c',
  'ui skat saboteur': 'b633cca1',
  'ui skat tactician': 'e1ed323b',
  // The Muted Horn (2026-12-14): the Tactician plays its orders' rules; the saboteur and the specialist claim by the driver's default.
  'fixtures mutedHorn random': '62a389f5',
  'fixtures mutedHorn saboteur+tactician': '4916c5d5',
  'fixtures mutedHorn specialist': 'a5156300',
  'fixtures mutedHorn tactician': 'a5156300',
  'tournament mutedHorn random': '6478e3d0',
  'tournament mutedHorn saboteur': '6478e3d0',
  'tournament mutedHorn specialist': '6478e3d0',
  'tournament mutedHorn tactician': '6478e3d0',
  'ui mutedHorn random': '91c8f20a',
  'ui mutedHorn saboteur': 'b7765a84',
  'ui mutedHorn tactician': 'cfa005f7',
  'fixtures underTheRose random': '08f0dbcd',
  'fixtures underTheRose saboteur+tactician': '3a3ae82b',
  'fixtures underTheRose specialist': '33524c5b',
  'fixtures underTheRose tactician': 'c524d044',
  'tournament underTheRose random': '1898d8d1',
  'tournament underTheRose saboteur': '947d7718',
  'tournament underTheRose specialist': '88f89e85',
  'tournament underTheRose tactician': '538b4a55',
  'ui underTheRose random': '0849e83a',
  'ui underTheRose saboteur': 'b18a2c40',
  'ui underTheRose tactician': '27071b38',
};

// ─── Every driver gives a bid-less bot the same hook-aware default (C4) ─────

/** Seat 1 bids the whole hand, seats 2–3 bid 0: the hook forbids the dealer's 0. */
const firstMax: BotStrategy = {
  id: 'firstMax',
  name: 'First max',
  chooseCard: tacticianBot.chooseCard,
  chooseBid: ({ state, seat }) => (state.bids.every((b) => b === null) ? state.hands[seat].length : 0),
};
/** Knows how to play, not how to bid. */
const bidless: BotStrategy = { id: 'bidless', name: 'Bidless', chooseCard: tacticianBot.chooseCard };
const DEALER_BIDS_LAST = [bidless, firstMax, firstMax, firstMax];

/** Oh Hell hand 1 through its auction; seat 0 deals (so it bids last). */
function bidsVia(next: (state: HandState) => Move): readonly (number | null)[] {
  let state = dealHand(ohHell, makeMatch(ohHell), mulberry32(1));
  expect(state.dealer).toBe(0);
  while (state.phase.kind === 'bidding') state = applyMove(ohHell, state, next(state));
  return state.bids;
}

describe('a bot without chooseBid, on the Oh Hell dealer seat, bids 1 in every driver (C4)', () => {
  const registry = BOTS as Record<string, BotStrategy>;
  beforeAll(() => {
    registry['bidless'] = bidless;
    registry['firstMax'] = firstMax;
  });
  afterAll(() => {
    delete registry['bidless'];
    delete registry['firstMax'];
  });

  it('the test fixtures', () => {
    expect(bidsVia((s) => nextMove(ohHell, DEALER_BIDS_LAST, s, 3))).toEqual([1, 10, 0, 0]);
  });

  it('the local UI loop (useMatch → runBotRequest, in-thread or in the worker)', () => {
    expect(
      bidsVia((s) => {
        const seat = actor(ohHell, s);
        const r = runBotRequest({ id: 0, strategyId: DEALER_BIDS_LAST[seat]!.id, defId: 'ohHell', state: s, seat, rngState: 1 });
        if (!r.ok || !r.move) throw new Error('no move');
        return r.move;
      }),
    ).toEqual([1, 10, 0, 0]);
  });

  it('the tournament runner (a bare 0 used to be rejected by the engine here)', () => {
    const seats = ['bidless', 'firstMax', 'firstMax', 'firstMax'] as unknown as Parameters<typeof runTournamentSync>[0]['seats'];
    expect(() => runTournamentSync({ def: ohHell, seats, target: 1, seed: 1 })).not.toThrow();
  });

  it('LocalClient over the wire', async () => {
    const server = new InProcessServer({ def: ohHell, rng: mulberry32(1) });
    // The server picks the first dealer, so each seat's bot has no chooseBid
    // exactly when its seat deals (read at decision time, after the deal).
    // (A getter the strict optional-property types can't express: cast.)
    const botFor = (playerId: string): BotStrategy =>
      ({
        id: 'seatAware',
        name: 'Seat-aware',
        chooseCard: tacticianBot.chooseCard,
        get chooseBid() {
          return server.snapshot().hand?.dealer === server.seatOf(playerId) ? undefined : firstMax.chooseBid;
        },
      }) as unknown as BotStrategy;
    for (let i = 0; i < 4; i++) {
      const c = new LocalClient({ playerId: `p${i}`, bot: botFor(`p${i}`), send: (m) => server.handle(m), rng: mulberry32(i), def: ohHell });
      server.connect(`p${i}`, (m) => c.receive(m));
      c.join();
    }
    await vi.waitFor(() => {
      expect(server.snapshot().hand?.bids.every((b) => b !== null)).toBe(true);
    });
    const hand = server.snapshot().hand!;
    // The dealer bid last, into a forbidden 0: the shared default bid 1.
    expect(hand.bids[hand.dealer]).toBe(1);
    expect(hand.bids.reduce((a, b) => a! + b!, 0)).toBe(11);
  });
});

describe('bot driver trajectories are unchanged (C3 / C4)', () => {
  it('every game × bot mix × driver plays the recorded moves', () => {
    expect(trajectories()).toEqual(GOLDEN);
    // 5 s plain; under coverage 21 s on a quick CI runner and past the default 30 s on a slow one.
  }, budget(30_000));
});
