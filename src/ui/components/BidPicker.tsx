// Human bid picker for Oh Hell / Wizard. Displays buttons 0..maxBid; disables
// the forbidden hook bid (Oh Hell dealer's last bid that would make the sum
// equal hand size). The engine guards against an illegal bid anyway via
// applyBid; this just keeps the affordance honest.

import type { CSSProperties } from 'react';

interface BidPickerProps {
  readonly maxBid: number;
  readonly hookForbidden: number | null;
  readonly onPick: (bid: number) => void;
  /** Who is bidding, where the goal bar does not already say so (a shared screen). */
  readonly label?: string | undefined;
  /** The bids already made, summed, and the tricks in the hand: the sum is on no seat, and it is what a bid is weighed against. */
  readonly spoken?: { readonly sum: number; readonly of: number };
}

export function BidPicker({ maxBid, hookForbidden, onPick, label, spoken }: BidPickerProps) {
  const values: number[] = [];
  for (let v = 0; v <= maxBid; v++) values.push(v);
  const six = values.length > 10 && values.length <= 12;
  const perRow = six ? 6 : 5;

  return (
    <div
      className="max-w-full flex flex-col items-center gap-3 rounded-xl border px-4 py-3"
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {label !== undefined && (
        <div className="text-xs font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}>
          {label}
        </div>
      )}
      {/* Even rows, never one number left over: a phone has five to a row, six when that saves a third row (a ten-card hand: 0 to 10); a wide screen one row or two. */}
      <div
        className="t-bid-grid grid grid-cols-[repeat(var(--n-s),auto)] justify-center gap-2 md:grid-cols-[repeat(var(--n),auto)]"
        style={{ '--n-s': Math.ceil(values.length / Math.ceil(values.length / perRow)), '--n': Math.ceil(values.length / (values.length > 10 ? 2 : 1)) } as CSSProperties}
      >
        {values.map((v) => {
          const disabled = hookForbidden !== null && v === hookForbidden;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onPick(v)}
              disabled={disabled}
              aria-label={`Bid ${v}${disabled ? ' (forbidden by hook rule)' : ''}`}
              className={[
                // Big: the bid is the decision, so its buttons get the space (Jeff, 2026-12-11). The forbidden bid is struck out.
                't-bid-n inline-flex h-10 items-center justify-center rounded-md border px-3 text-2xl leading-none font-semibold transition-colors',
                disabled
                  ? 'cursor-not-allowed'
                  : 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]',
              ].join(' ')}
              style={{
                background: 'transparent',
                color: disabled ? 'var(--t-text-muted)' : 'var(--t-gold-bright)',
                borderColor: disabled ? 'var(--t-border-soft)' : 'var(--t-gold)',
                fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                // Six to a row still fit a 320 px phone: the cell gives way before the row does.
                minWidth: six ? 'min(3.1rem, (100vw - 7rem) / 6)' : '3.1rem',
                ...(six ? { paddingInline: 4 } : {}),
                ...(disabled ? { textDecoration: 'line-through', opacity: 0.5 } : {}),
              }}
            >
              {v}
            </button>
          );
        })}
      </div>
      {/* One line under the buttons: what the bids add up to, and with it why the dealer's struck-out bid is barred. */}
      {(spoken || hookForbidden !== null) && (
        <div className="text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          {spoken && hookForbidden !== null ? (
            // The dealer's line is short enough for one line of a phone: the sum is the reason, the struck-out button the rest.
            <>
              Bids add up to <strong>{spoken.sum}</strong> of {spoken.of}, so you may not bid {hookForbidden}
            </>
          ) : spoken ? (
            <>
              Bids so far add up to <strong>{spoken.sum}</strong> of {spoken.of} {spoken.of === 1 ? 'trick' : 'tricks'}
            </>
          ) : (
            `As dealer you may not bid ${hookForbidden}`
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The blind bid on offer (Spades' blind nil): shown in place of the bid
 * buttons while the viewer's cards are still face down. Looking is a move of
 * its own, so the choice is honest at a remote table too.
 */
export function BlindOffer({
  behind,
  onDeclare,
  onLook,
}: {
  /** How far the viewer's side trails. */
  readonly behind: number;
  readonly onDeclare: () => void;
  readonly onLook: () => void;
}) {
  const button =
    'inline-flex h-10 cursor-pointer items-center justify-center rounded-md border px-4 text-base leading-none font-semibold transition-colors hover:bg-(--t-gold) hover:text-[#0a0e1a]';
  return (
    <div
      className="flex max-w-md flex-col items-center gap-2 rounded-xl border px-4 py-3 text-center"
      style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }}
    >
      <div
        className="text-xs font-semibold"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
      >
        Your cards are face down
      </div>
      <p className="text-sm leading-snug" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
        Your side is {behind} behind, so you may bid <strong style={{ color: 'var(--t-text)' }}>blind nil</strong> before you
        look: +200 if you take no tricks, −200 if you take any. You then swap two cards with your partner.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onDeclare}
          className={button}
          style={{ background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
        >
          Bid blind nil
        </button>
        <button
          type="button"
          onClick={onLook}
          className={button}
          style={{ background: 'transparent', color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
        >
          Look at my cards
        </button>
      </div>
    </div>
  );
}
