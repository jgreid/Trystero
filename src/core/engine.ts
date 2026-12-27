// Engine kernel.
//
// The engine never branches on game identity. It takes a GameDef and dispatches
// to the def's composed modules: legalMoves, scoring, onCardPlayed, etc.
//
// Three entry points:
//   - dealHand(def, matchState, rng): deal cards, set up the first phase per
//     the def's phaseSequence.
//   - applyMove(def, state, move): validate the move, apply it, advance state.
//     Bidding, passing, playing — one function, three shapes via tagged Move.
//   - finalizeHand(def, state, matchState): when a hand reaches `scoring`,
//     roll its scores into the match.

import { rankingOf } from './types.js';
import type { StandardSuit } from './types.js';
import type {
  MatchAux,
  MatchShape,
  AuctionPhase,
  Call,
  Card,
  Challenge,
  CompletedTrick,
  Contract,
  CoopState,
  GameDef,
  HandPhase,
  HandScoreResult,
  HandState,
  HouseRule,
  HouseRules,
  MatchState,
  Move,
  PassingState,
  PassRecord,
  Premium,
  PremiumBid,
  PRNG,
  Play,
  SeatedCall,
  Signal,
  SeatIndex,
  SeatTuple,
  Task,
  TrumpCall,
  Suit,
} from './types.js';
import { InvalidMoveError, auctionPairs, chairCount, challengeOpen, struckBid, fillSeats, isSpecialCard, mapSeats, maySignal, playingSeats, seatAfter, setSeat, teamOf } from './types.js';

/** Every chair of the table a tuple describes. */
const seatsOf = (t: { readonly length: number }): readonly SeatIndex[] => Array.from({ length: t.length }, (_, i) => i as SeatIndex);
import { buildDeck } from '../modules/deck.js';
import { shuffle } from '../modules/prng.js';
import { determineWinner, nextLeadSuit } from '../modules/trickWinner.js';
import { sitPartnerOut, describeTrumpCall, isLegalTrumpCall } from '../modules/trumpSelection.js';
import { canonicalDeclaration, isSuitGame } from '../modules/declaration.js';

// ─── Dealing ────────────────────────────────────────────────────────────────

export function makeMatch(
  def: GameDef,
  options?: { targetScore?: number; houseRules?: Readonly<Record<string, boolean>>; aux?: MatchAux },
): MatchState {
  const aux = options?.aux ?? def.initialAux;
  return {
    defId: def.id,
    targetScore: options?.targetScore ?? def.defaultTargetScore,
    cumulativeScores: fillSeats(chairCount(def), () => 0),
    handNumber: 0,
    dealer: 0,
    winners: null,
    ...(def.houseRules && def.houseRules.length > 0 ? { houseRules: resolveHouseRules(def, options?.houseRules) } : {}),
    ...(aux !== undefined ? { aux } : {}),
  };
}

/**
 * Every house rule the def declares, on or off: the choice where `chosen`
 * names it with a boolean, the rule's default otherwise. Ids the def does not
 * declare are dropped, so a stale or hostile settings blob cannot invent one.
 */
export function resolveHouseRules(def: GameDef, chosen?: Readonly<Record<string, unknown>>): HouseRules {
  const out: Record<string, boolean> = {};
  for (const rule of def.houseRules ?? []) {
    const pick = chosen && Object.hasOwn(chosen, rule.id) ? chosen[rule.id] : undefined;
    out[rule.id] = typeof pick === 'boolean' ? pick : rule.default;
  }
  return out;
}

/** The rules a table plays other than as the game ships them, in the def's order. */
export function changedHouseRules(def: Pick<GameDef, 'houseRules'>, rules: Readonly<Record<string, unknown>> | undefined): readonly HouseRule[] {
  return (def.houseRules ?? []).filter((rule) => typeof rules?.[rule.id] === 'boolean' && rules[rule.id] !== rule.default);
}

/**
 * The table's rules other than the game's own, in words for the table: a
 * game with named levels says its level, any other each rule's label (a rule
 * switched off as "no …"). Empty for the game as shipped.
 */
export function houseRuleNames(def: Pick<GameDef, 'houseRules' | 'levels'>, rules: Readonly<Record<string, unknown>> | undefined): readonly string[] {
  const changed = changedHouseRules(def, rules);
  if (changed.length === 0) return [];
  if (def.levels) {
    const stands = (id: string): boolean => (typeof rules?.[id] === 'boolean' ? rules[id] : (def.houseRules?.find((r) => r.id === id)?.default ?? false));
    const level = def.levels.find((l) => Object.entries(l.rules).every(([id, on]) => stands(id) === on));
    if (level) return [`${level.name} level`];
  }
  return changed.map((rule) => (rule.default ? `No ${rule.label.charAt(0).toLowerCase()}${rule.label.slice(1)}` : rule.label));
}

/**
 * A table's house rules as the short text a room's address carries
 * (`rules=madeFive,-dogsLife`): only the rules that differ from the game's
 * own, a rule switched off written with a minus. Empty when none differs.
 */
export function encodeHouseRules(def: Pick<GameDef, 'houseRules'>, rules: Readonly<Record<string, unknown>> | undefined): string {
  return changedHouseRules(def, rules)
    .map((rule) => (rule.default ? `-${rule.id}` : rule.id))
    .join(',');
}

/**
 * Read `encodeHouseRules`' text back. Only rules the def declares, and only
 * where they differ from its own, so a typed address cannot invent a rule;
 * undefined when nothing is left.
 */
