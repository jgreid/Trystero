// Which bid card each seat at a Bridge table shows (the seat buttons and the
// dialog in components/BidCardModal.tsx). Small and dependency-free, so it can
// sit on the table's first-paint path while the cards themselves load lazily.

import type { BiddingAgreements, BiddingSystemId, Partnerships, SeatIndex } from '../../core/types.js';
import { CROSS_TABLE, teamOf } from '../../core/types.js';
import { systemOf } from '../../bots/bridgeSystems.js';
import type { BidCardSubject } from '../components/BidCardModal.js';

/**
 * The system the player's partnership plays until Settings says otherwise:
 * the Forcing 1♣ (Jeff's choice, 2026-12-10; a friend's 1♣ was passed by a
 * partner playing Standard American, the old default). A saved choice of
 * Standard American stays.
 */
export const DEFAULT_BRIDGE_SYSTEM: BiddingSystemId = 'forcingClub';

/** A system's name on the auction's "who plays what" line. */
export const SYSTEM_NAME: Readonly<Record<BiddingSystemId, string>> = { sa: 'Standard American', forcingClub: 'Forcing 1♣' };

/** The seat button's short system name. */
export const SYSTEM_SHORT: Readonly<Record<BiddingSystemId, string>> = { sa: 'SA', forcingClub: '1♣' };

export interface SeatCardContext {
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly string[];
  /** A bot sits here (its card is its system). */
  readonly isBot: (seat: SeatIndex) => boolean;
  readonly agreements?: BiddingAgreements | undefined;
  readonly partnerships?: Partnerships | undefined;
}

const sideSystem = (ctx: SeatCardContext, seat: SeatIndex): BiddingSystemId =>
  systemOf(ctx.agreements, teamOf(ctx.partnerships ?? CROSS_TABLE, seat));

/** The button label for a seat, or null when that seat has no card to show (another human). */
export function seatCardLabel(ctx: SeatCardContext, seat: SeatIndex): string | null {
  if (seat === ctx.viewerSeat) return 'Your';
  return ctx.isBot(seat) ? SYSTEM_SHORT[sideSystem(ctx, seat)] : null;
}

/** What the dialog shows for a seat. */
export function seatCardSubject(ctx: SeatCardContext, seat: SeatIndex): BidCardSubject {
  const name = ctx.playerNames[seat] ?? '';
  if (seat === ctx.viewerSeat) return { kind: 'me', name, partnershipSystem: sideSystem(ctx, seat) };
  if (ctx.isBot(seat)) {
    // A bot's card is its system in its own style (bots/tableStyles.ts): the card states where its ranges differ.
    const style = ctx.agreements?.styles?.[seat];
    return { kind: 'bot', name, system: sideSystem(ctx, seat), ...(style !== undefined && style !== 'standard' ? { style } : {}) };
  }
  return { kind: 'unknown', name };
}
