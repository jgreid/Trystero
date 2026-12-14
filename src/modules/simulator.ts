// Hand simulator for Monte-Carlo bots.
//
// `simulateToScoring` drives `applyMove` with a policy function until the
// hand reaches the `scoring` phase. No trick-resolution logic — that's all
// in the engine. (Compare the Stage 1 artifact's `simulateHandWithPolicy` which duplicated
// ~80 lines of applyMove internals.)
//
// Policies for non-playing phases (bidding, passing) are optional. If a bot
// hasn't supplied them, we default to:
//   - bid: 0 (or 1 when Oh Hell's hook rule forbids 0 for the dealer)
//   - pass: first N cards of the seat's hand
//
// The auction phase (Bridge) is NOT driven here — Bridge card play uses the
// double-dummy PIMC engine, and simulation always starts after the auction has
// resolved to a contract. An auction-phase input is a caller error and throws
// immediately rather than spinning to the safety cap.

import type {
  Card,
  GameDef,
  HandState,
  SeatIndex,
} from '../core/types.js';
import { fallbackBid } from '../core/types.js';
import { fallbackTrumpCall } from './trumpSelection.js';
import { applyMove } from '../core/engine.js';
import { fallbackClaim } from '../core/botMove.js';

export type PlayPolicy = (state: HandState, seat: SeatIndex) => Card;
export type BidPolicy = (state: HandState, seat: SeatIndex) => number;
export type PassPolicy = (state: HandState, seat: SeatIndex) => readonly Card[];

export interface Policies {
  readonly play: PlayPolicy;
  readonly bid?: BidPolicy;
  readonly pass?: PassPolicy;
  /** Co-operative briefing: the task a seat takes. Absent: the first open one. */
  readonly claim?: (state: HandState, seat: SeatIndex) => { readonly task: number; readonly value?: number } | null;
  /** Co-operative briefing: the signal a seat sends, or null to hold it. Absent: every signal is held. */
  readonly signal?: (state: HandState, seat: SeatIndex) => Card | null;
}

// Upper bound on iterations of the phase-walk loop. A complete hand needs:
//   - up to 4 bids (Oh Hell, Wizard)
//   - up to 4 pass selections (Hearts)
//   - up to 4 × handSize plays (52 for Hearts/SS/Whist, 28 for Wizard/Oh Hell)
// Total max ≈ 60 steps. 250 leaves comfortable headroom for any new phase
// kinds without being so loose that a real infinite loop runs forever.
const SAFETY_CAP = 250;

export function simulateToScoring(
  def: GameDef,
  initial: HandState,
  policies: Policies,
): HandState {
  let s = initial;
  let safety = SAFETY_CAP;
  while (s.phase.kind !== 'scoring' && safety-- > 0) {
    switch (s.phase.kind) {
      case 'bidding': {
        const seat = s.phase.bidder;
        // A seat still offered a blind bid looks first (a rollout never bids blind).
        if (s.blind?.open[seat] && def.bidding?.blind) {
          s = applyMove(def, s, { kind: 'bid', seat, bid: def.bidding.blind.bid, blind: 'look' });
          break;
        }
        // Default bid 0 — but Oh Hell's hook rule can forbid 0 for the dealer,
        // which would throw InvalidMoveError out of the simulation. fallbackBid
        // bids 1 in that case (always legal for handSize ≥ 1).
        const bid = policies.bid ? policies.bid(s, seat) : fallbackBid(s.phase.hookForbidden);
        s = applyMove(def, s, { kind: 'bid', seat, bid });
        break;
      }
      case 'passing': {
        const next = s.phase.pass.selections.findIndex((sel) => sel === null);
        if (next < 0) throw new Error('simulator: passing but all selected?');
        const seat = next as SeatIndex;
        const cards = def.passing?.suggest
          ? def.passing.suggest(s, seat)
          : policies.pass
            ? policies.pass(s, seat)
            : (s.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
        s = applyMove(def, s, { kind: 'passSelect', seat, cards });
        break;
      }
      case 'playing': {
        const seat = s.phase.currentPlayer;
        const card = policies.play(s, seat);
        s = applyMove(def, s, { kind: 'play', seat, card });
        break;
      }
      case 'trumpSelection': {
        // Euchre: the shared default (pass, or the forced call) — no policy
        // seam yet; a rollout that starts here is a bot that simulates before
        // trump is made, which none does today.
        const seat = s.phase.toAct;
        const call = fallbackTrumpCall(s, seat);
        if (!call) throw new Error('simulator: trumpSelection but no legal call?');
        s = applyMove(def, s, { kind: 'trumpCall', seat, call });
        break;
      }
      case 'briefing': {
        const seat = s.phase.toAct;
        if (s.phase.step === 'signal') {
          s = applyMove(def, s, { kind: 'signal', seat, card: policies.signal ? policies.signal(s, seat) : null });
          break;
        }
        const claim = policies.claim?.(s, seat) ?? fallbackClaim(def, s, seat);
        if (!claim) throw new Error('simulator: briefing but nothing to claim?');
        s = applyMove(def, s, { kind: 'claim', seat, ...claim });
        break;
      }
      default:
        // 'auction' (or any future phase the simulator doesn't drive). Fail fast
        // and diagnosably instead of spinning to the safety cap.
        throw new Error(`simulator: unsupported phase '${s.phase.kind}' for ${def.id}`);
    }
  }
  if (s.phase.kind !== 'scoring') {
    throw new Error(`simulator: ${def.id} hand did not reach scoring (safety cap)`);
  }
  return s;
}
