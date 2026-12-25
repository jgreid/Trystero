// The goal bar's words (the 3.1 redesign, step 2): one line that answers "what am
// I trying to do, whose move is it, and how am I doing" for the hand on the
// table, plus the single number each seat shows. Pure; reads only public
// state (contract, bids, tricks won, cards won, trump), so the same line is
// right for a local table and for a remote view.
//
// This is UI copy, so it lives in src/ui and may know each game by id; the
// engine, wire and server never do. Player-facing rule wording stays in each
// game's entry in `games/rulesText.ts` and the `gameCopy` concepts.

import type { GameId } from './gameCatalog.js';
import { handNoun } from './handNoun.js';
import { callLabel } from './auctionLedger.js';
import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { challengePays, contractTricks, controllerOf, playingSeats, teamOf } from '../../core/types.js';
import { PITCH_PARTNERS, SMUDGE, pitchBidLabel, pitchPoints } from '../../modules/pitch.js';
import { TRICK_POINTS, sideMeld, trickPoints } from '../../modules/pinochle.js';
import { MAX_BID as ROOK_TOTAL, countersIn, rookPoints } from '../../modules/rook.js';
import { skatPointsIn, skatRace, skatUndertaking } from '../../modules/skat.js';
import { declarationName } from '../../modules/declaration.js';

/** Skat: the declarer needs 61 of the 120 card points (90 with schneider announced); the defenders beat it with the rest and one. */
const SKAT_TO_WIN = 61;
const SKAT_POINTS = 120;
import { penaltySpadesOut, penaltyStats } from './penalties.js';
import { orderWords, ordersMet, ordersOf } from './coop.js';

const SUIT_GLYPH: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const STRAIN_GLYPH: Readonly<Record<string, string>> = { ...SUIT_GLYPH, notrump: 'NT' };

export interface GoalLine {
  /** What this hand is about, from the viewer's side: "1NT by you · need 7". */
  readonly title: string;
  /** Short supporting facts: trump, what's broken, vulnerability. */
  readonly details: readonly string[];
  /** Tricks toward a target, drawn as pips; null when the hand has none. */
  readonly progress: { readonly have: number; readonly need: number } | null;
  /** Whose move, in words ("Your turn", "Play from dummy", "Stencil to bid"); null between moves. */
  readonly turn: string | null;
  /** The viewer is the one who must act. */
  readonly yourTurn: boolean;
  /**
   * 3.1 redesign "moments": the hand's outcome is settled mid-play — "Made it", "Set!",
   * "Exactly" — shown the moment the deciding trick lands, not at the summary.
   * `good` is from the viewer's side. Null until then.
   */
  readonly moment?: { readonly text: string; readonly good: boolean } | null;
}

export interface GoalInput {
  readonly gameId: GameId;
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly tricksWon: readonly [number, number, number, number];
  /** Seats whose bid is hidden from the viewer (Ninety-Nine's secret bids). */
  readonly hiddenBid?: (seat: SeatIndex) => boolean;
  /** The match so far, for the race to the target near the end (3.1 redesign "moments"). */
  readonly match?: { readonly scores: readonly number[]; readonly target: number };
  /**
   * Memory aids (the Beginner level): say which penalty cards are still out.
   * Played cards are not open information, so every other level leaves it to the player.
   */
  readonly aids?: boolean;
}

/** How close to the target the leader must be before the race shows (a quarter of the way out). */
const RACE_FROM = 0.75;

/**
 * The race to the target, once the match is close: "You need 42 · Ann needs
 * 18" (first to the target), "Ends at 100 · Bo has 88" (Hearts-style, low
 * wins), "2 boards left" (a match of so many hands). Null early on, and for a
 * match with no target (Knockout Whist).
 */
