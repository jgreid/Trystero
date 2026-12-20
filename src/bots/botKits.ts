// Game-specific bot code, loaded only when a game that needs it is picked.
//
// Most of the bots' code is shared by every game (the Tactician's card
// heuristics, the Forecaster's and Strategist's searches). Three pieces are
// not: Bridge's bidder (its systems, conventions and personas), Five
// Hundred's bidder and kitty discard (with its fitted trick model), and
// Ninety-Nine's bid-by-discard (the discard search and the exact-bid card
// play). Loaded with every bot they put every game's bidder into the bot
// worker, the reference worker and the main chunk, and each new game raised
// those size budgets (bin/check-bundle-size.ts). Behind dynamic imports the
// bundler splits each into its own chunk, fetched the first time a game that
// needs it is played.
//
// The pattern is bridgePlayLoader.ts's: a bot's `prepare(def)` loads the kits
// `def` needs; drivers that can wait (the bot worker, the UI loop, the
// tournament runner, LocalClient, the Lab, Arena and text seat) await it. A
// caller that cannot wait still gets a legal move: until a kit is in, the bot
// plays a plain fallback for that one decision and starts the load. Code that
// drives bots synchronously and never ships to a browser (the server, whose
// Duplicate Bridge (IMPs) other table is played at deal time; the bench; the tests)
// imports allBotKits.ts instead, which installs every kit statically.
//
// Which kits a game needs is read from its GameDef, never its id: an auction
// (Bridge-style unless `botHints.auctionStyle` says Five Hundred or Pitch), and a
// bid-by-discard (`passing.bidOf`) or exact-bid card play.

