// Bid status badge for Oh Hell + Wizard. Port of the Stage 1 artifact.
//
// Color/label coding:
//   tricks <  bid → "under"     (dim — still chasing)
//   tricks == bid → "on-track"  (gold — locked in if no more tricks)
//   tricks >  bid → "over"      (red — busted: OH = 0, Wizard = -10/extra)
//
// Every seat reads the same way, "Bid: X · Y taken" (the data deep dive,
// 2026-12-10: the side seats used to say "Y / X", so one screen gave the same
// figure in two orders). `compact` only tightens the padding for a side seat.

import type { CSSProperties } from 'react';

export interface BidBadgeProps {
  readonly bid: number | null;
  readonly tricks: number;
  readonly variant?: 'compact' | 'wide';
  /** Ninety-Nine: the bid is secret (laid aside face down) — shown as such, not as a seat yet to bid. */
  readonly hidden?: boolean;
  /** Ninety-Nine: this seat declared or revealed its bid. */
  readonly premium?: 'declare' | 'reveal';
  /** No card has been played yet: the seat says its bid alone (nobody has taken anything, and "0 taken" is no news). */
  readonly bidding?: boolean;
  /** Under the Rose: the calls made of this seat's sealed bid. A wrong one strikes its number; a right one opened the seal. */
  readonly calls?: readonly { readonly bid: number; readonly right: boolean }[];
}

export function BidBadge({ bid, tricks, variant = 'wide', hidden = false, premium, bidding = false, calls }: BidBadgeProps) {
  const not = (calls ?? []).filter((c) => !c.right).map((c) => c.bid);
  // No bid yet: nothing to say. Who bids now is the goal bar's and the lit seat's (each thing once).
  if (bid === null && !hidden) return null;
  if (bid === null) {
    return (
      <span
        className="text-sm italic"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        {...(hidden ? { 'aria-label': `secret bid, ${tricks} taken`, title: 'Bid laid aside face down' } : {})}
      >
        {bidding ? 'Bid: ?' : `Bid: ?${not.length > 0 ? ` (not ${not.join(', ')})` : ''} · ${tricks} taken`}
      </span>
    );
  }
  const premiumTag = premium ? (premium === 'reveal' ? ' · revealed' : ' · declared') : hidden === false && calls?.some((c) => c.right) ? ' · called' : '';

  // On track or over means something only once tricks are being taken.
  const onTrack = !bidding && tricks === bid;
  const over = !bidding && tricks > bid;

  let color: string;
  let bg: string;
  let border: string;
  if (over) {
    color = 'var(--t-red)';
    bg = 'rgba(180, 50, 50, 0.18)';
    border = '1px solid rgba(180, 50, 50, 0.55)';
  } else if (onTrack) {
    color = 'var(--t-gold-bright)';
    bg = 'rgba(201, 169, 97, 0.18)';
    border = '1px solid rgba(201, 169, 97, 0.65)';
  } else {
    color = 'var(--t-text-muted)';
    bg = 'var(--t-border-soft)';
    border = '1px solid var(--t-border-mid)';
  }

  const style: CSSProperties = {
    color,
    background: bg,
    border,
    fontFamily: 'Outfit, sans-serif',
    // A compact badge sits in a half-width phone pod: no tracking, so "Bid: 10 · 0 taken" fits at 18 px.
    letterSpacing: variant === 'compact' ? '0' : '0.06em',
  };

  return (
    <span
      className={`t-bid-badge inline-flex items-baseline whitespace-nowrap rounded-sm py-0.5 text-base ${variant === 'compact' ? 'gap-1 px-1' : 'gap-1.5 px-2.5'}`}
      style={style}
    >
      <span className="font-semibold">Bid: {bid}</span>
      {bidding ? (
        premiumTag && <span>{premiumTag.slice(3)}</span>
      ) : (
        <>
          <span style={{ opacity: 0.5 }}>·</span>
          <span>{tricks} taken{premiumTag}</span>
        </>
      )}
    </span>
  );
}