export function decodeHouseRules(def: Pick<GameDef, 'houseRules'>, raw: string | null | undefined): HouseRules | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const named = new Set(raw.split(','));
  const out: Record<string, boolean> = {};
  for (const rule of def.houseRules ?? []) {
    if (named.has(rule.default ? `-${rule.id}` : rule.id)) out[rule.id] = !rule.default;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * How many hands a fixed-length match plays. A target longer than the def's
 * longest choice (a points target left in a saved match or a remote room from
 * before the game counted hands) falls back to the default, so such a match
 * cannot run for a hundred hands.
 */
export function matchHands(def: GameDef, targetScore: number): number {
  const longest = Math.max(def.defaultTargetScore, ...def.targetScorePresets);
  return targetScore > longest || targetScore < 1 ? def.defaultTargetScore : targetScore;
}

/** The match as a def's `handSize` sees it. */
export function matchShape(def: GameDef, match: Pick<MatchState, 'targetScore' | 'houseRules'>): MatchShape {
  return {
    targetScore: def.matchLength === 'hands' ? matchHands(def, match.targetScore) : match.targetScore,
    houseRules: match.houseRules ?? resolveHouseRules(def),
  };
}

export function dealHand(def: GameDef, match: MatchState, rng: PRNG): HandState {
  const handNumber = match.handNumber + 1;
  const handSize = def.handSize(handNumber, matchShape(def, match));
  if (handSize <= 0) {
    throw new Error(`dealHand: ${def.id} returned non-positive handSize ${handSize} for hand ${handNumber}`);
  }
  // Cards per seat: equal unless the def deals unequally (Knockout Whist's
  // knocked-out seats get none, a seat on its dog's life one).
  // A three-player game (`seatCount: 3`) leaves seat 3 empty every hand.
  const N = chairCount(def);
  const sizes: SeatTuple<number> = def.dealSizes
    ? def.dealSizes(match, handSize)
    : fillSeats(N, (s) => (def.seatCount === 3 && s === 3 ? 0 : handSize));
  const inPlay = mapSeats(sizes, (n) => n > 0);
  if (!inPlay.some(Boolean)) throw new Error(`dealHand: ${def.id} dealt no seat into hand ${handNumber}`);
  // Dealer rotates left each hand, past any seat sitting the hand out. First
  // hand: seat 0 deals — fixed for reproducibility (the Stage 1 artifact
  // randomized the opening dealer).
  let dealer: SeatIndex = 0;
  if (match.handNumber !== 0) {
    dealer = seatAfter(match.dealer, N);
    while (!inPlay[dealer]) dealer = seatAfter(dealer, N);
  }

  const total = sizes.reduce((a, b) => a + b, 0);
  const shuffled = shuffle(buildDeck(def.deck), rng);
  const deck = def.arrangeDeck ? def.arrangeDeck(shuffled, total) : shuffled;
  const hands: SeatTuple<Card[]> = fillSeats(N, () => []);
  // Round-robin from seat 0, skipping a seat once it holds its share. With
  // equal shares this is card i → seat i % 4, exactly as before.
  let dealt = 0;
  for (let i = 0; dealt < total; i++) {
    const seat = (i % N) as SeatIndex;
    if (hands[seat].length >= sizes[seat]) continue;
    const card = deck[dealt];
    if (!card) throw new Error('dealHand: deck too small for handSize');
    hands[seat].push(card);
    dealt++;
  }

  const rules = match.houseRules ?? resolveHouseRules(def);
  const initial = def.initialHandState({
    deck,
    hands,
    dealer,
    handSize,
    handNumber,
    dealt,
    ...(match.aux !== undefined ? { aux: match.aux } : {}),
    houseRules: rules,
    scores: match.cumulativeScores,
    targetScore: match.targetScore,
  });

  // A def that deals straight into the `playing` phase (Whist; Hearts' every-4th
  // "hold" hand) must still honor its `firstLeader` — otherwise whatever literal
  // `currentPlayer` the def stamped (historically seat 0) leads, silently
  // bypassing rules like "holder of 2♣ leads" / "left of dealer". Normalize here
  // so `firstLeader` is the single source of truth for the opening leader on
  // every path, matching what `startPlaying` does after bidding/passing/auction.
  // A def writes its opening state for the standard table; at a wider one the
  // per-seat tuples are stretched to the chairs, and a turn stamped on a chair
  // that holds no cards (the empty one of a three-player table) passes on.
  const wide = <T>(t: SeatTuple<T>, empty: T): SeatTuple<T> => (t.length === N ? t : fillSeats(N, (s) => (s < t.length ? t[s] : empty)));
  const holder = (s: SeatIndex): SeatIndex => holdingLeader(hands, s);
  const fitted: HandPhase =
    initial.phase.kind === 'bidding'
      ? { ...initial.phase, bidder: holder(initial.phase.bidder), bids: wide(initial.phase.bids, null) }
      : initial.phase.kind === 'passing'
        ? {
            ...initial.phase,
            pass: {
              ...initial.phase.pass,
              // A chair that holds no cards has nothing to pass.
              selections: mapSeats(wide(initial.phase.pass.selections, null), (sel, s) => (hands[s].length === 0 ? [] : sel)),
              ...(initial.phase.pass.premiums ? { premiums: wide(initial.phase.pass.premiums, null) } : {}),
            },
          }
        : initial.phase;
  const phase: HandPhase =
    fitted.kind !== 'playing'
      ? fitted
      : initial.phase.kind === 'playing'
      ? {
          ...initial.phase,
          currentPlayer: holdingLeader(
            hands,
            def.firstLeader({ hands, dealer, contract: null, ...(match.aux !== undefined ? { aux: match.aux } : {}) }),
          ),
        }
      : initial.phase;

  assertHookRuleInvariant(def, dealer, phase);

  const state: HandState = {
    handNumber,
    dealer,
    hands,
    wonCards: fillSeats(N, () => []),
    trump: initial.trump,
    breakStatus: initial.breakStatus,
    completedTricks: [],
    bids: wide(initial.bids, null),
    phase,
    // Bridge: stamp this board's vulnerability from the board number (absent for
    // games without it, so their HandState is byte-identical).
    ...(def.vulnerabilityForBoard ? { vulnerability: def.vulnerabilityForBoard(handNumber) } : {}),
    // The table's house rules ride on the hand when any is on (see HandState.houseRules).
    ...(Object.values(rules).some(Boolean) ? { houseRules: rules } : {}),
    // Unequal deals only (Knockout Whist, a three-player table): who is in this hand.
    ...(def.dealSizes || def.seatCount === 3 ? { seatsInPlay: inPlay } : {}),
    // A kitty only for a def that sets one aside (Five Hundred).
    ...(initial.kitty !== undefined ? { kitty: initial.kitty } : {}),
    // Blind bidding only when the def offers it this hand (Spades, to a side well behind).
    ...(initial.blind !== undefined ? { blind: initial.blind } : {}),
    // House rules only for a def whose play or scoring reads them.
    ...(initial.houseRules !== undefined ? { houseRules: initial.houseRules } : {}),
    // The match standing only for a def whose bots bid by it.
    ...(initial.standing !== undefined ? { standing: initial.standing } : {}),
    // Tasks and signal allowances only for a co-operative def.
    ...(initial.coop !== undefined ? { coop: initial.coop } : {}),
    // Sealed bids: every seat dealt in holds a secret from the deal.
    ...(def.bidding?.sealed ? { hiddenBids: mapSeats(hands, (h) => h.length > 0) } : {}),
    // Every hand face up, for a def that plays so: at once, or when each seat has turned its card down (`performHide`).
    ...(def.openHands && !(phase.kind === 'passing' && phase.pass.direction === 'hide') ? { openHands: true as const } : {}),
  };
  // A briefing opens on the first step that has something to do (a lot whose
  // tasks are all dealt with their owners has nothing to claim).
  return state.phase.kind === 'briefing' ? openBriefing(def, state) : state;
}

/**
 * The hook rule (`computeHookForbidden`) constrains only the DEALER's bid and
 * assumes the dealer bids last, which holds only when bidding opens left of the
 * dealer. A def that sets `hookRule` but opens bidding elsewhere would hook a
 * seat that is not last to bid — a silently wrong rule — so reject it at the
 * deal. Checks both the protocol's `firstBidder` and the bidder the def's
 * `initialHandState` actually stamped (the two are separate code paths in a
 * def). Never fires for a shipped game (C7).
 */
function assertHookRuleInvariant(def: GameDef, dealer: SeatIndex, phase: HandPhase): void {
  if (!def.bidding?.hookRule) return;
  const expected = ((dealer + 1) % (def.seatCount ?? 4)) as SeatIndex;
  const declared = def.bidding.firstBidder({ dealer });
  if (declared !== expected) {
    throw new Error(
      `dealHand: ${def.id} has hookRule but bidding.firstBidder is seat ${declared} for dealer ${dealer}; ` +
        `the hook requires the first bidder to be dealer+1 (seat ${expected}) so the dealer bids last`,
    );
  }
  if (phase.kind === 'bidding' && phase.bidder !== expected) {
    throw new Error(
      `dealHand: ${def.id} has hookRule but its initial bidding phase opens with seat ${phase.bidder} for dealer ${dealer}; ` +
        `the hook requires the first bidder to be dealer+1 (seat ${expected}) so the dealer bids last`,
    );
  }
}

// ─── Move application ───────────────────────────────────────────────────────

export function applyMove(def: GameDef, state: HandState, move: Move): HandState {
  switch (move.kind) {
    case 'bid':
      return applyBid(def, state, move);
    case 'call':
      return applyCall(def, state, move);
    case 'trumpCall':
      return applyTrumpCall(def, state, move);
    case 'passSelect':
      return applyPassSelect(def, state, move);
    case 'play':
      return applyPlay(def, state, move);
    case 'claim':
      return applyClaim(def, state, move);
    case 'signal':
      return applySignal(def, state, move);
    case 'challenge':
      return applyChallenge(def, state, move);
  }
}

// ─── Challenging a sealed bid ───────────────────────────────────────────────

function applyChallenge(def: GameDef, state: HandState, move: { seat: SeatIndex; target: SeatIndex; bid: number }): HandState {
  const asMove = { kind: 'challenge', ...move } as Move;
  if (!def.challenge) throw new InvalidMoveError(`challenge: game ${def.id} has none`, asMove);
  if (state.phase.kind !== 'playing') throw new InvalidMoveError(`challenge: phase is ${state.phase.kind}`, asMove);
  if (state.phase.currentPlayer !== move.seat) {
    throw new InvalidMoveError(`challenge: out of turn (expected ${state.phase.currentPlayer})`, asMove);
  }
  const open = challengeOpen(def, state, move.seat);
  if (!open) throw new InvalidMoveError('challenge: none may be made now', asMove);
  if (!open.targets.includes(move.target)) throw new InvalidMoveError(`challenge: seat ${String(move.target)} holds no sealed bid`, asMove);
  // The most a seat could have bid: its hand as dealt (a challenge is made between tricks).
  const dealt = state.hands[move.target].length + state.completedTricks.length;
  const most = def.bidding ? def.bidding.maxBid(dealt) : dealt;
  if (!Number.isInteger(move.bid) || move.bid < 0 || move.bid > most) {
    throw new InvalidMoveError(`challenge: ${String(move.bid)} is not a bid`, asMove);
  }
  if (struckBid(state, move.target, move.bid)) throw new InvalidMoveError(`challenge: ${move.bid} was already named and was wrong`, asMove);
  const right = state.bids[move.target] === move.bid;
  const made: Challenge = {
    by: move.seat,
    target: move.target,
    bid: move.bid,
    right,
    stake: open.stake,
    trick: state.completedTricks.length + 1,
    // What it moves, where the def's odds make that other than the stake.
    ...((right ? open.wins : open.loses) !== open.stake ? { pays: right ? open.wins : open.loses } : {}),
  };
  return {
    ...state,
    challenges: [...(state.challenges ?? []), made],
    // A bid named rightly lies face up from here on.
    ...(right && state.hiddenBids ? { hiddenBids: setSeat(state.hiddenBids, move.target, false) } : {}),
  };
}

// ─── Co-operative briefing: claims and signals ──────────────────────────────

const unclaimed = (coop: CoopState): number => coop.tasks.filter((t) => t.claimable && t.owner === null && t.status === 'open').length;

/** The seat a co-operative hand turns on: the def's first leader (The Muted Horn's Postmaster). */
function coopLeader(def: GameDef, state: HandState): SeatIndex {
  return holdingLeader(state.hands, def.firstLeader({ hands: state.hands, dealer: state.dealer, contract: null }));
}

/** Open the briefing at its claim step, or pass straight on when no task is there to claim. */
function openBriefing(def: GameDef, state: HandState): HandState {
  if (!def.coop || !state.coop) throw new Error(`briefing: ${def.id} has no co-operative protocol or dealt no tasks`);
  return claimTurn(def, state, coopLeader(def, state));
}

/** The claim round at `seat`, passing over a seat that may take nothing; on to the signals when nobody may. */
function claimTurn(def: GameDef, state: HandState, seat: SeatIndex): HandState {
  const open = state.coop ? unclaimed(state.coop) : 0;
  if (open > 0) {
    let s = seat;
    for (let k = 0; k < state.hands.length; k++) {
      if (state.hands[s].length > 0 && def.coop!.claims(state, s).length > 0) {
        return { ...state, phase: { kind: 'briefing', step: 'claim', toAct: s, left: open } };
      }
      s = seatAfter(s, state.hands.length);
    }
  }
  return afterClaims(def, state);
}

/** Every task is taken: judge once (a claim can already settle a task), then the signal round. */
function afterClaims(def: GameDef, state: HandState): HandState {
  const coop = def.coop!.judge(state);
  const judged: HandState = { ...state, coop };
  if (coop.result !== 'open') return scoreNow(def, judged);
  const seats = seatsOf(state.hands).filter((s) => state.hands[s].length > 0).length;
  return signalTurn(def, judged, coopLeader(def, judged), seats);
}

/** The signal round at `seat` with `left` seats still to answer, passing over a seat with nothing to send. */
function signalTurn(def: GameDef, state: HandState, seat: SeatIndex, left: number): HandState {
  let s = seat;
  let n = left;
  while (n > 0) {
    if (state.coop && maySignal(state.coop, s) && def.coop!.signalable(state, s).length > 0) {
      return { ...state, phase: { kind: 'briefing', step: 'signal', toAct: s, left: n } };
    }
    n--;
    if (n > 0) s = nextHolding(s, (x) => state.hands[x].length > 0, state.hands.length);
  }
  return startPlaying(def, state);
}

/** Score a hand as it stands (a co-operative hand whose tasks are settled). */
function scoreNow(def: GameDef, state: HandState): HandState {
  const preScoring: HandState = { ...state, phase: { kind: 'scoring', result: ZERO_SCORE_RESULT } };
  return { ...preScoring, phase: { kind: 'scoring', result: def.scoring(preScoring) } };
}

function applyClaim(def: GameDef, state: HandState, move: { seat: SeatIndex; task: number; value?: number }): HandState {
  const asMove = { kind: 'claim', ...move } as Move;
  const phase = state.phase;
  if (phase.kind !== 'briefing' || phase.step !== 'claim' || !def.coop || !state.coop) {
    throw new InvalidMoveError(`claim: phase is ${phase.kind}, not the briefing's claim step`, asMove);
  }
  if (phase.toAct !== move.seat) throw new InvalidMoveError(`claim: out of turn (expected ${phase.toAct})`, asMove);
  const task = Number.isInteger(move.task) ? state.coop.tasks[move.task] : undefined;
  if (!task || !task.claimable || task.owner !== null || task.status !== 'open') {
    throw new InvalidMoveError(`claim: task ${move.task} is not open to claim`, asMove);
  }
  if (!def.coop.claims(state, move.seat).some((c) => c.task === move.task && c.value === move.value)) {
    throw new InvalidMoveError(`claim: seat ${move.seat} may not take task ${move.task}${move.value !== undefined ? ` with ${move.value}` : ''}`, asMove);
  }
  const taken: Task = { ...task, owner: move.seat, ...(move.value !== undefined ? { value: move.value } : {}) };
  const coop: CoopState = { ...state.coop, tasks: state.coop.tasks.map((t, i) => (i === move.task ? taken : t)) };
  return claimTurn(def, { ...state, coop }, seatAfter(move.seat, state.hands.length));
}

function applySignal(def: GameDef, state: HandState, move: { seat: SeatIndex; card: Card | null }): HandState {
  const asMove = { kind: 'signal', ...move } as Move;
  const phase = state.phase;
  if (!def.coop || !state.coop) throw new InvalidMoveError('signal: not a co-operative hand', asMove);
  const briefing = phase.kind === 'briefing' && phase.step === 'signal';
  if (!briefing && phase.kind !== 'playing') {
    throw new InvalidMoveError(`signal: phase is ${phase.kind}`, asMove);
  }
  const onTurn = phase.kind === 'briefing' ? phase.toAct : phase.kind === 'playing' ? phase.currentPlayer : null;
  if (onTurn !== move.seat) throw new InvalidMoveError(`signal: out of turn (expected ${String(onTurn)})`, asMove);
  const pass = (after: HandState): HandState =>
    phase.kind === 'briefing'
      ? signalTurn(def, after, phase.left > 1 ? nextHolding(move.seat, (x) => state.hands[x].length > 0, state.hands.length) : move.seat, phase.left - 1)
      : after;
  if (move.card === null) {
    if (!briefing) throw new InvalidMoveError('signal: nothing to hold back during play', asMove);
    return pass(state);
  }
  if (!maySignal(state.coop, move.seat)) throw new InvalidMoveError('signal: no signal left to send', asMove);
  // The engine's own card object, as in applyPlay: never the client's.
  const card = def.coop.signalable(state, move.seat).find((c) => c.id === move.card!.id);
  if (card === undefined) throw new InvalidMoveError(`signal: ${move.card.id} may not be shown`, asMove);
  const says = def.coop.signalSays?.(state, move.seat, card) ?? {};
  const played =
    state.completedTricks.reduce((n, t) => n + t.plays.filter((p) => p.seat === move.seat).length, 0) +
    (phase.kind === 'playing' ? phase.trick.plays.filter((p) => p.seat === move.seat).length : 0);
  const signal: Signal = {
    card,
    ...(says.tag !== undefined ? { tag: says.tag } : {}),
    ...(says.count !== undefined ? { count: says.count } : {}),
    played,
  };
  const coop: CoopState = {
    ...state.coop,
    signals: setSeat(state.coop.signals, move.seat, [...state.coop.signals[move.seat], signal]),
    signalsLeft: setSeat(state.coop.signalsLeft, move.seat, state.coop.signalsLeft[move.seat] - 1),
    ...(state.coop.signalPool !== undefined ? { signalPool: state.coop.signalPool - 1 } : {}),
  };
  return pass({ ...state, coop });
}

// ─── Bidding ────────────────────────────────────────────────────────────────

function applyBid(
  def: GameDef,
  state: HandState,
  given: { seat: SeatIndex; bid: number; blind?: 'declare' | 'look' },
): HandState {
  let move = given;
  if (state.phase.kind !== 'bidding') {
    throw new InvalidMoveError(`bid: phase is ${state.phase.kind}, not bidding`, move as Move);
  }
  if (!def.bidding) {
    throw new InvalidMoveError(`bid: game ${def.id} has no bidding`, move as Move);
  }
  if (state.phase.bidder !== move.seat) {
    throw new InvalidMoveError(`bid: out of turn (expected seat ${state.phase.bidder})`, move as Move);
  }
  const { hookForbidden } = state.phase;
  // Blind bidding (Spades' blind nil): a seat still offered it has not seen
  // its cards, so its only answers are to bid blind or to look; looking keeps
  // it on turn. Nobody else may send either.
  const offered = state.blind?.open[move.seat] === true && def.bidding.blind !== undefined;
  if (move.blind !== undefined) {
    if (!offered || !state.blind || !def.bidding.blind) {
      throw new InvalidMoveError('bid: no blind bid is on offer to this seat', move as Move);
    }
    if (move.blind !== 'declare' && move.blind !== 'look') {
      throw new InvalidMoveError(`bid: unknown blind answer ${String(move.blind)}`, move as Move);
    }
    const blind = { ...state.blind, open: setSeat(state.blind.open, move.seat, false) };
    if (move.blind === 'look') return { ...state, blind };
    state = { ...state, blind: { ...blind, declared: setSeat(blind.declared, move.seat, true) } };
    move = { seat: move.seat, bid: def.bidding.blind.bid };
  } else if (offered) {
    throw new InvalidMoveError('bid: bid blind or look at the cards first', move as Move);
  }
  // Current hand size — during bidding all hands are equal, so any seat works.
  const currentHandSize = state.hands[move.seat].length;
  const maxBid = def.bidding.maxBid(currentHandSize);
  // Bids are whole trick counts. Only the wire schema enforced this before, so
  // an in-process caller (bot, direct engine use, useMatch.submit) could commit
  // a fractional or NaN bid — which then dodges the hook rule's equality check
  // and can never be "hit" (tricks === bid is always false). Reject it here so
  // every path is guarded. (NaN fails Number.isInteger, so it's caught too.)
  if (!Number.isInteger(move.bid)) {
    throw new InvalidMoveError(`bid: ${move.bid} is not a whole number of tricks`, move as Move);
  }
  if (move.bid < 0 || move.bid > maxBid) {
    throw new InvalidMoveError(`bid: ${move.bid} outside [0, ${maxBid}]`, move as Move);
  }
  if (hookForbidden !== null && move.bid === hookForbidden) {
    throw new InvalidMoveError(`bid: ${move.bid} is forbidden by hook rule`, move as Move);
  }

  const bids = setSeat(state.bids, move.seat, move.bid);
  // The next seat that holds cards: the empty chair of a three-player table never bids.
  const holds = (s: SeatIndex): boolean => state.hands[s].length > 0;
  const allBid = seatsOf(bids).every((s) => bids[s] !== null || !holds(s));
  const nextSeat = allBid ? move.seat : nextHolding(move.seat, holds, bids.length);

  if (allBid) {
    return advanceFromBidding(def, { ...state, bids });
  }

  const nextHookForbidden = computeHookForbidden(def, bids, nextSeat, state.dealer, currentHandSize);
  const nextPhase: HandPhase = {
    kind: 'bidding',
    bidder: nextSeat,
    bids,
    hookForbidden: nextHookForbidden,
  };
  return { ...state, bids, phase: nextPhase };
}

function computeHookForbidden(
  def: GameDef,
  bids: readonly (number | null)[],
  nextBidder: SeatIndex,
  dealer: SeatIndex,
  handSize: number,
): number | null {
  if (!def.bidding?.hookRule) return null;
  if (nextBidder !== dealer) return null;
  const sumSoFar = bids.reduce<number>((s, b) => s + (b ?? 0), 0);
  const forbidden = handSize - sumSoFar;
  return forbidden >= 0 && forbidden <= handSize ? forbidden : null;
}

// ─── Auction (Bridge) ───────────────────────────────────────────────────────
//
// The auction is a distinct phase from single-round `bidding`. The engine's role
// is generic orchestration: it guards turn order, asks `def.auction` whether a
// call is legal / the auction is complete, folds the call into the phase, and on
// completion asks the def to derive the contract. All Bridge-specific knowledge
// (bid ordering, declarer = first-of-side-to-name-strain) lives behind the
// AuctionProtocol; the engine never branches on game identity.

function applyCall(def: GameDef, state: HandState, move: { seat: SeatIndex; call: Call }): HandState {
  if (state.phase.kind !== 'auction') {
    throw new InvalidMoveError(`call: phase is ${state.phase.kind}, not auction`, move as Move);
  }
  if (!def.auction) {
    throw new InvalidMoveError(`call: game ${def.id} has no auction`, move as Move);
  }
  // A game with no fixed sides (Skat) has no pairing; its protocol ignores the side.
  const pairs = auctionPairs(def);
  const phase = state.phase;
  if (phase.toCall !== move.seat) {
    throw new InvalidMoveError(`call: out of turn (expected seat ${phase.toCall})`, move as Move);
  }
  const side = teamOf(pairs, move.seat);
  if (!def.auction.isLegalCall(phase, move.call, side, state.houseRules)) {
    throw new InvalidMoveError(`call: ${describeCall(move.call)} is not legal`, move as Move);
  }

  const folded = foldCall(phase, { seat: move.seat, call: move.call });
  // Five Hundred skips seats that have passed out of the auction.
  const nextPhase = def.auction.nextCaller ? { ...folded, toCall: def.auction.nextCaller(folded) } : folded;

  if (def.auction.isComplete(nextPhase)) {
    const contract = def.auction.deriveContract(nextPhase.calls, pairs);
    return advanceFromAuction(def, { ...state, phase: nextPhase }, contract);
  }
  return { ...state, phase: nextPhase };
}

/**
 * Fold a call into the auction phase. Generic: it interprets the call against
 * the phase shape (standingBid / doubling / consecutivePasses) without any
 * bid-ordering knowledge — ordering only governs *legality*, which the protocol
 * already checked. A bid resets doubling and the pass count; double/redouble set
 * the doubling state and reset the pass count; a pass increments it.
 */
function foldCall(phase: AuctionPhase, sc: SeatedCall): AuctionPhase {
  const calls = [...phase.calls, sc];
  const toCall = ((sc.seat + 1) % 4) as SeatIndex;
  switch (sc.call.kind) {
    case 'bid':
      return {
        kind: 'auction',
        toCall,
        calls,
        standingBid: {
          level: sc.call.level,
          strain: sc.call.strain,
          by: sc.seat,
          ...(sc.call.misere ? { misere: sc.call.misere } : {}),
        },
        doubling: 'none',
        consecutivePasses: 0,
      };
    case 'double':
      return { ...phase, toCall, calls, doubling: 'doubled', consecutivePasses: 0 };
    case 'redouble':
      return { ...phase, toCall, calls, doubling: 'redoubled', consecutivePasses: 0 };
    case 'pass':
      return { ...phase, toCall, calls, consecutivePasses: phase.consecutivePasses + 1 };
  }
}

function describeCall(call: Call): string {
  switch (call.kind) {
    case 'bid':
      return `${call.level}${call.strain}`;
    case 'pass':
      return 'pass';
    case 'double':
      return 'double';
    case 'redouble':
      return 'redouble';
  }
}

const ZERO_SCORE_RESULT: HandScoreResult = {
  handScores: [0, 0, 0, 0],
  raw: [0, 0, 0, 0],
  floored: [false, false, false, false],
  breakdown: [{ passedOut: true }, { passedOut: true }, { passedOut: true }, { passedOut: true }],
};

function advanceFromAuction(def: GameDef, state: HandState, contract: Contract | null): HandState {
  // Preserve the completed auction so the UI can show who bid what for the rest
  // of the hand. The live `calls` only exist on the auction phase, which is about
  // to be replaced by 'playing' / 'scoring'.
  const auctionRecord: readonly SeatedCall[] =
    state.phase.kind === 'auction' ? state.phase.calls : state.auctionRecord ?? [];
  // Passed-out hand (no contract): still run the def's scoring pipeline rather
  // than short-circuiting to a hard zero. Raw-point Bridge scores it as a 0-0
  // wash (bridgeScoring's `!contract` branch), but Bridge (IMPs) scores a
  // passed-out board against an estimated par (bridgeImpScoring) so leaving a
  // makeable game unbid still concedes IMPs — hard-coding ZERO_SCORE_RESULT here
  // made that documented behavior unreachable. No redeal in v1 (STAGE6 D7).
  if (contract === null) {
    // Skat's Ramsch house rule: a hand nobody bid on is played out, every seat for itself.
    if (def.auction?.passedOutPlays?.(state.houseRules)) {
      return startPlaying(def, { ...state, contract: null, auctionRecord });
    }
    const preScoring: HandState = {
      ...state,
      contract: null,
      auctionRecord,
      phase: { kind: 'scoring', result: ZERO_SCORE_RESULT },
    };
    return { ...preScoring, phase: { kind: 'scoring', result: def.scoring(preScoring) } };
  }
  const trumpSuit = contract.strain === 'notrump' ? null : contract.strain;
  // Resolve the declaring side's vulnerability from this board's vulnerability
  // (stamped at deal time) — game-agnostic via def.partnerships (pair 0 = N-S).
  const vul = state.vulnerability ?? { ns: false, ew: false };
  const declarerSide = def.partnerships ? teamOf(def.partnerships, contract.declarer) : 0;
  const declarerVulnerable = declarerSide === 0 ? vul.ns : vul.ew;
  // A seat the contract leaves out of the play (Five Hundred: a misère
  // bidder's partner): its cards are set aside, unseen, and it sits out.
  const out = def.auction?.sitsOut?.(contract) ?? null;
  const withContract: HandState = {
    ...state,
    trump: { suit: trumpSuit, ineligible: null },
    contract,
    auctionRecord,
    declarerVulnerable,
    ...(out !== null
      ? {
          hands: setSeat(state.hands, out, []),
          seatsInPlay: setSeat(state.seatsInPlay ?? [true, true, true, true], out, false),
        }
      : {}),
  };
  // Honor any phase the def sequences between 'auction' and 'playing' (mirrors
  // advanceFromBidding). Bridge goes straight to 'playing'; the lookup keeps the
  // auction path from hard-coding that assumption.
  const idx = def.phaseSequence.indexOf('auction');
  const next = idx >= 0 ? def.phaseSequence[idx + 1] : undefined;
  if (next === 'trumpSelection' && def.auction?.declarerDeclares) {
    // Skat: the bid was only a number. Its winner announces the game, from
    // the hand as dealt or after taking the kitty (`names: 'game'`).
    return {
      ...withContract,
      maker: contract.declarer,
      phase: {
        kind: 'trumpSelection',
        toAct: contract.declarer,
        round: 1,
        passes: [],
        maker: contract.declarer,
        awaitingDiscard: false,
        namer: contract.declarer,
        names: 'game',
      },
    };
  }
  if (next === 'trumpSelection') {
    // Bid Whist: the winner first names what the bid left open (the trump
    // suit, or the direction of a no-trump bid), then takes the kitty.
    if (def.auction?.declarerNames && !(def.auction.kittyBeforeNaming && (state.kitty ?? []).length > 0)) {
      return {
        ...withContract,
        maker: contract.declarer,
        phase: {
          kind: 'trumpSelection',
          toAct: contract.declarer,
          round: 1,
          passes: [],
          maker: contract.declarer,
          awaitingDiscard: false,
          namer: contract.declarer,
          ...(contract.direction === undefined && !contract.trumpToName ? { names: 'direction' as const } : {}),
          ...((state.kitty ?? []).length > 0 ? { kittyNext: true as const } : {}),
        },
      };
    }
    return startKittyExchange(withContract, contract.declarer);
  }
  return next === 'passing' ? startPassing(def, withContract) : startPlaying(def, withContract);
}

/**
 * Five Hundred: the declarer takes the kitty (`HandState.kitty`) into hand and
 * must discard as many cards, one `discard` call at a time, in a
 * `trumpSelection` phase that only discards (Euchre's dealer pick-up, three
 * cards wide). The discards go back to `kitty`, which is never projected.
 */
function startKittyExchange(state: HandState, declarer: SeatIndex): HandState {
  const kitty = state.kitty ?? [];
  if (kitty.length === 0) throw new Error('startKittyExchange: no kitty to take');
  return {
    ...state,
    hands: setSeat(state.hands, declarer, [...state.hands[declarer], ...kitty]),
    kitty: [],
    kittySeenBy: declarer,
    maker: declarer,
    phase: {
      kind: 'trumpSelection',
      toAct: declarer,
      round: 1,
      passes: [],
      maker: declarer,
      awaitingDiscard: true,
      discards: kitty.length,
    },
  };
}

/** The contract once its winner has named the trump suit. */
function namedTrump(contract: Contract, suit: StandardSuit): Contract {
  const { trumpToName: _named, ...rest } = contract;
  return { ...rest, strain: suit };
}

// ─── Trump selection (Euchre) ───────────────────────────────────────────────
//
// Generic orchestration of the phase `modules/trumpSelection` describes: guard
// the turn and the legal set, fold the call, and on resolution stamp the maker
// and trump and start play. The turned card is `trump.flippedCard` throughout
// (public; `flippedCardHolder` is the dealer while it sits in their hand after
// an order-up, so a wire-fed bot's determinization seats it correctly).

function applyTrumpCall(def: GameDef, state: HandState, move: { seat: SeatIndex; call: TrumpCall }): HandState {
  if (state.phase.kind !== 'trumpSelection') {
    throw new InvalidMoveError(`trumpCall: phase is ${state.phase.kind}, not trumpSelection`, move as Move);
  }
  const phase = state.phase;
  if (phase.toAct !== move.seat) {
    throw new InvalidMoveError(`trumpCall: out of turn (expected seat ${phase.toAct})`, move as Move);
  }
  if (!isLegalTrumpCall(state, move.seat, move.call)) {
    throw new InvalidMoveError(`trumpCall: ${describeTrumpCall(move.call)} is not legal`, move as Move);
  }
  // Five Hundred's kitty exchange: discard one card per call until the hand
  // is back to its dealt size, then play (legalTrumpCalls offers only discards).
  if (phase.discards !== undefined && move.call.kind === 'discard') {
    const cardId = move.call.card.id;
    const card = state.hands[move.seat].find((c) => c.id === cardId)!;
    const discarded: HandState = {
      ...state,
      hands: setSeat(state.hands, move.seat, state.hands[move.seat].filter((c) => c.id !== cardId)),
      kitty: [...(state.kitty ?? []), card],
    };
    const left = phase.discards - 1;
    if (left > 0) return { ...discarded, phase: { ...phase, discards: left } };
    // Skat: with the kitty exchanged, the declarer still has the game to announce.
    if (phase.names === 'game') {
      const { discards: _done, ...rest } = phase;
      return { ...discarded, phase: { ...rest, awaitingDiscard: false } };
    }
    // Rook: the kitty came first; with the discards made, the winner names trumps.
    if (def.auction?.declarerNames && discarded.contract?.trumpToName) {
      return {
        ...discarded,
        phase: { kind: 'trumpSelection', toAct: move.seat, round: 1, passes: [], maker: move.seat, awaitingDiscard: false, namer: move.seat },
      };
    }
    return startPlaying(def, { ...discarded, phase: { ...phase, discards: 0, awaitingDiscard: false } });
  }
  // The challenge: each defender in turn doubles or passes; the declarer answers a double; then play.
  if (phase.challenge !== undefined && state.contract) {
    const contract = state.contract;
    if (move.call.kind === 'double') {
      return { ...state, contract: { ...contract, doubling: 'doubled' }, phase: { ...phase, toAct: contract.declarer, challenge: [] } };
    }
    if (move.call.kind === 'redouble') {
      const { challenge: _over, ...rest } = phase;
      return startPlaying(def, { ...state, contract: { ...contract, doubling: 'redoubled' }, phase: rest });
    }
    const [next, ...later] = phase.challenge;
    if (next !== undefined) return { ...state, phase: { ...phase, toAct: next, challenge: later } };
    const { challenge: _over, ...rest } = phase;
    return startPlaying(def, { ...state, phase: rest });
  }
  // Skat: the declarer takes the kitty and discards as many cards, then
  // comes back to announce; or announces, and play starts. A trump suit
  // becomes the contract's strain; an ouvert hand goes face up at once.
  if (phase.namer !== undefined && phase.names === 'game') {
    if (move.call.kind === 'takeKitty') {
      const kitty = state.kitty ?? [];
      return {
        ...state,
        hands: setSeat(state.hands, move.seat, [...state.hands[move.seat], ...kitty]),
        kitty: [],
        kittySeenBy: move.seat,
        phase: { ...phase, awaitingDiscard: true, discards: kitty.length },
      };
    }
    if (move.call.kind === 'declare' && state.contract) {
      const declared = canonicalDeclaration(move.call.declaration);
      const suit = isSuitGame(declared.game) ? declared.game : null;
      const announced: HandState = {
        ...state,
        trump: { suit, ineligible: null },
        contract: { ...state.contract, strain: suit ?? 'notrump', declared },
        ...(declared.ouvert ? { exposedSeat: move.seat } : {}),
        phase: { ...phase, maker: move.seat },
      };
      if (!def.auction?.challenge?.(state.houseRules)) return startPlaying(def, announced);
      // The defenders are asked in turn, the one on the declarer's left first.
      const [first, ...later] = playingSeats(def)
        .map((_, i, seats) => seats[(seats.indexOf(move.seat) + 1 + i) % seats.length]!)
        .filter((s) => s !== move.seat);
      if (first === undefined) return startPlaying(def, announced);
      return { ...announced, phase: { ...phase, maker: move.seat, toAct: first, challenge: later } };
    }
    throw new InvalidMoveError('trumpCall: announce a game or take the kitty', move as Move);
  }
  // Knockout Whist: the namer names any suit; there is no turned card. Bid
  // Whist: the suit becomes the contract's strain, or (a no-trump bid) the
  // direction is written onto the contract; then the kitty, if one waits.
  if (phase.namer !== undefined && (move.call.kind === 'name' || move.call.kind === 'direction')) {
    const named: HandState =
      move.call.kind === 'name'
        ? {
            ...state,
            trump: { ...state.trump, suit: move.call.suit, ineligible: null },
            maker: move.seat,
            ...(state.contract ? { contract: namedTrump(state.contract, move.call.suit) } : {}),
          }
        : { ...state, maker: move.seat, ...(state.contract ? { contract: { ...state.contract, direction: move.call.direction } } : {}) };
    if (phase.kittyNext) return startKittyExchange(named, move.seat);
    // A pass that follows the naming (Pinochle: partner to bidder and back).
    if (def.phaseSequence[def.phaseSequence.indexOf('trumpSelection') + 1] === 'passing') {
      return startPassing(def, { ...named, phase: { ...phase, maker: move.seat } });
    }
    // A game that bids after trump is known (Wizard: the dealer names it when
    // a Wizard is turned) goes on to its bidding; otherwise play starts.
    if (def.bidding && def.phaseSequence.includes('bidding')) {
      return {
        ...named,
        phase: { kind: 'bidding', bidder: holdingLeader(state.hands, def.bidding.firstBidder({ dealer: state.dealer })), bids: fillSeats(state.hands.length, () => null), hookForbidden: null },
      };
    }
    return startPlaying(def, { ...named, phase: { ...phase, maker: move.seat } });
  }
  const turned = state.trump.flippedCard;
  if (!turned) {
    throw new InvalidMoveError(`trumpCall: ${def.id} dealt no turned card`, move as Move);
  }
  const dealer = state.dealer;
  const next = ((move.seat + 1) % 4) as SeatIndex;
  switch (move.call.kind) {
    case 'pass': {
      const passes = [...phase.passes, move.seat];
      if (passes.length < 4) return { ...state, phase: { ...phase, toAct: next, passes } };
      // Everyone passed the turned card: turn it down, its suit is out.
      return {
        ...state,
        trump: { suit: null, ineligible: turned.suit, flippedCard: turned },
        phase: { ...phase, toAct: ((dealer + 1) % 4) as SeatIndex, round: 2, passes: [] },
      };
    }
    case 'orderUp': {
      // Ordered up alone by the dealer's partner: the dealer sits out, and the turned card with them.
      if (move.call.alone && dealer === (move.seat + 2) % 4) {
        const resolved: HandState = { ...state, trump: { suit: turned.suit, ineligible: null, flippedCard: turned }, maker: move.seat };
        return startPlaying(def, sitPartnerOut({ ...resolved, phase: { ...phase, maker: move.seat } }, move.seat));
      }
      // The dealer picks the turned card up and must discard one of six.
      const dealerHand = [...state.hands[dealer], turned];
      if (move.call.alone) {
        return {
          ...state,
          hands: setSeat(state.hands, dealer, dealerHand),
          trump: { suit: turned.suit, ineligible: null, flippedCard: turned, flippedCardHolder: dealer },
          phase: { ...phase, toAct: dealer, maker: move.seat, awaitingDiscard: true, alone: true },
        };
      }
      return {
        ...state,
        hands: setSeat(state.hands, dealer, dealerHand),
        trump: { suit: turned.suit, ineligible: null, flippedCard: turned, flippedCardHolder: dealer },
        phase: { ...phase, toAct: dealer, maker: move.seat, awaitingDiscard: true },
      };
    }
    case 'discard': {
      const cardId = move.call.card.id;
      const hand = state.hands[dealer].filter((c) => c.id !== cardId);
      // Discarding the turned card itself sends it back out of play: still
      // public (excluded from every unseen pool), but no hand holds it.
      const holder = cardId === turned.id ? {} : { flippedCardHolder: dealer };
      const resolved: HandState = {
        ...state,
        hands: setSeat(state.hands, dealer, hand),
        trump: { suit: state.trump.suit, ineligible: null, flippedCard: turned, ...holder },
        maker: phase.maker,
      };
      const { alone, ...rest } = phase;
      const ready: HandState = { ...resolved, phase: { ...rest, awaitingDiscard: false } };
      return startPlaying(def, alone && phase.maker !== null ? sitPartnerOut(ready, phase.maker) : ready);
    }
    case 'name': {
      const resolved: HandState = {
        ...state,
        trump: { suit: move.call.suit, ineligible: null, flippedCard: turned },
        maker: move.seat,
      };
      const ready: HandState = { ...resolved, phase: { ...phase, maker: move.seat } };
      return startPlaying(def, move.call.alone ? sitPartnerOut(ready, move.seat) : ready);
    }
    case 'direction':
    case 'takeKitty':
    case 'declare':
    case 'double':
    case 'redouble':
      // Only a namer names a direction or a game, and only a challenge doubles (handled above); isLegalTrumpCall has already refused it here.
      throw new InvalidMoveError('trumpCall: nothing to name here', move as Move);
  }
}

// ─── Passing ────────────────────────────────────────────────────────────────

function applyPassSelect(
  def: GameDef,
  state: HandState,
  move: { seat: SeatIndex; cards: readonly Card[]; premium?: Premium },
): HandState {
  if (state.phase.kind !== 'passing') {
    throw new InvalidMoveError(`pass: phase is ${state.phase.kind}, not passing`, move as Move);
  }
  if (!def.passing) {
    throw new InvalidMoveError(`pass: game ${def.id} has no passing`, move as Move);
  }
  const discarding = state.phase.pass.direction === 'discard';
  if (move.premium !== undefined && !(discarding && def.passing.premiums)) {
    throw new InvalidMoveError(`pass: ${def.id} takes no premium with this pass`, move as Move);
  }
  if (move.premium !== undefined && move.premium !== 'declare' && move.premium !== 'reveal') {
    throw new InvalidMoveError(`pass: unknown premium ${String(move.premium)}`, move as Move);
  }
  if (move.cards.length !== def.passing.passSize) {
    throw new InvalidMoveError(
      `pass: expected ${def.passing.passSize} cards, got ${move.cards.length}`, move as Move,
    );
  }
  // Commit-once: a seat that has already selected its pass may not overwrite it
  // before the swap resolves. Bidding gets this for free from its turn cursor;
  // passing is simultaneous, so guard it explicitly (matches the projection,
  // which shows a committed seat as locked).
  if (state.phase.pass.selections[move.seat] !== null) {
    throw new InvalidMoveError('pass: seat has already committed its selection', move as Move);
  }
  const hand = state.hands[move.seat];
  const byId = new Map(hand.map((c) => [c.id, c]));
  // Validate membership AND uniqueness, and canonicalize to the engine's own
  // card objects (by id). Without the uniqueness check a client could pass the
  // same id N times: performPassSwap removes it once (via a Set) but
  // distributes the whole array, duplicating the card and inflating the deck
  // past 52 — corrupting every id-keyed Set/Map downstream. And as in
  // applyPlay, rebuilding from the hand prevents a forged suit/rank from
  // travelling to the receiver.
  const seen = new Set<string>();
  const cards: Card[] = [];
  for (const c of move.cards) {
    const canonical = byId.get(c.id);
    if (canonical === undefined) {
      throw new InvalidMoveError(`pass: ${c.id} not in seat ${move.seat}'s hand`, move as Move);
    }
    if (seen.has(c.id)) {
      throw new InvalidMoveError(`pass: duplicate card ${c.id} in selection`, move as Move);
    }
    seen.add(c.id);
    cards.push(canonical);
  }

  const selections = setSeat(state.phase.pass.selections, move.seat, cards);
  const premiums = state.phase.pass.premiums
    ? { premiums: setSeat(state.phase.pass.premiums, move.seat, move.premium ?? null) }
    : {};
  const pass: PassingState = { ...state.phase.pass, selections, ...premiums };
  const allSelected = selections.every((s) => s !== null);

  if (allSelected) {
    return pass.direction === 'discard' ? performDiscard(def, state, pass) : pass.direction === 'hide' ? performHide(def, state, pass) : performPassSwap(def, state, pass);
  }

  return {
    ...state,
    phase: { kind: 'passing', pass },
  };
}

/**
 * The premium that stands among the seats' intents: a reveal beats a
 * declaration wherever it sits; among equals, the seat nearest the dealer's
 * left wins and the dealer comes last. Calling in turn with one call each
 * gives the same result whenever every seat calls what it intends.
 */
export function resolvePremium(premiums: SeatTuple<Premium | null>, dealer: SeatIndex): PremiumBid | null {
  let best: PremiumBid | null = null;
  const N = premiums.length;
  for (let k = 1; k <= N; k++) {
    const seat = seatAfter(dealer, N, k);
    const kind = premiums[seat];
    if (kind === null) continue;
    if (best === null || (kind === 'reveal' && best.kind === 'declare')) best = { seat, kind };
  }
  return best;
}

/**
 * Bid-by-discard (Ninety-Nine): every seat's selection leaves its hand face
 * down, and its suits set the seat's bid (`passing.bidOf`). Bids stay secret
 * (`hiddenBids`) except the premium seat's: a declarer's bid-cards are public,
 * and a revealer's whole hand is exposed for the hand (`exposedSeat`, the
 * projection's one sanctioned exposure, as for Bridge's dummy).
 */
function performDiscard(def: GameDef, state: HandState, pass: PassingState): HandState {
  const bidOf = def.passing?.bidOf;
  if (!bidOf) throw new Error(`performDiscard: ${def.id} has a discard pass but no bidOf`);
  const inPlay = mapSeats(state.hands, (h) => h.length > 0);
  const hands = mapSeats(state.hands, (h, seat) => {
    const ids = new Set((pass.selections[seat] ?? []).map((c) => c.id));
    return h.filter((c) => !ids.has(c.id));
  });
  const discards = mapSeats(pass.selections, (sel, seat) => (inPlay[seat] ? sel ?? [] : null));
  const bids = mapSeats(discards, (d) => (d === null ? null : bidOf(d)));
  const premium = pass.premiums ? resolvePremium(pass.premiums, state.dealer) : null;
  const hiddenBids = mapSeats(inPlay, (p, seat) => p && premium?.seat !== seat);
  return startPlaying(def, {
    ...state,
    hands,
    bids,
    discards,
    hiddenBids,
    premium,
    ...(premium?.kind === 'reveal' ? { exposedSeat: premium.seat } : {}),
  });
}

/**
 * A card turned face down (Under the Rose): every seat's selection stays in
 * its hand, known only to its owner until it is played (`HandState.faceDown`),
 * and the hands of a def that plays face up are opened now, not at the deal:
 * a seat chooses having seen only its own cards. Then the next phase.
 */
function performHide(def: GameDef, state: HandState, pass: PassingState): HandState {
  const hidden: HandState = {
    ...state,
    faceDown: mapSeats(pass.selections, (sel) => sel?.[0]?.id ?? null),
    ...(def.openHands ? { openHands: true as const } : {}),
  };
  if (def.phaseSequence[def.phaseSequence.indexOf('passing') + 1] === 'bidding' && def.bidding) {
    return {
      ...hidden,
      phase: { kind: 'bidding', bidder: holdingLeader(state.hands, def.bidding.firstBidder({ dealer: state.dealer })), bids: fillSeats(state.hands.length, () => null), hookForbidden: null },
    };
  }
  return startPlaying(def, hidden);
}

function performPassSwap(def: GameDef, state: HandState, pass: PassingState): HandState {
  // Receiver mapping is derived from direction. Left and right step past a
  // seat that holds no cards (the empty chair of a three-player table), so
  // the pass goes to the next player that way, never into the chair.
  const holds = (s: SeatIndex): boolean => state.hands[s].length > 0;
  const step = (passer: SeatIndex, by: 1 | 3): SeatIndex => {
    const N = state.hands.length;
    let s = seatAfter(passer, N, by === 1 ? 1 : N - 1);
    while (!holds(s) && s !== passer) s = seatAfter(s, N, by === 1 ? 1 : N - 1);
    return s;
  };
  const receiver = (passer: SeatIndex): SeatIndex => {
    switch (pass.direction) {
      case 'left': return step(passer, 1);
      case 'right': return step(passer, 3);
      case 'across': return seatAfter(passer, state.hands.length, state.hands.length / 2);
      case 'none':
      case 'hide':
      case 'discard': return passer;
    }
  };

  // Two-phase swap: first remove each seat's selected cards, then distribute
  // to receivers. Done as a fresh tuple build so the engine never mutates
  // state.hands.
  const minusSelections: SeatTuple<Card[]> = mapSeats(state.hands, (h, seat) => {
    const selected = pass.selections[seat] ?? [];
    const selectedIds = new Set(selected.map((c) => c.id));
    return [...h].filter((c) => !selectedIds.has(c.id));
  });
  for (const seat of seatsOf(state.hands)) {
    const selected = pass.selections[seat] ?? [];
    const target = receiver(seat);
    minusSelections[target].push(...selected);
  }

  // Record each seat's outgoing pass (canonical card objects, which are the very
  // cards now sitting in the receiver's hand). Kept on HandState for the rest of
  // the hand so imperfect-information bots know where their own passed cards went
  // — see `PassRecord` and `determinize`. A self-directed pass (only possible via
  // a 'none' direction, which never enters the passing phase) records nothing.
  // A second round (Pinochle's return pass) keeps the first round's records.
  const passLog: SeatTuple<PassRecord | null> = mapSeats(pass.selections, (sel, seat) => {
    const target = receiver(seat);
    return sel && sel.length > 0 && target !== seat ? { to: target, cards: sel } : state.passLog?.[seat] ?? null;
  });

  const swapped: HandState = { ...state, hands: minusSelections, passLog };
  if (def.passing?.again?.(swapped)) return startPassing(def, swapped);
  // After pass, transition into 'playing'. firstLeader may now be a different
  // seat than pre-pass (Hearts: holder of 2♣ leads, which travels with the pass).
  return startPlaying(def, swapped);
}

// ─── Playing ────────────────────────────────────────────────────────────────

function applyPlay(def: GameDef, state: HandState, move: { seat: SeatIndex; card: Card; named?: Suit }): HandState {
  if (state.phase.kind !== 'playing') {
    throw new InvalidMoveError(`play: phase is ${state.phase.kind}, not playing`, move as Move);
  }
  if (state.phase.currentPlayer !== move.seat) {
    throw new InvalidMoveError(`play: out of turn (expected ${state.phase.currentPlayer})`, move as Move);
  }
  const legal = def.legalMoves(state, move.seat);
  // Match by id, then use the engine's OWN canonical card object — never the
  // client-supplied `move.card`. The wire schema validates a card's shape but
  // not that its suit/rank agree with its id, so a hostile client could send
  // e.g. { suit:'wizard', rank:15, id:'diamonds-13' } and corrupt lead-suit
  // and trick resolution. Canonicalizing here closes the hole for every caller
  // (engine, in-process server, and the network reducer via validateMove).
  const card = legal.find((c) => c.id === move.card.id);
  if (card === undefined) {
    throw new InvalidMoveError(`play: ${move.card.id} is not legal`, move as Move);
  }

  const newHands: SeatTuple<readonly Card[]> = setSeat(
    state.hands,
    move.seat,
    state.hands[move.seat].filter((c) => c.id !== card.id),
  );
  const newPlays: Play[] = [...state.phase.trick.plays, { seat: move.seat, card }];
  // A face-down card is face up once played.
  const turnedUp = state.faceDown && state.faceDown[move.seat] === card.id ? { faceDown: setSeat(state.faceDown, move.seat, null) } : {};
  // The def's card ranking (Euchre's bowers); the default is the printed suit
  // and rank, so every other game resolves tricks exactly as before.
  const ranking = rankingOf(def, state);
  // A lead that names the suit to follow (Five Hundred's joker at no-trumps):
  // the def lists the suits it may name, best first. A move that names none
  // takes the first, so a rollout or a fallback never has to know the rule.
  const nameable = state.phase.trick.plays.length === 0 ? (def.namedLead?.(state, move.seat, card) ?? null) : null;
  let named: Suit | null = null;
  if (nameable !== null && nameable.length > 0) {
    named = move.named ?? nameable[0]!;
    if (!nameable.includes(named)) {
      throw new InvalidMoveError(`play: ${named} may not be named for ${card.id}`, move as Move);
    }
  } else if (move.named !== undefined) {
    throw new InvalidMoveError(`play: ${card.id} names no suit here`, move as Move);
  }
  const newLeadSuit = named ?? nextLeadSuit(state.phase.trick.leadSuit, card, ranking, state.trump.suit);

  // Bridge: the opening lead (first play of the playing phase) exposes the
  // dummy. We stamp a single engine-owned `exposedSeat` so the projection /
  // determinize / UI never re-derive (and desync) the exposure moment. Empty
  // for every non-auction game and every later play, so those paths are
  // byte-identical to before (the field stays absent / carried via `...state`).
  const exposedOverride =
    state.contract != null &&
    !state.contract.noDummy &&
    state.completedTricks.length === 0 &&
    state.phase.trick.plays.length === 0
      ? { exposedSeat: state.contract.dummy }
      : {};

  const upd = def.onCardPlayed({
    trump: state.trump,
    breakStatus: state.breakStatus,
    handNumber: state.handNumber,
    plays: newPlays,
    leadSuit: newLeadSuit,
    card,
  });

  // Trick complete? When every seat still holding cards has played to it.
  // With four equal hands that is the fourth play, as always; a seat that sits
  // the hand out (or has played its single dog's-life card) holds none.
  const yetToPlay = (s: SeatIndex) => newHands[s].length > 0 && !newPlays.some((p) => p.seat === s);
  if (!seatsOf(newHands).some(yetToPlay)) {
    const winner = determineWinner(newPlays, newLeadSuit, upd.trump.suit, ranking);
    const tricksPlayed = state.phase.tricksPlayed + 1;
    const cards = newPlays.map((p) => p.card);

    const newWonCards: SeatTuple<readonly Card[]> = setSeat(
      state.wonCards,
      winner,
      [...state.wonCards[winner], ...cards],
    );
    const completed: CompletedTrick = {
      plays: newPlays,
      leadSuit: newLeadSuit,
      trumpSuit: upd.trump.suit,
      winner,
    };

    const cardsOut = newHands.every((h) => h.length === 0);
    // A co-operative hand is judged after every trick, and ends as soon as its
    // tasks are settled (the last one met, or one become impossible).
    const judged: CoopState | undefined =
      def.coop && state.coop
        ? def.coop.judge({
            ...state,
            hands: newHands,
            wonCards: newWonCards,
            completedTricks: [...state.completedTricks, completed],
            phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: winner, tricksPlayed },
          })
        : undefined;
    if (judged && cardsOut && judged.result === 'open') {
      throw new Error(`applyPlay: ${def.id} left its tasks open with every card played`);
    }
    const coopUpd = judged ? { coop: judged } : {};
    const completed_ = [...state.completedTricks, completed];
    const preScoring: HandState = {
      ...state,
      ...exposedOverride,
    ...turnedUp,
      ...turnedUp,
      ...coopUpd,
      hands: newHands,
      wonCards: newWonCards,
      trump: upd.trump,
      breakStatus: upd.breakStatus,
      completedTricks: completed_,
      // Placeholder phase; we re-set it below once the result is computed.
      phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: winner, tricksPlayed },
    };
    // Over when the cards run out, when a co-operative hand's tasks are settled, or when this trick
    // settled it (a Skat null that took a trick).
    const handDone = cardsOut || (judged !== undefined && judged.result !== 'open') || def.settledInPlay?.(preScoring) === true;
    if (handDone) {
      const result = def.scoring(preScoring);
      // Secret bids (bid-by-discard) are shown once the hand is over.
      const shown = preScoring.hiddenBids ? { hiddenBids: mapSeats(preScoring.hiddenBids, () => false) } : {};
      return { ...preScoring, ...shown, phase: { kind: 'scoring', result } };
    }

    // A hand that goes face up after the first trick (Five Hundred's open misère).
    const faceUp =
      state.completedTricks.length === 0 && state.contract != null
        ? (def.auction?.exposedAfterFirstTrick?.(state.contract) ?? null)
        : null;
    return {
      ...state,
      ...exposedOverride,
    ...turnedUp,
      ...turnedUp,
      ...(faceUp !== null ? { exposedSeat: faceUp } : {}),
      ...coopUpd,
      hands: newHands,
      wonCards: newWonCards,
      trump: upd.trump,
      breakStatus: upd.breakStatus,
      completedTricks: [...state.completedTricks, completed],
      phase: {
        kind: 'playing',
        trick: { leadSuit: null, plays: [] },
        // The winner leads — unless they won with their last card (a seat on
        // its dog's life), when the lead passes to the next seat holding cards.
        currentPlayer: newHands[winner].length > 0 ? winner : nextHolding(winner, (x) => newHands[x].length > 0, newHands.length),
        tricksPlayed,
      },
    };
  }

  return {
    ...state,
    ...exposedOverride,
    ...turnedUp,
    hands: newHands,
    trump: upd.trump,
    breakStatus: upd.breakStatus,
    phase: {
      kind: 'playing',
      trick: { leadSuit: newLeadSuit, plays: newPlays },
      currentPlayer: nextHolding(move.seat, yetToPlay, newHands.length),
      tricksPlayed: state.phase.tricksPlayed,
    },
  };
}