import type { Call, Card, GameDef, HandState, SeatIndex, TrumpCall } from '../core/types.js';
import { auctionPairs, teamOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import { randomPass } from './random.js';
import type { BotContext } from './types.js';
import type { BridgePersona } from './bridgePersona.js';
import type { DiscardChoice, SearchBudget } from './bidByDiscard.js';
// Type-only imports are erased at build time, so they add no static edge.
import type * as BridgeBidding from './bridgeBidder.js';
import type * as FiveHundredBidding from './fiveHundredBidder.js';
import type * as BidByDiscard from './bidByDiscard.js';
import type * as PitchBot from './pitchBot.js';
import type * as BidWhist from './bidWhistBot.js';
import type * as Pinochle from './pinochleBot.js';
import type * as Rook from './rookBot.js';
import type * as Skat from './skatBot.js';
import type * as Orders from './mutedHornBot.js';
import type * as Rose from './roseBot.js';

interface Kits {
  readonly bridgeBidding: typeof BridgeBidding;
  readonly fiveHundred: typeof FiveHundredBidding;
  readonly bidByDiscard: typeof BidByDiscard;
  readonly pitch: typeof PitchBot;
  readonly bidWhist: typeof BidWhist;
  readonly pinochle: typeof Pinochle;
  readonly rook: typeof Rook;
  readonly skat: typeof Skat;
  readonly orders: typeof Orders;
  readonly rose: typeof Rose;
}

export type BotKitName = keyof Kits;

const IMPORTERS: { readonly [K in BotKitName]: () => Promise<Kits[K]> } = {
  bridgeBidding: () => import('./bridgeBidder.js'),
  fiveHundred: () => import('./fiveHundredBidder.js'),
  bidByDiscard: () => import('./bidByDiscard.js'),
  pitch: () => import('./pitchBot.js'),
  bidWhist: () => import('./bidWhistBot.js'),
  pinochle: () => import('./pinochleBot.js'),
  rook: () => import('./rookBot.js'),
  skat: () => import('./skatBot.js'),
  orders: () => import('./mutedHornBot.js'),
  rose: () => import('./roseBot.js'),
};

export const BOT_KIT_NAMES: readonly BotKitName[] = ['bridgeBidding', 'fiveHundred', 'bidByDiscard', 'pitch', 'bidWhist', 'pinochle', 'rook', 'skat', 'orders', 'rose'];

const loaded: { -readonly [K in BotKitName]?: Kits[K] } = {};
const pending: { -readonly [K in BotKitName]?: Promise<Kits[K]> } = {};
const failed = new Set<BotKitName>();

/** The kits `def`'s bots need, read from the def's shape. */
export function botKitsFor(def: GameDef): readonly BotKitName[] {
  const kits: BotKitName[] = [];
  const style = def.botHints.auctionStyle;
  if (def.auction) {
    kits.push(
      style === 'fiveHundred' ? 'fiveHundred' : style === 'pitch' ? 'pitch' : style === 'bidWhist' ? 'bidWhist' : style === 'pinochle' ? 'pinochle' : style === 'rook' ? 'rook' : style === 'skat' ? 'skat' : 'bridgeBidding',
    );
  }
  // A co-operative game's orders (The Muted Horn): the card, the claim and the postcard.
  if (def.coop) kits.push('orders');
  // Sealed bids that may be challenged (Under the Rose): the reader, and the bid, card and call it informs.
  if (def.challenge) kits.push('rose');
  if (def.passing?.bidOf !== undefined || def.botHints.tacticianStyle === 'exactBid') kits.push('bidByDiscard');
  return kits;
}

/** The kit if it has finished loading, else null. */
export function botKitIfLoaded<K extends BotKitName>(name: K): Kits[K] | null {
  return (loaded[name] as Kits[K] | undefined) ?? null;
}

/**
 * Load a kit once; concurrent callers share one import. A failed import (a
 * stale chunk after a redeploy) is remembered, so drivers waiting on
 * `prepare` are not handed a fresh rejection every turn: the bots keep their
 * fallback and a reload picks up the new build.
 */
export function loadBotKit<K extends BotKitName>(name: K): Promise<Kits[K]> {
  const have = loaded[name] as Kits[K] | undefined;
  if (have) return Promise.resolve(have);
  let p = pending[name] as Promise<Kits[K]> | undefined;
  if (!p) {
    p = IMPORTERS[name]().then(
      (mod) => {
        (loaded as Record<BotKitName, unknown>)[name] = mod;
        return mod;
      },
      (err: unknown) => {
        failed.add(name);
        throw err;
      },
    );
    (pending as Record<BotKitName, unknown>)[name] = p;
  }
  return p;
}

/**
 * The kit for a decision, or null while it loads (the load is started). The
 * caller plays its fallback for this one decision.
 */
export function botKit<K extends BotKitName>(name: K): Kits[K] | null {
  const have = botKitIfLoaded(name);
  if (have || failed.has(name)) return have;
  void loadBotKit(name).catch(() => undefined);
  return null;
}

/**
 * `BotStrategy.prepare` for the kits: a promise while `def` needs a kit that
 * is still to load, else null (all in, nothing needed, or the load failed).
 */
export function prepareBotKits(def: GameDef): Promise<void> | null {
  const missing = botKitsFor(def).filter((k) => !loaded[k] && !failed.has(k));
  if (missing.length === 0) return null;
  return Promise.all(missing.map((k) => loadBotKit(k))).then(() => undefined);
}

/**
 * Install kits that were imported statically (allBotKits.ts), so they are in
 * before the first decision. For code where bundle size does not matter and
 * bots run synchronously: the server, the bench, the tests.
 */
export function registerBotKits(kits: Partial<Kits>): void {
  for (const name of BOT_KIT_NAMES) {
    const mod = kits[name];
    if (mod) (loaded as Record<BotKitName, unknown>)[name] = mod;
  }
}

// ─── The bots' entry points into the kits ───────────────────────────────────
//
// Each plays the kit's choice when the kit is in, else a plain legal fallback
// (and starts the load). Bots call these instead of importing a kit.

/** Pass when it is legal, else the first legal call: never an accidental slam. */
function fallbackCall({ state, def, seat }: BotContext): Call {
  if (state.phase.kind !== 'auction' || !def.auction) return { kind: 'pass' };
  const pairs = auctionPairs(def);
  const legal = protocolLegalCalls(def.auction, state.phase, teamOf(pairs, seat), pairs, state.houseRules);
  return legal.find((c) => c.kind === 'pass') ?? legal[0] ?? { kind: 'pass' };
}

const personaBidders = new Map<string, (ctx: BotContext) => Call>();

/** Bridge's bidder: the persona given, else the style the table states for the seat (Standard when none). */
export function bridgeCall(ctx: BotContext, persona?: BridgePersona): Call {
  const kit = botKit('bridgeBidding');
  if (!kit) return fallbackCall(ctx);
  if (persona === undefined) return kit.bridgeBidder(ctx);
  let bidder = personaBidders.get(persona.id);
  if (bidder === undefined) {
    bidder = kit.makeBridgeBidder(persona);
    personaBidders.set(persona.id, bidder);
  }
  return bidder(ctx);
}

const strongBidders = new Map<string, (ctx: BotContext) => Call>();
/**
 * The Strategist's Bridge bidder: the persona's (else the seat's stated style) with its
 * final placements reviewed by simulation once DDS is loaded (bridgeSimulate.ts).
 */
export function strategistBridgeCall(ctx: BotContext, persona?: BridgePersona): Call {
  const kit = botKit('bridgeBidding');
  if (!kit) return fallbackCall(ctx);
  if (persona === undefined) return kit.bidderAt(ctx, { simulate: true })(ctx);
  let bidder = strongBidders.get(persona.id);
  if (bidder === undefined) {
    bidder = kit.makeBridgeBidder(persona, { simulate: true });
    strongBidders.set(persona.id, bidder);
  }
  return bidder(ctx);
}

/** A Bridge bidder for `persona`, resolved when it is first asked for a call. */
export function lazyBridgeBidder(persona: BridgePersona): (ctx: BotContext) => Call {
  return (ctx) => bridgeCall(ctx, persona);
}

/** Five Hundred's bid. */
export function fiveHundredCall(ctx: BotContext): Call {
  return botKit('fiveHundred')?.fiveHundredCall(ctx) ?? fallbackCall(ctx);
}

/** Pitch's bid. */
export function pitchCall(ctx: BotContext): Call {
  return botKit('pitch')?.pitchCall(ctx) ?? fallbackCall(ctx);
}

/** Pitch's card: the kit's, or the first legal card while it loads. */
export function pitchCard(ctx: BotContext, legal: readonly Card[]): Card {
  return botKit('pitch')?.pitchCard(ctx, legal) ?? legal[0]!;
}

/** Five Hundred's kitty discard (one card of the three). */
export function fiveHundredDiscard(state: HandState, seat: SeatIndex): TrumpCall {
  const kit = botKit('fiveHundred');
  if (kit) return kit.fiveHundredDiscard(state, seat);
  const first = legalTrumpCalls(state, seat)[0];
  if (!first) throw new Error('fiveHundredDiscard: not this seat\'s call');
  return first;
}

/**
 * A card worked out at a misère that is still alive (Five Hundred): a
 * defender's, or the declarer's own. Null when this is no such decision, the
 * kit is not in yet, or the solver has no preference. `fallback` is the
 * caller's own card, kept when it is among the best.
 */
export function misereCard(ctx: BotContext, fallback: Card | null): Card | null {
  const c = ctx.state.contract;
  if (!c?.misere) return null;
  const kit = botKit('fiveHundred');
  if (!kit) return null;
  return c.declarer === ctx.seat
    ? kit.misereDeclarerCard(ctx.def, ctx.state, ctx.seat, ctx.rng, fallback)
    : kit.misereDefenceCard(ctx.def, ctx.state, ctx.seat, ctx.rng, fallback);
}

/** Bid Whist's bid. */
export function bidWhistCall(ctx: BotContext): Call {
  return botKit('bidWhist')?.bidWhistCall(ctx) ?? fallbackCall(ctx);
}

/** Bid Whist after the auction: the trump suit or the direction, then the six discards. */
export function bidWhistTrumpCall(ctx: BotContext): TrumpCall {
  const kit = botKit('bidWhist');
  if (kit) return kit.bidWhistTrumpCall(ctx);
  const first = legalTrumpCalls(ctx.state, ctx.seat)[0];
  if (!first) throw new Error('bidWhistTrumpCall: not this seat\'s call');
  return first;
}

/** Pinochle's bid. */
export function pinochleCall(ctx: BotContext): Call {
  return botKit('pinochle')?.pinochleCall(ctx) ?? fallbackCall(ctx);
}

/** Pinochle: the trump the bidder names. */
export function pinochleTrumpCall(ctx: BotContext): TrumpCall {
  const kit = botKit('pinochle');
  if (kit) return kit.pinochleTrumpCall(ctx);
  const first = legalTrumpCalls(ctx.state, ctx.seat)[0];
  if (!first) throw new Error('pinochleTrumpCall: not this seat\'s call');
  return first;
}

/** Pinochle's exchange: partner's four to the bidder, or the bidder's four back. */
export function pinochlePass(ctx: BotContext): readonly Card[] {
  return botKit('pinochle')?.pinochlePass(ctx) ?? randomPass(ctx);
}

/** Pinochle's card: the kit's, or the first legal card while it loads. */
export function pinochleCard(ctx: BotContext, legal: readonly Card[]): Card {
  return botKit('pinochle')?.pinochleCard(ctx, legal) ?? legal[0]!;
}

/** Rook's bid. */
export function rookCall(ctx: BotContext): Call {
  return botKit('rook')?.rookCall(ctx) ?? fallbackCall(ctx);
}

/** Rook after the auction: the five laid away, then the trump colour. */
export function rookTrumpCall(ctx: BotContext): TrumpCall {
  const kit = botKit('rook');
  if (kit) return kit.rookTrumpCall(ctx);
  const first = legalTrumpCalls(ctx.state, ctx.seat)[0];
  if (!first) throw new Error('rookTrumpCall: not this seat\'s call');
  return first;
}

/** Rook's card: the kit's, or the first legal card while it loads. */
export function rookCard(ctx: BotContext, legal: readonly Card[]): Card {
  return botKit('rook')?.rookCard(ctx, legal) ?? legal[0]!;
}

/** Skat's bid: the next number, a hold, or a pass. */
export function skatCall(ctx: BotContext): Call {
  return botKit('skat')?.skatCall(ctx) ?? fallbackCall(ctx);
}

/** Skat after the bidding: take the skat or play hand, the two discards, the game announced. */
export function skatTrumpCall(ctx: BotContext): TrumpCall {
  const kit = botKit('skat');
  if (kit) return kit.skatTrumpCall(ctx);
  const first = legalTrumpCalls(ctx.state, ctx.seat)[0];
  if (!first) throw new Error('skatTrumpCall: not this seat\'s call');
  return first;
}

/** Skat's card: the kit's, or the first legal card while it loads. */
export function skatCard(ctx: BotContext, legal: readonly Card[]): Card {
  return botKit('skat')?.skatCard(ctx, legal) ?? legal[0]!;
}

/**
 * A co-operative game's card. `samples` > 0 searches (Forecaster, Strategist);
 * 0 plays the rules (Tactician). The first legal card while the kit loads.
 */
export function ordersPlay(ctx: BotContext, legal: readonly Card[], samples = 0): Card {
  const kit = botKit('orders');
  if (!kit) return legal[0]!;
  return samples > 0 ? kit.searchCard(ctx, legal, samples) : kit.ordersCard(ctx, legal);
}

/** A co-operative game's claim: the kit's, or the first legal one while it loads. */
export function ordersTake(ctx: BotContext, samples = 0): { readonly task: number; readonly value?: number } {
  const kit = botKit('orders');
  const claim = kit ? (samples > 0 ? kit.searchClaim(ctx, samples) : kit.ordersClaim(ctx.def, ctx.state, ctx.seat)) : null;
  const first = claim ?? ctx.def.coop?.claims(ctx.state, ctx.seat)[0];
  if (!first) throw new Error('ordersTake: nothing this seat may claim');
  return first;
}

/** A co-operative game's signal: the kit's, or none while it loads. */
export function ordersPostcard(ctx: BotContext): Card | null {
  return botKit('orders')?.ordersSignal(ctx.def, ctx.state, ctx.seat) ?? null;
}

/**
 * A game of sealed bids read from open play (Under the Rose): the bid to
 * seal. `level` is the chair's skill (bots/roseBot.ts). Nought while the kit loads.
 */
export function sealedBid(ctx: BotContext, level: 0 | 1 | 2): number {
  return botKit('rose')?.roseBid(ctx, level) ?? 0;
}

/** Sealed bids: the card. The first legal card while the kit loads. */
export function sealedPlay(ctx: BotContext, legal: readonly Card[], level: 0 | 1 | 2): Card {
  return botKit('rose')?.rosePlay(ctx, legal, level) ?? legal[0]!;
}

/** Sealed bids: the call to make at this lead, or null. */
export function sealedChallenge(ctx: BotContext, level: 0 | 1 | 2): { readonly target: SeatIndex; readonly bid: number } | null {
  return botKit('rose')?.roseChallenge(ctx, level) ?? null;
}

/** Bid-by-discard: the heuristic discard (Tactician, Specialist). */
export function heuristicDiscard(ctx: BotContext): DiscardChoice {
  return botKit('bidByDiscard')?.heuristicDiscard(ctx) ?? { cards: randomPass(ctx), premium: null };
}

/** Bid-by-discard: the sampled discard search (Forecaster, Strategist). */
export function searchDiscard(
  ctx: BotContext,
  budget: SearchBudget,
  play: (state: HandState, seat: SeatIndex) => Card,
): DiscardChoice {
  return botKit('bidByDiscard')?.searchDiscard(ctx, budget, play) ?? { cards: randomPass(ctx), premium: null };
}

/** Exact-bid card play; `fallback` plays the decision while the kit loads. */
export function exactBidChoose(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  fallback: () => Card,
): Card {
  const kit = botKit('bidByDiscard');
  return kit ? kit.exactBidChoose(def, state, seat, legal) : fallback();
}
