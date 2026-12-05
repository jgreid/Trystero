// Bid status badge for Oh Hell + Wizard. Port of artifact/trystero.jsx:3403-3470.
//
// Color/label coding:
//   tricks <  bid → "under"     (dim — still chasing)
//   tricks == bid → "on-track"  (gold — locked in if no more tricks)
//   tricks >  bid → "over"      (red — busted: OH = 0, Wizard = -10/extra)
//   bid == 0      → special-case wording ("0 bid")
//
// Variants:
//   compact — vertical W/E panels; minimal width
//   wide    — N panel and seat-0; "bid X · Y taken"

import type { CSSProperties } from 'react';

export interface BidBadgeProps {
  readonly bid: number | null;
  readonly tricks: number;
  readonly variant?: 'compact' | 'wide';
  /** Ninety-Nine: the bid is secret (laid aside face down) — shown as such, not as "bidding…". */
  readonly hidden?: boolean;
  /** Ninety-Nine: this seat declared or revealed its bid. */
  readonly premium?: 'declare' | 'reveal';
}

export function BidBadge({ bid, tricks, variant = 'wide', hidden = false, premium }: BidBadgeProps) {
  if (bid === null) {
    return (
      <span
        className="text-[10px] italic uppercase tracking-widest"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
        {...(hidden ? { 'aria-label': `secret bid, ${tricks} taken`, title: 'Bid laid aside face down' } : {})}
      >
        {hidden ? (variant === 'compact' ? `? · ${tricks}` : `bid ? · ${tricks} taken`) : 'bidding…'}
      </span>
    );
  }
  const premiumTag = premium ? (premium === 'reveal' ? ' · revealed' : ' · declared') : '';

  const onTrack = tricks === bid;
  const over = tricks > bid;
  const zeroBid = bid === 0;

  let color: string;
  let bg: string;
  let border: string;
  if (over) {
    color = '#e88';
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
    letterSpacing: '0.12em',
  };

  if (variant === 'compact') {
    return (
      <span
        className="inline-flex items-baseline gap-1 rounded-sm px-1.5 py-0.5 text-[10px] uppercase"
        style={style}
      >
        <span className="font-semibold">{tricks}</span>
        <span style={{ opacity: 0.5 }}>/</span>
        <span>{bid}</span>
        {premium && <span title={premium === 'reveal' ? 'revealed' : 'declared'}>{premium === 'reveal' ? '◉' : '◎'}</span>}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-baseline gap-1.5 rounded-sm px-2 py-0.5 text-[11px] uppercase"
      style={style}
    >
      <span className="font-semibold">bid {bid}</span>
      <span style={{ opacity: 0.5 }}>·</span>
      <span>{tricks} taken{premiumTag}</span>
      {zeroBid && tricks === 0 && (
        <span className="ml-1 text-[9px]" style={{ opacity: 0.7 }}>
          (zero)
        </span>
      )}
    </span>
  );
}