export function raceLine(input: GoalInput): string | null {
  const { def, hand, viewerSeat, playerNames, match } = input;
  if (!match || match.target <= 0 || def.targetScorePresets.length === 0) return null;
  // A co-operative sitting has no rivals: the table counts the lots it still has to clear.
  if (def.coop) {
    const left = match.target - (match.scores[viewerSeat] ?? 0);
    return match.target > 1 && left > 0 ? `${left} ${left === 1 ? 'lot' : 'lots'} to go` : null;
  }
  if (def.matchLength === 'hands') {
    const left = match.target - hand.handNumber;
    const noun = handNoun(def);
    return left === 0 ? `Last ${noun}` : left > 0 && left <= 3 ? `${left + 1} ${noun}s left` : null;
  }
  const seats = playingSeats(def);
  const partner = partnerOf(def, viewerSeat);
  const rivals = seats.filter((s) => s !== viewerSeat && s !== partner);
  const score = (s: SeatIndex) => match.scores[s] ?? 0;
  const top = Math.max(...seats.map(score));
  if (top < match.target * RACE_FROM) return null;
  if (def.lowScoreWins) {
    const at = seats.find((s) => score(s) === top)!;
    return `Ends at ${match.target} · ${at === viewerSeat ? 'you have' : `${playerNames[at]} has`} ${top}`;
  }
  const best = rivals.reduce((a, b) => (score(b) > score(a) ? b : a), rivals[0]!);
  const mine = Math.max(0, match.target - score(viewerSeat));
  const theirs = Math.max(0, match.target - score(best));
  const rivalName = partner !== null ? `${playerNames[best]}'s side` : playerNames[best];
  // Pitch: a side at the target has not won; it has to make a bid to go out.
  if (input.gameId === 'pitch' && (mine === 0 || theirs === 0)) {
    const part = (n: number, who: string) => (n === 0 ? `${who} can go out on a made bid` : `${who} needs ${n}`);
    return `${part(mine, 'Your side')} · ${part(theirs, rivalName)}`;
  }
  // "to win": the hand's own sentence counts tricks ("need 7 to score"), and this one counts the match.
  return `${partner !== null ? 'Your side needs' : 'You need'} ${mine} to win · ${rivalName} needs ${theirs}`;
}

/** Games where each player bids the exact number of tricks they will take. */
const EXACT_BID: ReadonlySet<GameId> = new Set<GameId>(['ohHell', 'wizard', 'ninetyNine', 'romanianWhist', 'contractWhist', 'underTheRose']);

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Hearts: the points in a seat's won cards (each heart 1, Q♠ 13). */
export function heartsPoints(cards: readonly Card[]): number {
  let p = 0;
  for (const c of cards) {
    if (c.suit === 'hearts') p += 1;
    else if (c.suit === 'spades' && c.rank === 12) p += 13;
  }
  return p;
}

/** The viewer's partner, when the game has fixed partnerships. */
function partnerOf(def: GameDef, seat: SeatIndex): SeatIndex | null {
  const pair = def.partnerships?.find((p) => p[0] === seat || p[1] === seat);
  if (!pair) return null;
  return pair[0] === seat ? pair[1] : pair[0];
}

/** Who must act now (the controller for a Bridge dummy), or null. */
function actor(hand: HandState): { seat: SeatIndex; controller: SeatIndex } | null {
  const p = hand.phase;
  const seat =
    p.kind === 'bidding'
      ? p.bidder
      : p.kind === 'auction'
        ? p.toCall
        : p.kind === 'trumpSelection'
          ? p.toAct
          : p.kind === 'playing'
            ? p.currentPlayer
            : p.kind === 'briefing'
              ? p.toAct
              : null;
  if (seat === null) return null;
  return { seat, controller: p.kind === 'playing' ? controllerOf(hand, seat) : seat };
}

