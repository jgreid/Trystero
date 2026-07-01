// Bridge defensive leads — the auction-aware rule set a competent human uses
// when on lead, replacing the generic trick-maximiser's crude "lead from the
// suit with the fewest known voids." The opening lead (and, to a lesser extent,
// the first few defensive leads) is often the whole hand: against a fragile
// slam or a thin game a passive, honour-preserving lead lets it make, while
// leading away from a king gives declarer the trick that was never there. The
// double-dummy endgame can't fix a trick already handed over on trick one, so
// this is where a rule set earns its keep.
//
// Only the DEFENDERS' leads are handled here (the opening leader is always a
// defender; later defensive leads reuse the same logic). Declarer's leads —
// drawing trumps, establishing a long suit — stay on the trick-maximiser and
// the endgame solver.
//
// Priority, in order, matching standard practice:
//   1. Partner's bid suit (trust the auction).
//   2. Top of a solid honour sequence (AK, KQ, QJ, JT, and interior JT/QJ) —
//      builds tricks and gives nothing away. Notrump wants a 3-card sequence.
//   3. vs a suit contract: a short-suit lead for a ruff (small singleton).
//   4. vs notrump: fourth-best from the longest, strongest suit.
//   5. Safe fallback: lead the suit least likely to cost a trick — never break a
//      new honour suit if a passive lead exists; against a slam, a trump or a
//      no-honour suit rather than away from any honour.

import type { Card, HandState, Partnerships, SeatedCall, SeatIndex, StandardSuit, Strain } from '../core/types.js';
import { STANDARD_SUITS, partnerOf, teamOf } from '../core/types.js';
import type { LeadStyle } from './bridgePersona.js';

const isHonor = (rank: number): boolean => rank >= 11; // J,Q,K,A

/** Group a hand into suit → cards sorted high→low. */
function bySuit(hand: readonly Card[]): Map<StandardSuit, Card[]> {
  const m = new Map<StandardSuit, Card[]>();
  for (const s of STANDARD_SUITS) {
    const cards = hand.filter((c) => c.suit === s).sort((a, b) => b.rank - a.rank);
    if (cards.length > 0) m.set(s, cards);
  }
  return m;
}

/**
 * The card to lead from a touching-honour sequence, or null. Returns the top of
 * the highest touching honour pair (AK→A, KQ→K, QJ→Q, JT→J), which also catches
 * interior sequences (KJT→J, AQJ→Q). `minRun` (default 2) lets the caller demand
 * a solid three-card sequence (used for notrump).
 */
function sequenceLead(cards: readonly Card[], minRun = 2): Card | null {
  const present = new Set(cards.map((c) => c.rank));
  for (let r = 14; r >= 11; r--) {
    if (present.has(r) && present.has(r - 1)) {
      let run = 0;
      for (let k = r; present.has(k); k--) run++;
      if (run >= minRun) return cards.find((c) => c.rank === r)!;
    }
  }
  return null;
}

/** Suits (excluding notrump) a given seat named in the auction. */
function suitsBidBy(auction: readonly { seat: SeatIndex; call: { kind: string; strain?: Strain } }[], seats: readonly SeatIndex[]): Set<StandardSuit> {
  const out = new Set<StandardSuit>();
  for (const { seat, call } of auction) {
    if (call.kind === 'bid' && call.strain && call.strain !== 'notrump' && seats.includes(seat)) {
      out.add(call.strain as StandardSuit);
    }
  }
  return out;
}

/**
 * Strains partner named that are ARTIFICIAL in this engine's bidding system and
 * so must NOT be trusted as natural length on opening lead: a partner 2♣ / 2♦ /
 * 2♥ response to our own side's uncontested 1NT opening — Stayman (2♣, asks for
 * a major) and Jacoby transfers (2♦→hearts, 2♥→spades), where the named suit is
 * a convention, not a real holding. Removing these from the "lead partner's
 * suit" rule only skips a false-trust lead; the choice then falls through to the
 * sound honour-sequence / passive rules, so this can never make the lead worse.
 */