/** `leader`, or the next seat holding cards when the leader sits the hand out (unequal deals). */
function holdingLeader(hands: SeatTuple<readonly Card[]>, leader: SeatIndex): SeatIndex {
  return hands[leader].length > 0 ? leader : nextHolding(leader, (s) => hands[s].length > 0, hands.length);
}

/** The first seat after `from`, clockwise, that satisfies `pred`. */
function nextHolding(from: SeatIndex, pred: (s: SeatIndex) => boolean, chairs: number): SeatIndex {
  for (let k = 1; k <= chairs; k++) {
    const s = seatAfter(from, chairs, k);
    if (pred(s)) return s;
  }
  throw new Error('nextHolding: no seat qualifies');
}

// ─── Phase transitions ──────────────────────────────────────────────────────

function advanceFromBidding(def: GameDef, state: HandState): HandState {
  // Bidding done → either passing (rare; not in current games) or playing.
  const idx = def.phaseSequence.indexOf('bidding');
  const next = idx >= 0 ? def.phaseSequence[idx + 1] : undefined;
  if (next === 'passing') return startPassing(def, state);
  return startPlaying(def, state);
}

function startPassing(def: GameDef, state: HandState): HandState {
  if (!def.passing) {
    throw new Error(`startPassing: ${def.id} has no passing protocol`);
  }
  const direction = def.passing.direction(state.handNumber, state);
  if (direction === 'none') {
    return startPlaying(def, state);
  }
  // A seat dealt nothing (the empty chair of a three-player table) has
  // nothing to pass: it is committed with an empty selection from the start.
  // So is a seat the def leaves out of this pass (`passers`).
  const passers = def.passing.passers?.(state);
  const selections = mapSeats(state.hands, (h, seat) => (h.length > 0 && (passers?.[seat] ?? true) ? null : []));
  const phase: HandPhase = {
    kind: 'passing',
    pass: {
      direction,
      selections,
      ...(direction === 'discard' && def.passing.premiums ? { premiums: fillSeats<Premium | null>(state.hands.length, () => null) } : {}),
    },
  };
  return { ...state, phase };
}