function turnWords(input: GoalInput): { turn: string | null; yourTurn: boolean } {
  const { hand, viewerSeat, playerNames } = input;
  if (hand.phase.kind === 'passing') {
    const mine = hand.phase.pass.selections[viewerSeat] === null;
    const discard = hand.phase.pass.direction === 'discard';
    const hide = hand.phase.pass.direction === 'hide';
    if (mine) return { turn: hide ? 'Turn one card face down' : discard ? 'Your bid: set aside 3 cards' : `Choose ${input.def.passing?.passSize ?? 3} cards to pass`, yourTurn: true };
    if (hide) return { turn: 'Waiting for the others to choose', yourTurn: false };
    // One seat passes at a time (Pinochle's exchange): name it.
    const waiting = hand.hands.map((_, s) => s as SeatIndex).filter((s) => hand.phase.kind === 'passing' && hand.phase.pass.selections[s] === null);
    return { turn: waiting.length === 1 ? `${playerNames[waiting[0]!]} to pass` : 'Waiting for the others to pass', yourTurn: false };
  }
  const a = actor(hand);
  if (a === null) return { turn: null, yourTurn: false };
  if (hand.phase.kind === 'briefing') {
    const claim = hand.phase.step === 'claim';
    if (a.seat === viewerSeat) return { turn: claim ? 'Take an order' : 'Your postcard', yourTurn: true };
    return { turn: `${playerNames[a.seat]} ${claim ? 'to take an order' : 'may send a postcard'}`, yourTurn: false };
  }
  const verb =
    hand.phase.kind === 'bidding' || hand.phase.kind === 'auction'
      ? 'bid'
      : hand.phase.kind === 'trumpSelection'
        ? // Euchre's dealer and Five Hundred's declarer discard in this phase too.
          hand.phase.awaitingDiscard
          ? 'discard'
          : 'choose'
        : 'play';
  if (a.controller === viewerSeat) {
    if (a.seat !== viewerSeat) return { turn: 'Your turn: play from dummy', yourTurn: true };
    const words = { bid: 'Your bid', choose: 'Your call', discard: 'Your discard', play: 'Your turn' } as const;
    return { turn: words[verb], yourTurn: true };
  }
  return { turn: `${playerNames[a.controller]} to ${verb}`, yourTurn: false };
}

const trumpDetail = (hand: HandState): string | null =>
  hand.trump.suit && SUIT_GLYPH[hand.trump.suit] ? `Trump ${SUIT_GLYPH[hand.trump.suit]}` : null;