function artificialPartnerStrains(
  auction: readonly SeatedCall[],
  mySeat: SeatIndex,
  partnerSeat: SeatIndex,
): Set<StandardSuit> {
  const out = new Set<StandardSuit>();
  const firstBidIdx = auction.findIndex((e) => e.call.kind === 'bid');
  if (firstBidIdx < 0) return out;
  const opening = auction[firstBidIdx]!;
  // Only the simple case: our side opened a 1NT that partner responded to.
  if (opening.seat !== mySeat && opening.seat !== partnerSeat) return out;
  if (opening.call.kind !== 'bid' || opening.call.level !== 1 || opening.call.strain !== 'notrump') return out;
  const responder = opening.seat === mySeat ? partnerSeat : mySeat;
  if (responder !== partnerSeat) return out; // partner must be the responder
  for (let i = firstBidIdx + 1; i < auction.length; i++) {
    const e = auction[i]!;
    // An opponent bidding over 1NT turns the convention off — stop trusting nothing.
    if (e.call.kind === 'bid' && e.seat !== mySeat && e.seat !== partnerSeat) break;
    if (e.seat !== partnerSeat) continue;
    if (
      e.call.kind === 'bid' &&
      e.call.level === 2 &&
      (e.call.strain === 'clubs' || e.call.strain === 'diamonds' || e.call.strain === 'hearts')
    ) {
      out.add(e.call.strain);
    }
    break; // only partner's first response can be the artificial call
  }
  return out;
}

/** Low card from a suit (fourth-best if long enough, else the lowest). */
function fourthBestOrLow(cards: readonly Card[]): Card {
  if (cards.length >= 4) return cards[3]!; // high→low, index 3 = fourth highest
  return cards[cards.length - 1]!;
}

/** The passive/safe card to lead from a suit we've decided on. */
function safeCardFrom(cards: readonly Card[]): Card {
  const seq = sequenceLead(cards);
  if (seq) return seq;
  const top = cards[0]!;
  if (!isHonor(top.rank)) {
    // No honour: top of a doubleton, else low from length (gives nothing away).
    if (cards.length === 2) return cards[0]!;
    return cards[cards.length - 1]!;
  }
  // Honour but no sequence: lead low (fourth-best style) — least committal.
  return cards[cards.length - 1]!;
}

/**
 * A "gift risk" for broaching this suit blind: 0 for a safe no-honour suit, high
 * for leading away from an unsupported honour (Kxx/Qxx). A sequence is safe.
 */
function giftRisk(cards: readonly Card[]): number {
  if (sequenceLead(cards)) return 0;
  const top = cards[0]!.rank;
  if (!isHonor(top)) return 0;             // xxx / xx — nothing to give away
  if (top === 13 || top === 12) return 5;  // Kxx / Qxx — the classic away-from-honour trap
  if (top === 14) return 3;                // bare ace: leading it crashes air
  return 2;                                // Jxx and the like
}

/**
 * Choose a defender's lead. `state` must be in the playing phase with an empty
 * current trick (this seat on lead); `legal` is the full hand (any card is legal
 * on lead). Returns the chosen card.
 */
