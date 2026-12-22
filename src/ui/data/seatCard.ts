// What a seat card says about one seat (3.1 redesign step 4: "seat cards").
//
// Tap a seat's name at the table and its card opens: who sits there and how
// that bot plays, what the seat has done this hand (calls, bid, the cards it
// has played, the suits it has shown out of) and its match score. Everything
// here is public: it is read from the same HandState the table draws, played
// cards and voids are what every player at a real table could have noticed,
// and a secret bid stays secret. Pure and JSX-free so it can be tested.

import { rankingOf, recommendedBot } from '../../core/types.js';
import type { Card, GameDef, HandState, SeatIndex, StandardSuit } from '../../core/types.js';
import { computeTableMemory } from '../../modules/memory.js';
import { callLabel, type CallLabel } from './auctionLedger.js';
import { STRATEGY_META, levelName, oneBotLevel } from './strategyMeta.js';
import { CLAUDE_SEAT_NAME } from '../../wire/claudeSeat.js';

export interface SeatCardFacts {
  readonly name: string;
  /** "You", "Tactician bot", "Player" (another human). */
  readonly who: string;
  /** How the bot plays, in a sentence; absent for humans. */
  readonly style?: string;
  /** The partner's name in a partnership game. */
  readonly partner?: string;
  /** Short role notes this hand: "Dealer", "Declarer", "Dummy", "Made trump". */
  readonly roles: readonly string[];
  /** Auction games: this seat's calls this hand, in order. */
  readonly calls: readonly CallLabel[];
  /** Bidding games: the bid in words ("Bid: 3", "Bid: nil" in Spades, "Bid hidden"); absent when none. */
  readonly bid?: string;
  readonly tricks: number;
  /** Cards this seat has played this hand, in order (the current trick included). */
  readonly played: readonly Card[];
  /** Suits this seat has failed to follow this hand (so it holds none of them). */
  readonly showedOut: readonly StandardSuit[];
  readonly score: number;
  /** This bot's record against you, in this game ("3 wins, 2 losses"); absent before the first finished match. */
  readonly record?: string;
}

export interface SeatCardInput {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly seat: SeatIndex;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly string[];
  /** Each seat's strategy id ('human' for a person). */
  readonly seats: readonly string[];
  readonly scores: readonly number[];
  readonly tricksWon: readonly number[];
  /** The bid is secret from this viewer (Ninety-Nine). */
  readonly bidHidden?: boolean;
  /** The bot's record against the viewer, already in words (data/rivals.ts). */
  readonly record?: string | null;
}

const SUIT_ORDER: readonly StandardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function seatCardFacts(input: SeatCardInput): SeatCardFacts {
  const { def, hand, seat, viewerSeat, playerNames, seats, scores, tricksWon } = input;
  const strategy = seats[seat] ?? 'human';
  const meta = STRATEGY_META[strategy];
  const isBot = strategy !== 'human' && meta !== undefined;
  const single = oneBotLevel(def.id);
  // The Claude seat (a novelty at Hearts): the name is the seat's, and the card says plainly what plays it.
  const claude = isBot && seat !== viewerSeat && playerNames[seat] === CLAUDE_SEAT_NAME;
  const who = seat === viewerSeat ? 'You' : claude ? 'Claude, an AI model' : isBot ? (single ? 'Bot' : `${levelName(strategy, recommendedBot(def))} bot`) : 'Player';

  const pair = def.partnerships?.find((p) => p[0] === seat || p[1] === seat);
  const partnerSeat = pair ? (pair[0] === seat ? pair[1] : pair[0]) : null;

  const roles: string[] = [];
  if (hand.dealer === seat) roles.push('Dealer');
  if (hand.contract) {
    if (hand.contract.declarer === seat) roles.push(upperFirst(def.auction?.declarerWord ?? 'declarer'));
    if (hand.contract.dummy === seat && !hand.contract.noDummy) roles.push('Dummy');
  }
  if (hand.maker === seat) roles.push('Made trump');
  if (hand.seatsInPlay !== undefined && !hand.seatsInPlay[seat]) roles.push('Out this hand');

  const auction = hand.phase.kind === 'auction' ? hand.phase.calls : (hand.auctionRecord ?? []);
  const calls = auction.filter((c) => c.seat === seat).map((c) => callLabel(c.call, def.auction?.bidLabel));

  const rawBid = def.auction ? null : (hand.bids[seat] ?? null);
  const bid =
    input.bidHidden === true
      ? 'Bid hidden'
      : rawBid === null
        ? undefined
        : // "Nil" is a Spades bid (scored as one); elsewhere a bid of no tricks is "Bid: 0".
          rawBid === 0 && def.id === 'spades'
          ? 'Bid: nil'
          : `Bid: ${rawBid}`;

  const played: Card[] = [];
  for (const t of hand.completedTricks) for (const p of t.plays) if (p.seat === seat) played.push(p.card);
  if (hand.phase.kind === 'playing') for (const p of hand.phase.trick.plays) if (p.seat === seat) played.push(p.card);

  const voids = computeTableMemory(hand, rankingOf(def, hand)).voids[seat];
  const showedOut = voids ? SUIT_ORDER.filter((s) => voids[s]) : [];

  return {
    name: playerNames[seat] ?? '',
    who,
    ...(claude
      ? { style: 'Claude, Anthropic\u2019s AI model, chooses the cards this seat plays, from its own hand and the cards played. When it is slow, offline or out of its daily allowance, the usual bot plays the card.' }
      : isBot && seat !== viewerSeat
        ? { style: meta.description }
        : {}),
    ...(partnerSeat !== null ? { partner: partnerSeat === viewerSeat ? 'You' : (playerNames[partnerSeat] ?? '') } : {}),
    roles,
    calls,
    ...(bid !== undefined ? { bid } : {}),
    tricks: tricksWon[seat] ?? 0,
    played,
    showedOut,
    score: scores[seat] ?? 0,
    ...(input.record ? { record: input.record } : {}),
  };
}

const upperFirst = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