/** The goal bar's line for the hand on the table. */
export function goalLine(input: GoalInput): GoalLine {
  const { gameId, def, hand, viewerSeat, playerNames, tricksWon } = input;
  const { turn, yourTurn } = turnWords(input);
  const details: string[] = [];
  const partner = partnerOf(def, viewerSeat);
  const sideTricks = tricksWon[viewerSeat] + (partner !== null ? tricksWon[partner] : 0);
  const bidOf = (s: SeatIndex): number | null => (input.hiddenBid?.(s) ? null : (hand.bids[s] ?? null));
  const nameOf = (s: SeatIndex): string => (s === viewerSeat ? 'you' : playerNames[s]);
  let title: string;
  let progress: GoalLine['progress'] = null;
  let moment: GoalLine['moment'] = null;

  const contract = hand.contract ?? null;
  if (hand.coop) {
    // Co-operative: the lot, the orders met, and the viewer's own orders.
    const coop = hand.coop;
    const { done, total } = ordersMet(coop);
    const name = def.coop?.brief?.(hand)[0] ?? `Lot ${coop.stage ?? ''}`;
    title = hand.phase.kind === 'briefing' ? name : `${name} · ${done} of ${total} ${total === 1 ? 'order' : 'orders'} met`;
    progress = { have: done, need: total };
    // In play the viewer's orders and the table's are written out over their hand (CoopTable's MyOrders), once.
    if (hand.phase.kind !== 'playing') {
      const mine = ordersOf(coop, viewerSeat).filter((t) => t.status === 'open');
      if (mine.length > 0) details.push(`Yours: ${mine.map(orderWords).join(', ')}`);
      // What the whole table carries (a hand delivery, the small change, a rule for the night) is everybody's to remember.
      const table = coop.tasks.filter((t) => t.owner === null && !t.claimable && t.status === 'open');
      if (table.length > 0) details.push(`The table: ${table.map(orderWords).join(', ')}`);
    }
    if (coop.result === 'won') moment = { text: 'Lot cleared', good: true };
    else if (coop.result === 'lost') moment = { text: 'Lot lost', good: false };
  } else if (contract !== null && gameId === 'pitch') {
    // Pitch: the bid is in points, and they are not settled until the last trick.
    const mine = teamOf(PITCH_PARTNERS, viewerSeat);
    const theirs = mine === 0 ? 1 : 0;
    const bidding = teamOf(PITCH_PARTNERS, contract.declarer) === mine;
    const label = pitchBidLabel(contract.level);
    const by = contract.declarer === viewerSeat ? 'You' : playerNames[contract.declarer];
    const goal =
      contract.level >= SMUDGE
        ? bidding
          ? 'take every trick and all four points'
          : 'take one trick to set it'
        : bidding
          ? `win ${contract.level} of the 4 points`
          : `keep them under ${contract.level} of the 4 points`;
    title = `${by} bid ${label} · ${goal}`;
    const won = pitchPoints(hand);
    const glyph = hand.trump.suit ? SUIT_GLYPH[hand.trump.suit] : undefined;
    details.push(glyph ? `Trump ${glyph}` : 'The first card led names trump');
    if (hand.completedTricks.length > 0) {
      details.push(`Game ${won.gameCount[mine]} to ${won.gameCount[theirs]}`);
      if (won.jack !== null) details.push(won.jack === mine ? 'Your side has the jack' : 'They have the jack');
    }
  } else if (contract !== null && gameId === 'pinochle') {
    // Pinochle: the bid is in points; the meld is on the table, the rest must come from the tricks.
    const bidders = teamOf(def.partnerships!, contract.declarer);
    const mine = teamOf(def.partnerships!, viewerSeat);
    const ours = bidders === mine;
    const name = def.auction?.contractLabel?.(contract) ?? String(contract.level);
    const by = `${name} by ${nameOf(contract.declarer)}`;
    if (!hand.melds) {
      title = hand.trump.suit === null ? `${by} · ${contract.declarer === viewerSeat ? 'name trumps' : 'naming trumps'}` : `${by} · partners exchange four cards`;
    } else {
      const meld = [sideMeld(hand, 0), sideMeld(hand, 1)] as const;
      const pts = trickPoints(hand);
      const need = Math.max(0, contract.level - meld[bidders]);
      const have = pts[bidders];
      const theirs = pts[bidders === 0 ? 1 : 0];
      title = need > TRICK_POINTS ? `${by} · not on the board` : need === 0 ? `${by} · the meld covers it` : `${by} · ${have} of ${need} in tricks`;
      details.push(`Meld: ${ours ? 'yours' : 'theirs'} ${meld[bidders]}, ${ours ? 'theirs' : 'yours'} ${meld[bidders === 0 ? 1 : 0]}`);
      details.push(`${ours ? 'Their' : 'Your'} tricks ${theirs}`);
      if (!ours && theirs === 0 && meld[mine] > 0) details.push('take a point to keep your meld');
      if (have >= need) moment = ours ? { text: 'Made it', good: true } : { text: 'They made it', good: false };
      else if (theirs > TRICK_POINTS - need) moment = ours ? { text: 'Set', good: false } : { text: 'Set it!', good: true };
    }
    const glyph = hand.trump.suit ? SUIT_GLYPH[hand.trump.suit] : undefined;
    if (glyph) details.unshift(`Trump ${glyph}`);
  } else if (contract !== null && gameId === 'rook') {
    // Rook: the bid is in points, counted as the tricks come in; the nest goes with the last one.
    const bidders = teamOf(def.partnerships!, contract.declarer);
    const ours = bidders === teamOf(def.partnerships!, viewerSeat);
    const by = `${def.auction?.contractLabel?.(contract) ?? String(contract.level)} by ${nameOf(contract.declarer)}`;
    if (hand.phase.kind === 'trumpSelection') {
      const mine = contract.declarer === viewerSeat;
      title = hand.phase.awaitingDiscard ? `${by} · ${mine ? 'lay five cards away' : 'taking the nest'}` : `${by} · ${mine ? 'name trumps' : 'naming trumps'}`;
    } else {
      const pts = rookPoints(hand);
      const have = pts[bidders];
      const theirs = pts[bidders === 0 ? 1 : 0];
      title = `${by} · ${ours ? 'you have' : 'they have'} ${have} of ${contract.level}`;
      details.push(`${ours ? 'Their' : 'Your'} side ${theirs}`);
      if (have >= contract.level) moment = ours ? { text: 'Made it', good: true } : { text: 'They made it', good: false };
      else if (theirs > ROOK_TOTAL - contract.level) moment = ours ? { text: 'Set', good: false } : { text: 'Set it!', good: true };
    }
  } else if (contract !== null && gameId === 'skat') {
    // Skat: one against two, for 61 of the 120 card points (a null: for no trick at all).
    const mine = contract.declarer === viewerSeat;
    const d = contract.declared;
    const by = nameOf(contract.declarer);
    if (!d) {
      // With the skat in hand the question is which two cards go back, not yet the game.
      const laying = hand.phase.kind === 'trumpSelection' && hand.phase.awaitingDiscard;
      title = mine ? `You won the bidding at ${contract.level} · ${laying ? 'lay two cards away' : 'name your game'}` : `${by} won the bidding at ${contract.level} and is choosing the game`;
    } else if (d.game === 'null') {
      const name = declarationName(d);
      title = mine ? `${name} · take no trick` : `${name} by ${by} · make them take a trick`;
      if (tricksWon[contract.declarer] > 0) moment = mine ? { text: 'Beaten', good: false } : { text: 'Beaten!', good: true };
    } else {
      const race = skatRace(hand)!;
      // The two cards laid away count for the declarer, who alone knows them.
      const away = mine && hand.kittySeenBy === viewerSeat ? skatPointsIn(hand.kitty ?? []) : 0;
      const name = declarationName(d);
      const aim = skatUndertaking(d);
      // The running count is shown at every level, as Pinochle's and Rook's are: the game is in the play of
      // the cards, and adding up to 120 in one's head kept players from it (it was a Beginner aid until 4.7).
      const counted = true as boolean;
      const need = aim === 'ninety' ? 90 : SKAT_TO_WIN;
      const beat = SKAT_POINTS - need + 1;
      if (aim === 'everyTrick') {
        title = mine ? `${name} · take every trick` : `${name} by ${by} · take one trick to beat it`;
      } else {
        title = mine
          ? counted ? `${name} · you have ${race.declarer + away} of the ${need} you need` : `${name} · take ${need} of the 120 card points`
          : counted ? `${name} by ${by} · your side has ${race.defenders} of the ${beat} that beat it` : `${name} by ${by} · take ${beat} card points between you to beat it`;
      }
      details.push(d.game === 'grand' ? 'Only the jacks are trumps' : `Trumps: ${SUIT_GLYPH[d.game]} and the jacks`);
      if (away > 0 && aim !== 'everyTrick') details.push(`${away} ${away === 1 ? "point" : "points"} laid away`);
      if (!mine && counted && aim !== 'everyTrick') details.push(`${by} has ${race.declarer}`);
      if (aim === 'everyTrick' || !counted) {
        // No verdict before the last card: it would give the count away. (A lost trick ends an every-trick game on the spot.)
      } else if (race.declarer + away >= need) moment = mine ? { text: 'Made it', good: true } : { text: 'They made it', good: false };
      else if (race.defenders >= beat) moment = mine ? { text: 'Set', good: false } : { text: 'Set it!', good: true };
    }
    if (d) details.push(`Bid ${contract.level}`);
    if (contract.doubling !== 'none') details.push(contract.doubling === 'redoubled' ? 'Kontra and Re: scores ×4' : 'Kontra: scores ×2');
  } else if (gameId === 'skat' && hand.phase.kind === 'playing') {
    // Ramsch: nobody bid, and the most card points loses.
    const pts = skatPointsIn(hand.wonCards[viewerSeat] ?? []);
    title = `Ramsch · take the fewest points · you have ${pts}`;
    details.push('Only the jacks are trumps');
  } else if (contract !== null) {
    // Bridge, Duplicate Bridge (IMPs), Five Hundred.
    const { need, toSet } = contractTricks(def, contract);
    const dbl = contract.doubling === 'doubled' ? 'X' : contract.doubling === 'redoubled' ? 'XX' : '';
    const declaring = contract.declarer === viewerSeat || contract.dummy === viewerSeat;
    const declTricks = tricksWon[contract.declarer] + tricksWon[contract.dummy];
    const name = def.auction?.contractLabel?.(contract) ?? `${contract.level}${STRAIN_GLYPH[contract.strain] ?? ''}${dbl}`;
    const defTricks = hand.completedTricks.length - declTricks;
    if (contract.misere) {
      // Five Hundred's misère: the declarer, alone, must take no tricks.
      const word = contract.misere === 'open' ? 'Open misère' : 'Misère';
      const mine = contract.declarer === viewerSeat;
      title = mine
        ? `${word} · take no tricks`
        : `${word} by ${playerNames[contract.declarer]} · ${declaring ? 'they must take no tricks' : 'make them take one'}`;
      if (declTricks > 0) moment = declaring ? { text: 'Beaten', good: false } : { text: 'Beaten!', good: true };
    } else if (declaring) {
      title = `${name} by ${nameOf(contract.declarer)} · need ${need}`;
      progress = { have: declTricks, need };
    } else {
      title = `${name} by ${playerNames[contract.declarer]} · set it with ${toSet}`;
      progress = { have: Math.max(0, defTricks), need: toSet };
    }
    if (contract.misere) {
      // The verdict is set above: a misère is only made when the hand ends.
    } else if (declTricks >= need) moment = declaring ? { text: 'Made it', good: true } : { text: 'They made it', good: false };
    else if (defTricks >= toSet) moment = declaring ? { text: 'Set', good: false } : { text: 'Set it!', good: true };
  } else if (hand.phase.kind === 'auction') {
    // The bid that stands, and who made it: the thing the next call must beat.
    let top = 'no bid yet';
    for (const c of hand.phase.calls) {
      if (c.call.kind === 'bid') top = `${callLabel(c.call, def.auction?.bidLabel).text} by ${playerNames[c.seat]}`;
      else if (c.call.kind !== 'pass') top += c.call.kind === 'double' ? ' · doubled' : ' · redoubled';
    }
    title = `Auction · ${top}`;
  } else if (gameId === 'hearts') {
    const mine = heartsPoints(hand.wonCards[viewerSeat] ?? []);
    title = mine === 0 ? 'Avoid points · you have none' : `Avoid points · you have ${mine}`;
    const queenOut = !hand.wonCards.some((w) => w.some((c) => c.suit === 'spades' && c.rank === 12));
    if (input.aids) details.push(queenOut ? 'Q♠ still out' : 'Q♠ taken');
    details.push(hand.breakStatus.heartsBroken ? 'Hearts broken' : 'Hearts not broken');
  } else if (gameId === 'blackMaria') {
    const mine = penaltyStats(def, hand, viewerSeat).points;
    title = mine === 0 ? 'Avoid points · you have none' : `Avoid points · you have ${mine}`;
    const out = penaltySpadesOut(def, hand);
    if (input.aids) details.push(out.length > 0 ? `${out.join(' ')} still out` : 'The spades are taken');
  } else if (gameId === 'euchre') {
    const maker = hand.maker ?? null;
    if (maker === null) {
      title = 'Order up or pass';
    } else {
      const ours = maker === viewerSeat || maker === partner;
      // A lone hand: the maker's partner sits out, and all five tricks are worth four.
      const alone = hand.seatsInPlay?.[(maker + 2) % 4] === false;
      title = alone
        ? maker === viewerSeat
          ? 'You go alone · take 3, all 5 score 4'
          : ours
            ? `${playerNames[maker]} goes alone · you sit this hand out`
            : `${playerNames[maker]} goes alone · euchre them with 3`
        : ours ? 'Your side made trump · take 3' : `${playerNames[maker]}'s side made trump · euchre them with 3`;
      progress = { have: sideTricks, need: 3 };
      const theirTricks = hand.completedTricks.length - sideTricks;
      if (sideTricks >= 3) moment = ours ? { text: 'Made it', good: true } : { text: 'Euchred them!', good: true };
      else if (theirTricks >= 3) moment = ours ? { text: 'Euchred', good: false } : { text: 'They made it', good: false };
    }
  } else if (gameId === 'sloppySeconds') {
    title = 'Score second-most in each suit';
    if (hand.trump.suit) details.push(`Trump ${SUIT_GLYPH[hand.trump.suit] ?? ''}`);
    else if (hand.trump.ineligible) details.push(`${SUIT_GLYPH[hand.trump.ineligible] ?? ''} can't be trump · the next suit broken becomes trump`);
    else details.push('No trump yet: the second suit broken becomes trump');
  } else if (gameId === 'knockoutWhist') {
    title = tricksWon[viewerSeat] > 0 ? `Safe for next hand · ${plural(tricksWon[viewerSeat], 'trick')}` : 'Take a trick to stay in';
  } else if (gameId === 'spades' && partner !== null) {
    const a = bidOf(viewerSeat);
    const b = bidOf(partner);
    if (a === null || b === null) {
      title = 'Bidding';
      details.push("Your side's two bids add up");
    } else {
      const need = a + b;
      title = need === 0 ? 'Double nil · take nothing' : `Your side bid ${need} · have ${sideTricks}`;
      if (need > 0) progress = { have: sideTricks, need };
      if (need > 0 && sideTricks >= need) moment = { text: 'Bid made', good: true };
      if (a === 0) details.push('You bid nil');
    }
    details.push(hand.breakStatus.spadesBroken ? 'Spades broken' : 'Spades not broken');
  } else if (EXACT_BID.has(gameId)) {
    // Exact-bid games: Oh Hell, Wizard, Ninety-Nine.
    const bid = bidOf(viewerSeat);
    if (bid === null) {
      title = 'Bid your exact tricks';
    } else {
      const have = tricksWon[viewerSeat];
      const left = bid - have;
      title =
        left === 0
          ? `Bid: ${bid} · made it exactly, take no more`
          : left > 0
            ? `Bid: ${bid} · have ${have} · need ${left} more`
            : `Bid: ${bid} · over by ${-left}`;
      if (bid > 0) progress = { have, need: bid };
      if (left === 0 && bid > 0) moment = { text: 'Exactly', good: true };
      else if (left < 0) moment = { text: 'Over', good: false };
    }
    // Under the Rose: a call just made is the news until its trick is in.
    const call = hand.phase.kind === 'playing' ? hand.challenges?.at(-1) : undefined;
    if (call && call.trick === hand.completedTricks.length + 1) {
      const by = playerNames[call.by];
      const them = playerNames[call.target];
      const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
      moment =
        call.by === viewerSeat
          ? { text: `${call.right ? 'Right' : 'Wrong'}: ${signed(call.right ? challengePays(call) : -challengePays(call))}`, good: call.right }
          : call.target === viewerSeat
            ? call.right
              ? { text: `${by} read you: ${signed(-challengePays(call))}`, good: false }
              : { text: `${by} guessed ${call.bid}: ${signed(challengePays(call))}`, good: true }
            : { text: `${by} ${call.right ? 'read' : 'misread'} ${them}`, good: true };
    }
  } else {
    // Whist and plain trick-takers.
    title = partner !== null ? `Your side has ${plural(sideTricks, 'trick')}` : `You have ${plural(tricksWon[viewerSeat], 'trick')}`;
    if (partner !== null) {
      // Classic Whist: only the tricks past the book of six score.
      const theirs = hand.completedTricks.length - sideTricks;
      title = sideTricks > 6 ? `Your side has ${sideTricks} tricks · ${sideTricks - 6} over six` : `Your side has ${plural(sideTricks, 'trick')} · need 7 to score`;
      progress = { have: sideTricks, need: 7 };
      if (sideTricks >= 7) moment = { text: 'Scoring', good: true };
      else if (theirs >= 7) moment = { text: 'They score', good: false };
    }
  }

  const t = trumpDetail(hand);
  if (t && gameId !== 'sloppySeconds' && contract === null) details.unshift(t);
  else if (gameId === 'wizard' && hand.trump.suit === null && hand.phase.kind !== 'scoring') details.unshift('No trump this hand');
  if (hand.vulnerability && (gameId === 'bridge' || gameId === 'bridgeImps')) {
    const v = hand.vulnerability;
    details.push(v.ns && v.ew ? 'Both vulnerable' : v.ns ? 'N-S vulnerable' : v.ew ? 'E-W vulnerable' : 'No one vulnerable');
  }
  const race = raceLine(input);
  if (race) details.push(race);
  if (hand.phase.kind === 'scoring') return { title, details, progress, turn: 'Hand over', yourTurn: false, moment };
  return { title, details, progress, turn, yourTurn, moment };
}