export function chooseBridgeLead(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  partnerships: Partnerships,
  leadStyle: LeadStyle = 'standard',
): Card {
  const contract = state.contract;
  if (!contract || legal.length === 0) return legal[0]!;
  const strain = contract.strain;
  const isNT = strain === 'notrump';
  const trump: StandardSuit | null = isNT ? null : (strain as StandardSuit);
  const isSlam = contract.level >= 6;
  const suits = bySuit(legal);

  const auction = state.auctionRecord ?? [];
  const partnerSeat = partnerOf(seat);
  const artificial = artificialPartnerStrains(auction, seat, partnerSeat);
  const partnerSuits = new Set(
    [...suitsBidBy(auction, [partnerSeat])].filter((s) => !artificial.has(s)),
  );
  const declaringSide = teamOf(partnerships, contract.declarer);
  const oppSeats = ([0, 1, 2, 3] as SeatIndex[]).filter((s) => teamOf(partnerships, s) === declaringSide);
  const oppSuits = suitsBidBy(auction, oppSeats);
  const isOpeningLead = state.phase.kind === 'playing' && state.phase.tricksPlayed === 0;

  // 1. Partner's bid suit — lead it (top of a sequence/doubleton, else low).
  for (const s of STANDARD_SUITS) {
    if (partnerSuits.has(s) && suits.has(s)) {
      const cards = suits.get(s)!;
      const seq = sequenceLead(cards);
      if (seq) return seq;
      if (cards.length <= 2) return cards[0]!; // top of a doubleton/honour-doubleton
      return cards[cards.length - 1]!;         // low from three or more
    }
  }

  // On later defensive tricks, continue the suit partner led if we still have it.
  if (!isOpeningLead) {
    const partnerLed = partnerLedSuit(state, partnerSeat);
    if (partnerLed && suits.has(partnerLed)) return safeCardFrom(suits.get(partnerLed)!);
  }

  // 2. A solid honour sequence. Notrump wants three touching; a suit contract is
  //    happy with any touching honour pair (AK/KQ/QJ/JT).
  {
    let best: Card | null = null;
    for (const s of STANDARD_SUITS) {
      if (s === trump) continue; // don't break trumps looking for a sequence
      const cards = suits.get(s);
      if (!cards) continue;
      const seq = sequenceLead(cards, isNT ? 3 : 2);
      if (seq && (!best || seq.rank > best.rank)) best = seq;
    }
    if (best) return best;
  }

  // 3. vs a suit contract: a small singleton in a side suit is a classic ruff
  //    try. Skip a stiff honour (leading it away is a loser) and the trump suit.
  //    A passive persona forgoes the ruff try (it can cost a trump trick).
  if (trump && !isSlam && leadStyle !== 'passive') {
    let stiff: Card | null = null;
    for (const s of STANDARD_SUITS) {
      if (s === trump) continue;
      const cards = suits.get(s);
      if (cards && cards.length === 1 && cards[0]!.rank <= 10 && !oppSuits.has(s)) {
        if (!stiff || cards[0]!.rank < stiff.rank) stiff = cards[0]!;
      }
    }
    if (stiff) return stiff;
  }

  // 4. vs notrump (or an active persona vs anything): fourth-best from the
  //    longest, strongest suit — the attacking lead that sets up length tricks.
  if (isNT || leadStyle === 'active') {
    let best: { suit: StandardSuit; cards: Card[] } | null = null;
    for (const s of STANDARD_SUITS) {
      if (s === trump) continue; // don't "attack" by leading the trump suit
      const cards = suits.get(s);
      if (!cards) continue;
      const better =
        !best ||
        cards.length > best.cards.length ||
        (cards.length === best.cards.length && honorPips(cards) > honorPips(best.cards)) ||
        (cards.length === best.cards.length && honorPips(cards) === honorPips(best.cards) && oppSuits.has(best.suit) && !oppSuits.has(s));
      if (better) best = { suit: s, cards };
    }
    if (best) return fourthBestOrLow(best.cards);
  }

  // 5. Safe fallback: the suit least likely to cost a trick. When cautious
  //    (against a slam, or a passive persona), prefer a passive trump lead over
  //    broaching any honour suit.
  const beCautious = isSlam || leadStyle === 'passive';
  let choice: { suit: StandardSuit; cards: Card[]; risk: number } | null = null;
  for (const s of STANDARD_SUITS) {
    const cards = suits.get(s);
    if (!cards) continue;
    let risk = giftRisk(cards);
    if (s === trump) risk += 1; // mild: leading trumps can cost a trump trick, but is passive
    if (beCautious && s !== trump && giftRisk(cards) >= 3) risk += 3; // don't gift a trick
    if (!choice || risk < choice.risk) choice = { suit: s, cards, risk };
  }
  if (choice) {
    // If the cheapest side-suit lead still risks an honour and we hold trumps,
    // lead a low trump instead (fully passive).
    if (beCautious && trump && choice.risk >= 3) {
      const tr = suits.get(trump);
      if (tr) return tr[tr.length - 1]!;
    }
    return safeCardFrom(choice.cards);
  }
  return legal[0]!;
}

/** Total honour pips in a suit (A=4…J=1), for ranking notrump lead suits. */
function honorPips(cards: readonly Card[]): number {
  return cards.reduce((s, c) => s + (c.rank === 14 ? 4 : c.rank === 13 ? 3 : c.rank === 12 ? 2 : c.rank === 11 ? 1 : 0), 0);
}

/** The suit partner led on the trick they led earliest (for "return partner's suit"). */
function partnerLedSuit(state: HandState, partnerSeat: SeatIndex): StandardSuit | null {
  for (const t of state.completedTricks) {
    const leader = t.plays[0];
    if (leader && leader.seat === partnerSeat && t.leadSuit && t.leadSuit !== 'wizard' && t.leadSuit !== 'jester') {
      return t.leadSuit as StandardSuit;
    }
  }
  return null;
}
