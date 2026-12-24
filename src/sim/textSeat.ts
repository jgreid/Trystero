// The text seat: one human (or agent) seat at a bot table, in plain text.
//
// A session is plain data — the match, the hand in progress, whose seat is
// "you", the bots' ids and a seed — so a CLI can keep it in a JSON file and
// play one decision per process (`bin/play.ts`), which is what lets an agent
// playtest a game the way a person would: read the table, pick a move, read
// what happened. Everything shown comes from `projectHandFor(state, you)`,
// the same projection the wire sends a seated player, so the text seat sees
// exactly what a player sees and nothing more. (The session file itself holds
// the full server-side state, hidden hands included; it is the server's
// store, not the player's view.)
//
// Bots draw from a per-decision PRNG derived from (seed, hand, ply), so a
// session replays identically whether it is played in one process or one
// process per move. Pure: no Math.random, no clocks, no I/O.

import { applyMove, dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import { chooseMoveForPhase } from '../core/botMove.js';
import type {
  Call,
  Card,
  CoopState,
  GameDef,
  HandState,
  MatchState,
  Move,
  SeatIndex,
  SeatTuple,
  Strain,
  Signal,
  Suit,
  Task,
  TrumpCall,
} from '../core/types.js';
import { STANDARD_SUITS, auctionPairs, challengeOpen, challengePays, maySignal, playingSeats, rankingOf, struckBid } from '../core/types.js';
import { declarationName } from '../modules/declaration.js';
import type { CardRanking, Contract } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import { mulberry32 } from '../modules/prng.js';
import { validateMove } from '../wire/validate.js';
import { projectHandFor } from '../wire/view.js';
import type { BotStrategy } from '../bots/types.js';
import { actorOf } from './runner.js';

const SEATS = [0, 1, 2, 3] as const satisfies readonly SeatIndex[];

/** Display order, which passing positions also count in: suit (clubs → spades, then specials), high rank first. */
const SUIT_ORDER: readonly string[] = [...STANDARD_SUITS, 'wizard', 'jester', 'joker', 'horn'];
const sortCards = (cards: readonly Card[]) =>
  [...cards].sort((a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || b.rank - a.rank);

export interface TextSession {
  readonly schema: 'trystero-text-seat/1';
  readonly gameId: string;
  /** The seat the text player sits in. */
  readonly you: SeatIndex;
  /** Bot id per seat (the text player's own entry is used only when a partner controls that seat, e.g. Bridge dummy). */
  readonly bots: SeatTuple<string>;
  readonly seed: number;
  readonly match: MatchState;
  readonly hand: HandState;
  /** Hands dealt so far in this session, counting the current one (deal seed = seed + 7·(hands − 1)). */
  readonly hands: number;
  /** Decisions taken in the current hand (feeds the bots' per-decision PRNG). */
  readonly ply: number;
  /** What happened since the last prompt, oldest first. */
  readonly events: readonly string[];
}

/** One thing the text player may do now. */
export interface TextOption {
  readonly label: string;
  /** Lower-case aliases accepted as input besides the option's number. */
  readonly keys: readonly string[];
  readonly move: Move;
}

/** Resolves a bot id to a strategy. Bots with `lastReasoning` (the Strategist) can explain their card play. */
export type BotLookup = (id: string) => BotStrategy;

// ─── Labels ─────────────────────────────────────────────────────────────────

const SUIT_SYM: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const SUIT_LETTER: Readonly<Record<string, string>> = { clubs: 'c', diamonds: 'd', hearts: 'h', spades: 's' };
const RANK: Readonly<Record<number, string>> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const HORN_NUMERAL = ['I', 'II', 'III', 'IV'];

/**
 * The pack's own names for its suits (`GameDef.suitNames`: Rook's four
 * colours), set from the game by every entry point that is given one, so
 * the label helpers need no game passed down to them.
 */
let pack: Readonly<Record<string, string>> | null = null;
const usePack = (def: GameDef): void => {
  pack = def.suitNames ?? null;
};
const suitWord = (suit: string): string => pack?.[suit]?.toLowerCase() ?? suit;

export function cardText(c: Card): string {
  if (c.suit === 'wizard') return 'Demon';
  if (c.suit === 'jester') return 'Jester';
  if (c.suit === 'horn') return `Horn ${HORN_NUMERAL[c.rank - 1] ?? c.rank}`;
  // One joker is the Joker (Rook's is the bird, so called here: "Rook" is the game on every header line);
  // of two, the little and the big.
  if (c.suit === 'joker') return pack ? 'Bird' : c.rank === 16 ? 'LittleJoker' : c.rank === 17 ? 'BigJoker' : 'Joker';
  // A pack of colours prints the colour's initial before the number: R14, G5.
  if (pack) return `${pack[c.suit]?.[0] ?? '?'}${c.rank}`;
  return `${RANK[c.rank] ?? String(c.rank)}${SUIT_SYM[c.suit]}`;
}

function cardKeys(c: Card): string[] {
  if (c.suit === 'wizard') return [c.id.toLowerCase(), 'demon', c.suit];
  if (c.suit === 'jester') return [c.id.toLowerCase(), c.suit];
  if (c.suit === 'horn') return [`horn ${c.rank}`, `horn${c.rank}`, `h${c.rank}`, `horn ${(HORN_NUMERAL[c.rank - 1] ?? '').toLowerCase()}`, c.id.toLowerCase()];
  if (c.suit === 'joker') return [c.id.toLowerCase(), cardText(c).toLowerCase(), ...(pack ? ['rook'] : ['joker'])];
  if (pack) {
    const word = suitWord(c.suit);
    return [`${word[0]}${c.rank}`, `${c.rank}${word[0]}`, `${word} ${c.rank}`, `${word}${c.rank}`, c.id.toLowerCase()];
  }
  const r = (RANK[c.rank] ?? String(c.rank)).toLowerCase();
  const keys = [`${r}${SUIT_LETTER[c.suit]}`, `${r}${SUIT_SYM[c.suit]}`, c.id.toLowerCase()];
  if (c.rank === 10) keys.push(`t${SUIT_LETTER[c.suit]}`);
  return keys;
}

const strainText = (s: Strain) => (s === 'notrump' ? 'NT' : SUIT_SYM[s]!);
const strainKey = (s: Strain) => (s === 'notrump' ? 'nt' : SUIT_LETTER[s]!);

type BidText = (call: Extract<Call, { kind: 'bid' }>) => string;

function callText(c: Call, bidText?: BidText): string {
  switch (c.kind) {
    case 'pass':
      return 'Pass';
    case 'double':
      return 'Double';
    case 'redouble':
      return 'Redouble';
    case 'bid':
      return c.misere ? (c.misere === 'open' ? 'Open misère' : 'Misère') : bidText ? bidText(c) : `${c.level}${strainText(c.strain)}`;
  }
}

const GLYPH_WORD: Readonly<Record<string, string>> = { '♣': ' clubs', '♦': ' diamonds', '♥': ' hearts', '♠': ' spades' };
/** The game's own contract label with the suit in words ("4 hearts downtown"): "4♥" in plain text reads as a card. */
function contractWords(def: GameDef, contract: Contract): string | undefined {
  return def.auction?.contractLabel?.(contract).replace(/ ?[♣♦♥♠]/g, (g) => GLYPH_WORD[g.trim()] ?? g);
}

function trumpCallText(c: TrumpCall): string {
  switch (c.kind) {
    case 'pass':
      return 'Pass';
    case 'orderUp':
      return 'Order up';
    case 'name':
      return `Name ${suitWord(c.suit)} trump`;
    case 'discard':
      return `Discard ${cardText(c.card)}`;
    case 'direction':
      return c.direction === 'up' ? 'Uptown (high cards win)' : 'Downtown (low cards win)';
    case 'takeKitty':
      return 'Pick up the skat';
    case 'declare':
      return `Play ${declarationName(c.declaration)}`;
    case 'double':
      return 'Kontra (double the score)';
    case 'redouble':
      return 'Re (double it again)';
  }
}

/**
 * Seat names relative to the text player: you are South, play passes to your
 * left (West). At a three-player table (Ninety-Nine) the others are Left and
 * Right, in turn order.
 */
export function seatName(seat: SeatIndex, you: SeatIndex, players = 4): string {
  if (players === 3) return seat === 3 ? 'Nobody' : ['You', 'Left', 'Right'][(seat - you + 3) % 3]!;
  if (players === 5) return ['You', 'West', 'Northwest', 'Northeast', 'East'][(seat - you + 5) % 5]!;
  if (players === 6) return ['You', 'West', 'Northwest', 'North', 'Northeast', 'East'][(seat - you + 6) % 6]!;
  return ['You', 'West', 'North', 'East'][(seat - you + 4) % 4]!;
}

const playersOf = (def: GameDef): number => def.seatCount ?? 4;

/** Plain-text description of a move, from the table's point of view. */
export function describeMove(move: Move, you: SeatIndex, passSize = 0, P: number = 4, bidOf?: (cards: readonly Card[]) => number, bidText?: BidText, hide = false): string {
  const who = seatName(move.seat, you, P);
  switch (move.kind) {
    case 'bid':
      if (move.blind === 'look') return `${who} looked at ${move.seat === you ? 'your' : 'their'} cards`;
      if (move.blind === 'declare') return `${who} bid blind nil`;
      return `${who} bid ${move.bid}`;
    case 'call':
      return `${who}: ${callText(move.call, bidText)}`;
    case 'trumpCall':
      // A discard is private; everyone sees only that the dealer discarded.
      return move.call.kind === 'discard' && move.seat !== you ? `${who} discarded` : `${who}: ${trumpCallText(move.call)}`;
    case 'passSelect':
      // Ninety-Nine: the discard is a secret bid (a premium shows only once the discards resolve).
      if (bidOf) {
        const premium = move.premium ? `, ${move.premium === 'reveal' ? 'revealing' : 'declaring'}` : '';
        return move.seat === you ? `You bid ${bidOf(move.cards)} with ${move.cards.map(cardText).join(' ')}${premium}` : `${who} laid ${passSize} cards aside`;
      }
      if (hide) return move.seat === you ? `You turned ${move.cards.map(cardText).join(' ')} face down` : `${who} turned a card face down`;
      return move.seat === you ? `You passed ${move.cards.map(cardText).join(' ')}` : `${who} chose ${passSize} cards to pass`;
    case 'play':
      return `${who} played ${cardText(move.card)}`;
    case 'claim':
      return `${who} took an order`;
    case 'signal':
      return move.card ? `${who} sent a postcard: ${cardText(move.card)}` : `${who} held ${move.seat === you ? 'your' : 'their'} postcard`;
    case 'challenge':
      return `${who} called ${seatName(move.target, you, P)}'s bid: ${move.bid}`;
  }
}

// ─── Co-operative hands: orders and postcards ───────────────────────────────

/** An order in words: "letter 7♥ (First)", "lie low", "the count (3)". */
export function taskText(task: Task): string {
  const mark = task.mark === undefined ? '' : ` (${task.mark === 'first' ? 'First' : task.mark === 'last' ? 'Last' : `No. ${task.mark}`})`;
  switch (task.kind) {
    case 'letter':
      return `letter ${task.card ? cardText(task.card) : '?'}${mark}`;
    case 'handDelivery':
      return `${task.card ? cardText(task.card) : '?'} must win a trick`;
    case 'hornOne':
      return 'Horn I must win a trick that holds a letter';
    case 'bundle':
      return `the bundle ${task.card ? cardText(task.card) : '?'} + ${task.also ? cardText(task.also) : '?'} (win the one trick that holds both)`;
    case 'turnedUp':
      return task.card ? `turned-up letter ${cardText(task.card)}` : `turned-up letter (win the trick of the first ${task.suit ?? '?'} led)`;
    case 'deadDrop':
      return `dead drop: ${task.card ? cardText(task.card) : '?'} must be thrown away on another suit`;
    case 'splitShift':
      return 'split shift (two couriers end on the same number of tricks, not none)';
    case 'rollCall':
      return 'roll call (every courier wins at least one trick)';
    case 'whistle':
      return `the whistle (every letter delivered within ${task.value ?? '?'} tricks)`;
    case 'lieLow':
      return 'lie low (win no tricks)';
    case 'count':
      return task.value === undefined ? 'the count (win exactly the number you name)' : `the count (exactly ${task.value} trick${task.value === 1 ? '' : 's'})`;
    case 'smallChange':
      return 'small change (an Ace or a 2 must win a trick)';
    case 'firstTrick':
      return 'the front door (win the first trick)';
    case 'tail':
      return 'the tail (win the last trick)';
    case 'quietHorns':
      return 'quiet Horns (nobody may play a Horn)';
    case 'noRepeat':
      return 'shaken off (nobody wins two tricks in a row)';
    default:
      return task.kind;
  }
}

/** A postcard in words: "7♥ (their only heart then)". */
export function signalText(sig: Signal): string {
  const suit = sig.card.suit;
  const one = suit.endsWith('s') ? suit.slice(0, -1) : suit;
  const said =
    sig.tag === 'only' ? `the only ${one} held then` : sig.tag === 'middle' ? `a middle ${one}` : sig.tag ? `the ${sig.tag} ${one} held then` : sig.count !== undefined ? `${sig.count} ${suit} held then` : '';
  return `${cardText(sig.card)}${said ? ` (${said})` : ''}`;
}

/** A claim or a postcard as the table saw it, read off the state it produced. */
function coopMoveText(move: Move, after: HandState, you: SeatIndex, P: number): string | null {
  const who = seatName(move.seat, you, P);
  if (move.kind === 'claim') {
    const task = after.coop?.tasks[move.task];
    return task ? `${who} took: ${taskText(task)}` : null;
  }
  if (move.kind === 'signal' && move.card) {
    const sent = after.coop?.signals[move.seat]?.at(-1);
    return `${who} sent a postcard: ${sent ? signalText(sent) : cardText(move.card)}`;
  }
  // A sealed bid is not said aloud: only its owner's line names the number.
  if (move.kind === 'bid' && after.hiddenBids?.[move.seat]) {
    return move.seat === you ? `You sealed a bid of ${move.bid}` : `${who} sealed a bid`;
  }
  if (move.kind === 'challenge') {
    const made = after.challenges?.at(-1);
    if (!made) return null;
    const them = seatName(move.target, you, P);
    const caller = who === 'You' ? 'You call' : `${who} calls`;
    const pays = (from: string, to: string) => `${from === 'You' ? 'you pay' : `${from} pays`} ${to === 'You' ? 'you' : to} ${challengePays(made)}`;
    return made.right
      ? `${caller} ${them === 'You' ? 'your' : `${them}'s`} bid: ${made.bid}. Right: ${pays(them, who)}, and the bid lies face up.`
      : `${caller} ${them === 'You' ? 'your' : `${them}'s`} bid: ${made.bid}. Wrong: ${pays(who, them)}.`;
  }
  return null;
}

/** The orders, postcards and dead letter of a co-operative hand, as lines of text. */
function coopLines(coop: CoopState, you: SeatIndex, P: number, brief: readonly string[]): string[] {
  const out: string[] = [...brief];
  const owner = (t: Task) => (t.owner === null ? (t.claimable ? 'unclaimed' : 'the table') : seatName(t.owner, you, P));
  const state = (t: Task) => (t.status === 'done' ? ' ✓' : t.status === 'failed' ? ' ✗' : '');
  out.push('Orders:');
  coop.tasks.forEach((t) => out.push(`  ${taskText(t)} — ${owner(t)}${state(t)}`));
  const cards: string[] = [];
  coop.signals.forEach((sent, seat) => {
    for (const sig of sent) cards.push(`${seatName(seat as SeatIndex, you, P)} ${signalText(sig)}`);
  });
  if (cards.length) out.push(`Postcards: ${cards.join(' · ')}`);
  if (coop.aside?.length) out.push(`Dead letter (out of play): ${coop.aside.map(cardText).join(' ')}`);
  return out;
}

// ─── Options ────────────────────────────────────────────────────────────────

/** Whose decision it is now: the acting seat and the seat that controls it (Bridge's declarer plays the dummy). */
function decisionOf(def: GameDef, state: HandState): { seat: SeatIndex; controller: SeatIndex } | null {
  if (state.phase.kind === 'scoring') return null;
  const { seat } = actorOf(state);
  return { seat, controller: def.controllerForSeat ? def.controllerForSeat(state, seat) : seat };
}

/** True when the text player must decide (and not a bot). */
export function awaitingYou(def: GameDef, s: TextSession): boolean {
  usePack(def);
  const d = decisionOf(def, s.hand);
  return d !== null && d.controller === s.you;
}

/**
 * Every legal choice for the seat on turn, labelled for text. Passing is not
 * enumerated (a choice of k cards); `parseInput` takes the cards by name.
 */
export function textOptions(def: GameDef, state: HandState): readonly TextOption[] {
  usePack(def);
  const d = decisionOf(def, state);
  if (!d) return [];
  const seat = d.seat;
  const legalOnly = (opts: TextOption[]) => opts.filter((o) => validateMove(def, state, o.move).ok);
  switch (state.phase.kind) {
    case 'playing': {
      const plays: TextOption[] = sortCards(def.legalMoves(state, seat)).map((card) => ({
        label: cardText(card),
        keys: cardKeys(card),
        move: { kind: 'play', seat, card },
      }));
      // A co-operative seat that still holds a postcard may send it before it plays.
      if (state.coop && def.coop && maySignal(state.coop, seat)) return [...plays, ...signalOptions(def, state, seat)];
      // About to lead where sealed bids may be called: one option a seat and number, after the cards.
      const open = challengeOpen(def, state, seat);
      if (!open) return plays;
      const P = playersOf(def);
      const most = def.bidding?.maxBid(state.hands[seat].length + state.completedTricks.length) ?? 0;
      const calls: TextOption[] = [];
      for (const target of open.targets) {
        const name = seatName(target, seat, P);
        for (let bid = 0; bid <= most; bid++) {
          if (struckBid(state, target, bid)) continue;
          calls.push({
            label: `Call ${name}'s bid: ${bid}`,
            keys: [`call ${name.toLowerCase()} ${bid}`, `call ${name[0]!.toLowerCase()} ${bid}`, `call ${name[0]!.toLowerCase()}${bid}`],
            move: { kind: 'challenge', seat, target, bid },
          });
        }
      }
      return [...plays, ...calls];
    }
    case 'briefing': {
      if (state.phase.step === 'signal') {
        return [{ label: 'Hold your postcard', keys: ['hold', 'h', 'pass'], move: { kind: 'signal', seat, card: null } }, ...signalOptions(def, state, seat)];
      }
      return (def.coop?.claims(state, seat) ?? []).flatMap((claim): TextOption[] => {
        const task = state.coop?.tasks[claim.task];
        if (!task) return [];
        if (claim.value !== undefined) {
          return [{ label: `Take the count: exactly ${claim.value}`, keys: [`count ${claim.value}`, `c${claim.value}`], move: { kind: 'claim', seat, ...claim } }];
        }
        const cardKey = task.card ? cardKeys(task.card) : [];
        return [{ label: `Take: ${taskText(task)}`, keys: [...cardKey, ...cardKey.map((k) => `take ${k}`), ...(task.kind === 'lieLow' ? ['lie low', 'low'] : [])], move: { kind: 'claim', seat, ...claim } }];
      });
    }
    case 'bidding': {
      const max = def.bidding?.maxBid(state.hands[seat].length) ?? state.hands[seat].length;
      const opts: TextOption[] = [];
      // A blind bid on offer (Spades' blind nil): bid blind or look, nothing else.
      if (state.blind?.open[seat] && def.bidding?.blind) {
        const bid = def.bidding.blind.bid;
        opts.push({ label: 'Bid blind nil (±200)', keys: ['blind', 'blind nil'], move: { kind: 'bid', seat, bid, blind: 'declare' } });
        opts.push({ label: 'Look at your cards', keys: ['look'], move: { kind: 'bid', seat, bid, blind: 'look' } });
        return opts;
      }
      for (let b = 0; b <= max; b++) opts.push({ label: `Bid ${b}`, keys: [`bid ${b}`, `b${b}`], move: { kind: 'bid', seat, bid: b } });
      return legalOnly(opts);
    }
    case 'auction': {
      if (!def.auction) return [];
      const pairs = auctionPairs(def);
      const side = pairs[0].includes(seat) ? 0 : 1;
      return legalOnly(
        protocolLegalCalls(def.auction, state.phase, side, pairs, state.houseRules).map((call) => ({
          label: callText(call, def.auction?.bidLabel),
          keys:
            call.kind === 'bid'
              ? call.misere
                ? call.misere === 'open'
                  ? ['open misere', 'open', 'om']
                  : ['misere', 'mis']
                : def.auction?.bidLabel ? [String(call.level), def.auction.bidLabel(call).toLowerCase()] : [`${call.level}${strainKey(call.strain)}`]
              : call.kind === 'pass'
                ? ['pass', 'p']
                : call.kind === 'double'
                  ? ['double', 'x']
                  : ['redouble', 'xx'],
          move: { kind: 'call', seat, call },
        })),
      );
    }
    case 'trumpSelection':
      return [...legalTrumpCalls(state, seat)]
        .sort((a, b) => (a.kind === 'discard' && b.kind === 'discard' ? sortCards([a.card, b.card])[0] === a.card ? -1 : 1 : 0))
        .map((call) => ({
        label: trumpCallText(call),
        keys:
          call.kind === 'discard'
            ? cardKeys(call.card).map((k) => `discard ${k}`)
            : call.kind === 'name'
              ? [`name ${call.suit}`, `name ${SUIT_LETTER[call.suit]}`, ...(pack ? [`name ${suitWord(call.suit)}`, `name ${suitWord(call.suit)[0]}`, suitWord(call.suit)] : [])]
              : call.kind === 'orderUp'
                ? ['order up', 'orderup', 'order']
                : call.kind === 'double'
                  ? ['kontra', 'double', 'x']
                  : call.kind === 'redouble'
                    ? ['re', 'redouble', 'xx']
                    : ['pass', 'p'],
        move: { kind: 'trumpCall', seat, call },
      }));
    case 'passing':
    case 'scoring':
      return [];
  }
}

function signalOptions(def: GameDef, state: HandState, seat: SeatIndex): TextOption[] {
  return sortCards(def.coop?.signalable(state, seat) ?? []).map((card) => ({
    label: `Postcard ${cardText(card)}`,
    keys: cardKeys(card).flatMap((k) => [`show ${k}`, `post ${k}`, `postcard ${k}`]),
    move: { kind: 'signal', seat, card },
  }));
}

/** Parse the text player's input into a legal move, or explain why not. */
export function parseInput(def: GameDef, state: HandState, input: string): { ok: true; move: Move } | { ok: false; error: string } {
  usePack(def);
  const d = decisionOf(def, state);
  if (!d) return { ok: false, error: 'The hand is over; nobody moves now.' };
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ');
  if (state.phase.kind === 'passing') {
    const k = def.passing?.passSize ?? 0;
    const hand = sortCards(state.hands[d.seat]);
    const all = text.split(/[ ,]+/).filter(Boolean);
    // Ninety-Nine: a premium word may ride along with the bid-cards.
    const premiumWord = def.passing?.premiums ? all.find((t) => t === 'declare' || t === 'reveal') : undefined;
    const tokens = all.filter((t) => t !== premiumWord);
    const picked: Card[] = [];
    for (const t of tokens) {
      const n = Number(t);
      const card = Number.isInteger(n) && n >= 1 && n <= hand.length ? hand[n - 1] : hand.find((c) => cardKeys(c).includes(t));
      if (!card) return { ok: false, error: `"${t}" is not a card in your hand.` };
      if (picked.includes(card)) return { ok: false, error: `${cardText(card)} is named twice.` };
      picked.push(card);
    }
    if (picked.length !== k) return { ok: false, error: `${state.phase.pass.direction === 'discard' ? 'Lay aside' : state.phase.pass.direction === 'hide' ? 'Turn down' : 'Pass'} exactly ${k} ${k === 1 ? 'card' : 'cards'} (you named ${picked.length}).` };
    const move: Move = {
      kind: 'passSelect',
      seat: d.seat,
      cards: picked,
      ...(premiumWord === 'declare' || premiumWord === 'reveal' ? { premium: premiumWord } : {}),
    };
    const v = validateMove(def, state, move);
    return v.ok ? { ok: true, move } : { ok: false, error: v.message };
  }
  const opts = textOptions(def, state);
  const n = Number(text);
  const byNumber = Number.isInteger(n) && n >= 1 && n <= opts.length ? opts[n - 1] : undefined;
  const chosen = byNumber ?? opts.find((o) => o.label.toLowerCase() === text || o.keys.includes(text));
  if (!chosen) return { ok: false, error: `"${input}" is not one of the options (give its number or its name).` };
  return { ok: true, move: chosen.move };
}

// ─── Session ────────────────────────────────────────────────────────────────

const dealSeedOf = (seed: number, handIndex: number) => seed + handIndex * 7;
const plyRng = (s: TextSession) => mulberry32((s.seed * 1_000_003 + s.hands * 10_007 + s.ply) >>> 0);

/** Run bots until the text player must decide or the hand is scored. Explains Strategist card play when `explain`. */
function advance(def: GameDef, s: TextSession, lookup: BotLookup, explain: boolean): TextSession {
  const P = playersOf(def);
  let hand = s.hand;
  let ply = s.ply;
  const events = [...s.events];
  const passSize = def.passing?.passSize ?? 0;
  for (let guard = 0; guard < 1500; guard++) {
    const d = decisionOf(def, hand);
    if (!d || d.controller === s.you) break;
    const bot = lookup(s.bots[d.seat]);
    const before = hand;
    const move = chooseMoveForPhase(bot, { state: hand, def, seat: d.seat, rng: plyRng({ ...s, ply }) });
    if (!move) break;
    hand = applyMove(def, hand, move);
    ply++;
    events.push((coopMoveText(move, hand, s.you, P) ?? describeMove(move, s.you, passSize, P, def.passing?.bidOf, def.auction?.bidLabel, before.phase.kind === 'passing' && before.phase.pass.direction === 'hide')) + trickNote(before, hand, s.you, P), ...receivedNote(before, hand, s.you, P), ...premiumNote(before, hand, s.you, P));
    if (explain && move.kind === 'play') {
      const why = explainPlay(bot, d.seat, move.card);
      if (why) events.push(why);
    }
  }
  if (hand.phase.kind === 'scoring' && s.hand.phase.kind !== 'scoring') events.push(...handSummary(def, hand, s.you));
  return { ...s, hand, ply, events };
}

/** "You received …" once the pass resolves: what the player was handed is theirs to know. */
function receivedNote(before: HandState, after: HandState, you: SeatIndex, P: number): string[] {
  if (before.phase.kind !== 'passing' || after.phase.kind === 'passing' || !after.passLog) return [];
  const from = SEATS.find((s) => after.passLog?.[s]?.to === you);
  if (from === undefined) return [];
  return [`You received ${after.passLog[from]!.cards.map(cardText).join(' ')} from ${seatName(from, you, P)}`];
}

/** Ninety-Nine: once the discards resolve, who declared or revealed, and what. */
function premiumNote(before: HandState, after: HandState, you: SeatIndex, P: number): string[] {
  if (before.phase.kind !== 'passing' || after.phase.kind === 'passing' || !after.premium) return [];
  const { seat, kind } = after.premium;
  const who = seatName(seat, you, P);
  return [`${who} ${kind === 'reveal' ? 'revealed' : 'declared'}: bid ${after.bids[seat]}${kind === 'reveal' ? ', hand face up' : ''}.`];
}

/** " — North wins the trick" when `move` closed one. */
function trickNote(before: HandState, after: HandState, you: SeatIndex, P: number): string {
  if (after.completedTricks.length > before.completedTricks.length) {
    const t = after.completedTricks[after.completedTricks.length - 1]!;
    return ` — ${seatName(t.winner, you, P) === 'You' ? 'you win' : `${seatName(t.winner, you, P)} wins`} the trick`;
  }
  return '';
}

function explainPlay(bot: BotStrategy, seat: SeatIndex, card: Card): string | null {
  type Candidate = { cardId: string; suit: string; rank: number; visits: number; meanValue: number };
  const store = (bot as { lastReasoning?: ReadonlyMap<SeatIndex, { chosen: string; candidates: readonly Candidate[] }> }).lastReasoning;
  const r = store?.get(seat);
  if (!r || r.chosen !== card.id || r.candidates.length < 2) return null;
  const total = r.candidates.reduce((a, c) => a + c.visits, 0) || 1;
  const top = [...r.candidates].sort((a, b) => b.visits - a.visits).slice(0, 3);
  const name = (c: Candidate) => cardText({ suit: c.suit, rank: c.rank, id: c.cardId } as Card);
  return `    (searched: ${top.map((c) => `${name(c)} ${Math.round((100 * c.visits) / total)}%, worth ${c.meanValue.toFixed(2)}`).join(' · ')})`;
}

/** The hand's story in a few lines: tricks taken, bids met, scores. */
export function handSummary(def: GameDef, state: HandState, you: SeatIndex): string[] {
  usePack(def);
  const P = playersOf(def);
  if (state.phase.kind !== 'scoring') return [];
  const tricks = SEATS.map((s) => state.completedTricks.filter((t) => t.winner === s).length);
  if (state.coop) {
    const { result, tasks, stage } = state.coop;
    const failed = tasks.filter((t) => t.status === 'failed').map(taskText);
    return [
      `Hand ${state.handNumber} over.`,
      result === 'won' ? `Lot ${stage ?? '?'} cleared: every order met.` : `Lot ${stage ?? '?'} lost${failed.length ? `: ${failed.join('; ')}` : ''}.`,
      ...(result === 'won' ? [] : ['The same lot is dealt again.']),
    ];
  }
  const lines = [`Hand ${state.handNumber} over.`];
  for (const s of playingSeats(def)) {
    const bid = state.bids[s];
    const bidPart = bid !== null && bid !== undefined ? `, bid ${bid}${bid === tricks[s] ? ' (made)' : ''}` : '';
    lines.push(`  ${seatName(s, you, P).padEnd(5)} ${tricks[s]} trick${tricks[s] === 1 ? "" : "s"}${bidPart}, hand score ${state.phase.result.handScores[s]}`);
  }
  for (const c of state.challenges ?? []) {
    lines.push(`  Call: ${seatName(c.by, you, P)} said ${seatName(c.target, you, P)} bid ${c.bid}: ${c.right ? 'right' : 'wrong'}, ${challengePays(c)} point${challengePays(c) === 1 ? '' : 's'} ${c.right ? 'to' : 'from'} the caller.`);
  }
  if (state.phase.result.shotTheMoon !== undefined) lines.push(`  ${seatName(state.phase.result.shotTheMoon, you, P)} shot the moon.`);
  if (state.contract) lines.push(`  ${def.auction?.bidLabel ? 'Bid' : 'Contract'} ${contractWords(def, state.contract) ?? callText({ kind: 'bid', level: state.contract.level, strain: state.contract.strain }, def.auction?.bidLabel)} by ${seatName(state.contract.declarer, you, P)}.`);
  if (def.partnerships) lines.push(`  (You and North are partners.)`);
  return lines;
}

/** Start a match with the text player in seat `you` and play bots until it is their turn. */
export function newSession(
  def: GameDef,
  opts: { you?: SeatIndex; bots: SeatTuple<string>; seed: number; targetScore?: number },
  lookup: BotLookup,
  explain = false,
): TextSession {
  usePack(def);
  const match = makeMatch(def, opts.targetScore !== undefined ? { targetScore: opts.targetScore } : undefined);
  const hand = dealHand(def, match, mulberry32(dealSeedOf(opts.seed, 0)));
  const s: TextSession = {
    schema: 'trystero-text-seat/1',
    gameId: def.id,
    you: opts.you ?? 0,
    bots: opts.bots,
    seed: opts.seed,
    match,
    hand,
    hands: 1,
    ply: 0,
    events: [`New ${def.name} match, ${def.matchLength === 'hands' ? `${match.targetScore} hands` : `first to ${match.targetScore}`}. You are South (seat ${opts.you ?? 0}).`],
  };
  return advance(def, s, lookup, explain);
}

/** Apply the text player's input; on success, play bots on to the next decision. */
export function step(
  def: GameDef,
  s: TextSession,
  input: string,
  lookup: BotLookup,
  explain = false,
): { ok: true; session: TextSession } | { ok: false; error: string } {
  usePack(def);
  if (s.hand.phase.kind === 'scoring') return { ok: false, error: 'The hand is over: use "next" to deal the next one.' };
  if (!awaitingYou(def, s)) return { ok: false, error: 'It is not your turn.' };
  const parsed = parseInput(def, s.hand, input);
  if (!parsed.ok) return parsed;
  const P = playersOf(def);
  const before = s.hand;
  const hand = applyMove(def, s.hand, parsed.move);
  const passSize = def.passing?.passSize ?? 0;
  const events = [(coopMoveText(parsed.move, hand, s.you, P) ?? describeMove(parsed.move, s.you, passSize, P, def.passing?.bidOf, def.auction?.bidLabel, before.phase.kind === 'passing' && before.phase.pass.direction === 'hide')) + trickNote(before, hand, s.you, P), ...receivedNote(before, hand, s.you, P), ...premiumNote(before, hand, s.you, P)];
  let next: TextSession = { ...s, hand, ply: s.ply + 1, events };
  if (hand.phase.kind === 'scoring') next = { ...next, events: [...events, ...handSummary(def, hand, s.you)] };
  return { ok: true, session: advance(def, next, lookup, explain) };
}

/** After a scored hand: fold it into the match and deal the next (unless the match is won). */
export function nextHand(def: GameDef, s: TextSession, lookup: BotLookup, explain = false): TextSession {
  usePack(def);
  const P = playersOf(def);
  if (s.hand.phase.kind !== 'scoring') return s;
  const match = finalizeHand(def, s.hand, s.match);
  if (match.winners !== null) {
    const won = match.winners.map((w) => seatName(w, s.you, P)).join(' & ');
    return { ...s, match, events: [`Match over: ${won} won.`] };
  }
  const hand = dealHand(def, match, mulberry32(dealSeedOf(s.seed, s.hands)));
  return advance(def, { ...s, match, hand, hands: s.hands + 1, ply: 0, events: [`Hand ${hand.handNumber} dealt.`] }, lookup, explain);
}

// ─── Rendering ──────────────────────────────────────────────────────────────


/** A hand grouped by suit; a card that plays as another suit (Euchre's left bower) is marked with it. */
function handLine(ranking: CardRanking, cards: readonly Card[], trump: Suit | null): string {
  const effective = (c: Card) => ranking.effectiveSuit(c, trump);
  const bySuit = new Map<string, Card[]>();
  for (const c of sortCards(cards)) bySuit.set(c.suit, [...(bySuit.get(c.suit) ?? []), c]);
  const label = (c: Card) => (effective(c) !== c.suit ? `${cardText(c)}(=${SUIT_SYM[effective(c)] ?? effective(c)})` : cardText(c));
  return [...bySuit.values()].map((cs) => cs.map(label).join(' ')).join('   ') || '(empty)';
}

/** "Tricks: us 2 · them 1" in a partnership game, per seat otherwise. */
function tricksLine(def: GameDef, tricks: readonly number[], you: SeatIndex): string {
  const P = playersOf(def);
  if (def.partnerships) {
    const us = tricks[you]! + tricks[(you + 2) % 4]!;
    const them = tricks[(you + 1) % 4]! + tricks[(you + 3) % 4]!;
    return `Tricks: us ${us} · them ${them}`;
  }
  return 'Tricks: ' + playingSeats(def).map((seat) => `${seatName(seat, you, P)} ${tricks[seat]}`).join(' · ');
}

/** The table as the text player sees it, the events since the last prompt, and what they can do. */
export function render(def: GameDef, s: TextSession): string {
  usePack(def);
  const P = playersOf(def);
  const v = projectHandFor(s.hand, s.you);
  const out: string[] = [];
  if (s.events.length) out.push(...s.events, '');
  const seats = playingSeats(def);
  const scores = seats.map((seat) => `${seatName(seat, s.you, P)} ${s.match.cumulativeScores[seat]}`).join(' · ');
  const matchPart = def.targetScorePresets.length === 0 ? 'last one standing wins' : `match (${def.matchLength === 'hands' ? `${s.match.targetScore} hands` : `to ${s.match.targetScore}`}): ${scores}`;
  out.push(`${def.name} — hand ${v.handNumber}, dealer ${seatName(v.dealer, s.you, P)} · ${matchPart}`);
  if (v.seatsInPlay && def.seatCount !== 3) {
    const outSeats = SEATS.filter((seat) => !v.seatsInPlay![seat]).map((seat) => seatName(seat, s.you, P));
    if (outSeats.length) out.push(`Out: ${outSeats.join(', ')}`);
    // Dealt short (Knockout Whist's dog's life): shown at the start of the hand, when counts are the deal.
    const fresh = v.completedTricks.length === 0 && (v.phase.kind !== 'playing' || v.phase.trick.plays.length === 0);
    if (fresh) {
      const most = Math.max(...v.handSizes);
      const short = SEATS.filter((seat) => v.seatsInPlay![seat] && v.handSizes[seat] < most);
      if (short.length) out.push(`Dealt short: ${short.map((seat) => `${seatName(seat, s.you, P)} (${v.handSizes[seat]})`).join(', ')}`);
    }
  }
  const trumpBits: string[] = [];
  if (v.trump.suit) trumpBits.push(v.trump.suit === 'horn' ? 'the Horns are trump' : `trump ${suitWord(v.trump.suit)}`);
  if (v.trump.flippedCard) trumpBits.push(`turned card ${cardText(v.trump.flippedCard)}`);
  if (v.contract) trumpBits.push(`${def.auction?.bidLabel ? 'bid' : 'contract'} ${contractWords(def, v.contract) ?? callText({ kind: 'bid', level: v.contract.level, strain: v.contract.strain }, def.auction?.bidLabel)} by ${seatName(v.contract.declarer, s.you, P)}`);
  if (v.maker !== undefined && v.maker !== null) trumpBits.push(`maker ${seatName(v.maker, s.you, P)}`);
  if (trumpBits.length) out.push(trumpBits.join(' · '));
  if (seats.some((seat) => (v.bids[seat] !== null && v.bids[seat] !== undefined) || v.hiddenBids?.[seat])) {
    // A secret bid (Ninety-Nine) shows as "?"; a declared or revealed one says so.
    const bidText = (seat: SeatIndex) =>
      v.bids[seat] !== null && v.bids[seat] !== undefined
        ? `${v.bids[seat]}${v.premium?.seat === seat ? ` (${v.premium.kind === 'reveal' ? 'revealed' : 'declared'})` : ''}`
        : v.hiddenBids?.[seat] && seat !== s.you
          ? '?'
          : '–';
    out.push('Bids: ' + seats.map((seat) => `${seatName(seat, s.you, P)} ${bidText(seat)}`).join(' · '));
  }
  const ownDiscards = v.discards?.[s.you];
  if (ownDiscards && ownDiscards.length) out.push(`Your bid-cards: ${ownDiscards.map(cardText).join(' ')}`);
  const tricks = SEATS.map((seat) => v.completedTricks.filter((t) => t.winner === seat).length);
  if (v.completedTricks.length) out.push(tricksLine(def, tricks, s.you));
  if (v.dummySeat !== null && v.dummyHand) {
    const label = v.premium?.kind === 'reveal' ? 'Revealed' : 'Dummy';
    out.push(`${label} (${seatName(v.dummySeat, s.you, P)}): ${handLine(rankingOf(def, v), v.dummyHand, v.trump.suit)}`);
  }
  if (v.phase.kind === 'playing' && v.phase.trick.plays.length) {
    out.push('Trick so far: ' + v.phase.trick.plays.map((p) => `${seatName(p.seat, s.you, P)} ${cardText(p.card)}`).join(', '));
  }
  if (v.phase.kind === 'auction' && v.phase.calls.length) {
    out.push('Auction: ' + v.phase.calls.map((c) => `${seatName(c.seat, s.you, P)} ${callText(c.call, def.auction?.bidLabel)}`).join(', '));
  }
  // Pinochle: the meld every seat showed, and (in the auction) what your own cards would meld.
  if (v.melds) out.push('Meld: ' + seats.map((seat) => `${seatName(seat, s.you, P)} ${v.melds![seat].points}${v.melds![seat].items.length ? ` (${v.melds![seat].items.map((i) => i.name).join(', ')})` : ''}`).join(' · '));
  const note = v.phase.kind === 'auction' || v.phase.kind === 'trumpSelection' ? def.auction?.handNote?.(v.hand) : undefined;
  if (note) out.push(note);
  if (v.coop) out.push(...coopLines(v.coop, s.you, P, def.coop?.brief?.(s.hand) ?? []));
  if (v.ownPass) out.push(`You passed ${v.ownPass.cards.map(cardText).join(' ')} to ${seatName(v.ownPass.to, s.you, P)}.`);
  if (v.challenges?.length) {
    out.push('Calls: ' + v.challenges.map((c) => `${seatName(c.by, s.you, P)} said ${seatName(c.target, s.you, P)} ${c.bid} (${c.right ? 'right' : 'wrong'}, ${challengePays(c)})`).join(' · '));
  }
  // A hand played face up: everyone's cards, in turn order from your left.
  if (v.hands && v.hands.some((h) => h.length > 0)) {
    for (let i = 1; i < P; i++) {
      const seat = seats[(seats.indexOf(s.you) + i) % seats.length]!;
      out.push(`${`${seatName(seat, s.you, P)}:`.padEnd(10)} ${handLine(rankingOf(def, v), v.hands[seat], v.trump.suit)}${v.faceDown?.[seat] ? '  + one card face down' : ''}`);
    }
  }
  out.push(`Your hand: ${handLine(rankingOf(def, v), v.hand, v.trump.suit)}`);
  const mine = v.ownFaceDown === undefined ? undefined : v.hand.find((c) => c.id === v.ownFaceDown);
  if (mine) out.push(`Face down to the others: ${cardText(mine)}`);
  out.push('');

  if (s.hand.phase.kind === 'scoring') {
    const done = finalizeHand(def, s.hand, s.match).winners;
    out.push(done && s.events[0]?.startsWith('Match over') ? 'The match is over.' : 'Type "next" to deal the next hand.');
    return out.join('\n');
  }
  const d = decisionOf(def, s.hand)!;
  if (d.controller !== s.you) return out.join('\n');
  const forWhom = d.seat === s.you ? '' : ` for ${seatName(d.seat, s.you, P)} (dummy)`;
  if (s.hand.phase.kind === 'passing') {
    const k = def.passing?.passSize ?? 0;
    const dir = s.hand.phase.pass.direction;
    if (dir === 'discard') {
      out.push(`Bid by laying ${k} cards aside: each ♦ counts 0, ♠ 1, ♥ 2, ♣ 3 (names like "6d 9s ac", or positions).`);
      if (def.passing?.premiums) out.push('Add "declare" (±30) or "reveal" (±60) for a premium.');
    } else if (dir === 'hide') out.push('Turn one card face down: only you will know it until you play it (a name like "qs", or a position). The other hands are shown once everyone has chosen.');
    else out.push(`Choose ${k} cards to pass ${dir} (names like "qs 10h ad", or positions):`);
    out.push(sortCards(s.hand.hands[s.you]).map((c) => cardText(c)).join(' '));
    return out.join('\n');
  }
  const every = textOptions(def, s.hand);
  // Calling a sealed bid is typed, not picked from a list of every seat and number.
  const opts = every.filter((o) => o.move.kind !== 'challenge');
  const open = challengeOpen(def, s.hand, d.seat);
  if (open && every.length > opts.length) {
    out.push(`You are about to lead. You may first call one sealed bid, for a stake of ${open.stake}${open.wins !== open.stake ? ` (a right call wins ${open.wins})` : ''}: type "call west 2" (${open.targets.map((t) => seatName(t, s.you, P)).join(', ')}).`);
  }
  out.push(`Your move${forWhom}:`);
  // Short labels (bids, calls, cards) go several to a line so a 38-call auction stays readable.
  // A long ladder of bids (Pinochle's 250 to 1000): the lowest few, and the rest by typing the number.
  const LADDER = 8;
  const ladder = s.hand.phase.kind === 'auction' && opts.length > 3 * LADDER;
  const cells = (ladder ? opts.slice(0, LADDER) : opts).map((o, i) => `${i + 1}) ${o.label}`);
  const perLine = cells.every((c) => c.length <= 12) ? 7 : 1;
  for (let i = 0; i < cells.length; i += perLine) out.push('  ' + cells.slice(i, i + perLine).map((c) => c.padEnd(12)).join('').trimEnd());
  if (ladder) out.push(`  … and on up to ${opts[opts.length - 1]!.label}: type the number you bid.`);
  return out.join('\n');
}