/**
 * The one number on a seat's plate: what matters about that seat this hand.
 * Tricks for most games, "bid / taken" for exact-bid games, points for Hearts.
 */
export function seatStat(input: GoalInput, seat: SeatIndex): string {
  const { gameId, hand, tricksWon } = input;
  if (hand.seatsInPlay !== undefined && !hand.seatsInPlay[seat]) return 'out';
  if (hand.coop) return ordersOf(hand.coop, seat).map(orderWords).join(' · ');
  if (gameId === 'hearts') return plural(heartsPoints(hand.wonCards[seat] ?? []), 'pt');
  if (gameId === 'blackMaria') return plural(penaltyStats(input.def, hand, seat).points, 'pt');
  // Rook is scored by the side: the goal bar counts both sides' points, and a seat's own share of them is not a
  // figure anyone plays to. The seats say it once the hand is over.
  if (gameId === 'rook') return hand.contract && hand.phase.kind === 'scoring' ? plural(countersIn(hand.wonCards[seat] ?? []), 'pt') : '';
  // Sloppy Seconds scores cards by suit, never tricks: a trick count at a seat said nothing true.
  if (gameId === 'sloppySeconds') return '';
  if (gameId === 'skat') {
    // Card points decide a Skat hand, tricks only a null; before the game is named, who plays alone.
    const c = hand.contract;
    if (c && !c.declared) return c.declarer === seat ? `bid ${c.level}` : '';
    if (c?.declared?.game === 'null') return plural(tricksWon[seat], 'trick');
    if (hand.phase.kind !== 'playing' && hand.phase.kind !== 'scoring') return '';
    // Card points, which decide the hand (tricks decide nothing but a null).
    return plural(skatPointsIn(hand.wonCards[seat] ?? []), 'pt');
  }
  if (gameId === 'pinochle') {
    // The meld is a seat's figure while it lies on the table (until the first trick is turned); after that the
    // hand is about the tricks, and the goal bar keeps both sides' meld among its facts.
    if (hand.completedTricks.length > 0 && hand.phase.kind !== 'scoring') return '';
    const m = hand.melds?.[seat];
    return m ? `meld ${m.points}` : hand.contract?.declarer === seat ? `bid ${hand.contract.level}` : '';
  }
  if (EXACT_BID.has(gameId) || gameId === 'spades') {
    const hidden = input.hiddenBid?.(seat) === true;
    const bid = hand.bids[seat] ?? null;
    if (hidden) return `${tricksWon[seat]} taken · bid hidden`;
    // "Nil" is a Spades bid; elsewhere a bid of no tricks is just 0.
    if (bid !== null) {
      const zero = gameId === 'spades' ? (hand.blind?.declared[seat] ? 'blind nil' : 'nil') : '0';
      return `${tricksWon[seat]} of ${bid === 0 ? zero : bid}`;
    }
  }
  return plural(tricksWon[seat], 'trick');
}