function startPlaying(def: GameDef, dealt: HandState): HandState {
  // Meld (Pinochle): every seat's is on the table before the first lead, and
  // may already settle the hand (a bid out of reach is scored unplayed).
  const state: HandState = def.meld ? { ...dealt, melds: def.meld(dealt) } : dealt;
  if (def.settledBeforePlay?.(state)) {
    const preScoring: HandState = { ...state, phase: { kind: 'scoring', result: ZERO_SCORE_RESULT } };
    return { ...preScoring, phase: { kind: 'scoring', result: def.scoring(preScoring) } };
  }
  const leader = def.firstLeader({
    hands: state.hands,
    dealer: state.dealer,
    contract: state.contract ?? null,
    ...(state.maker !== undefined ? { maker: state.maker } : {}),
  });
  const phase: HandPhase = {
    kind: 'playing',
    trick: { leadSuit: null, plays: [] },
    currentPlayer: holdingLeader(state.hands, leader),
    tricksPlayed: 0,
  };
  return { ...state, phase };
}

// ─── Match progression ──────────────────────────────────────────────────────

export function finalizeHand(def: GameDef, state: HandState, match: MatchState): MatchState {
  if (state.phase.kind !== 'scoring') {
    throw new Error('finalizeHand: hand is not in scoring phase');
  }
  const result = state.phase.result;
  const summed: SeatTuple<number> = mapSeats(
    match.cumulativeScores,
    (s, seat) => s + result.handScores[seat],
  );
  // Optional cross-hand hook (Spades sandbags): may carry an accumulator and
  // adjust the summed cumulative. Absent for every other game, so the fold stays
  // the plain sum and no `aux` key is added.
  let cumulative = summed;
  let aux = match.aux;
  let declared: readonly SeatIndex[] | null | undefined;
  if (def.finalizeMatch) {
    const out = def.finalizeMatch({
      aux: match.aux,
      hand: state,
      handScores: result.handScores,
      cumulative: summed,
      targetScore: match.targetScore,
    });
    aux = out.aux;
    declared = out.winners;
    if (out.scoreDelta) {
      const delta = out.scoreDelta;
      cumulative = mapSeats(summed, (s, seat) => s + (delta[seat] ?? 0));
    }
  }
  // Shed IEEE-754 drift from the running total. The IMP-scored Bridge variant
  // contributes one-decimal values (modules/scoring.ts `impScale`), whose float
  // sums can land a hair below an integer target — e.g. 6.6 + 11.2 + 12.2 =
  // 29.999999999999996 — which made matchWinners' exact `score >= target` check
  // miss a target the UI already rounds to and displays as reached, so the match
  // silently dealt another hand past its own win condition. Snapping to a
  // millionth fixes the comparison and keeps stored scores clean for every
  // downstream reader; integer-scoring games are unaffected (Math.round(n)===n).
  cumulative = mapSeats(cumulative, (s) => Math.round(s * 1e6) / 1e6);
  // A game that ends by elimination says so through finalizeMatch (Knockout
  // Whist); otherwise the score target decides.
  // A fixed-length match (Duplicate Bridge (IMPs)) ends after `targetScore` hands.
  // `null` from finalizeMatch means "not over yet", whatever the scores say.
  const winners =
    declared !== undefined
      ? declared
      : def.matchLength === 'hands'
        ? state.handNumber >= matchHands(def, match.targetScore)
          ? topSeats(def, cumulative)
          : null
        : matchWinners(def, cumulative, match.targetScore);
  return {
    ...match,
    cumulativeScores: cumulative,
    handNumber: state.handNumber,
    dealer: state.dealer,
    winners,
    ...(def.finalizeMatch ? { aux } : {}),
  };
}

/** The seats at the best cumulative score (every tied seat co-wins). */
function topSeats(def: GameDef, scores: SeatTuple<number>): readonly SeatIndex[] {
  // Only the seats that play: the empty chair of a three-player table sits on
  // 0, which would otherwise be the best score of a low-score-wins game.
  const seats = playingSeats(def);
  const mine = seats.map((i) => scores[i]);
  const best = def.lowScoreWins ? Math.min(...mine) : Math.max(...mine);
  return seats.filter((i) => scores[i] === best);
}

function matchWinners(def: GameDef, scores: SeatTuple<number>, target: number): readonly SeatIndex[] | null {
  const someoneHit = scores.some((s) => s >= target);
  if (!someoneHit) return null;
  // Every seat tied at the extreme co-wins — there is no tiebreak or play-on.
  // For partnership games (Spades, Bridge) partners share a score by dual-write,
  // so a decisive hand returns that team's two seats. If BOTH teams cross the
  // target on the same hand with an equal top score, all four seats co-win rather
  // than the match continuing. (Undocumented in player copy; a deliberate
  // simplification of the generic winner rule.)
  return topSeats(def, scores);
}

// ─── Helpers exposed to bots ────────────────────────────────────────────────

export { isSpecialCard };
