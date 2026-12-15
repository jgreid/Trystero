// Take-backs (the 3.1 redesign): one slip, one place. It rides on the top edge
// of the dock (ActionDock's `slip`), over the corner of the felt nearest the
// hand, so it never moves the cards or the bidding box as it comes and goes
// and never covers the goal bar or the trick (smoke test 2026-12-08: the
// misclick pill was fixed to the top of the viewport and did both). Two offers
// share it:
// - the misclick window (useMatch `takeBackKind === 'window'`), right after
//   the player's own bid, call, pass or card and before anyone else moves,
//   gone in a second and a half: "Take back";
// - a solo rewind (`'rewind'`, one human against bots, on their turn), and a
//   table with friends (RemoteTakeBack): "Take back · N left".

import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** The slip's place: `.t-fan-dock` is sticky, so it is the containing block. */
// From lg up the dock runs under the score column too, so the slip keeps to the felt's own (left) corner.
export const TAKE_BACK_SLIP = 't-slip absolute right-2 bottom-full z-10 mb-1.5 lg:left-2 lg:right-auto';
// A mouse's slip is as low as the south seat's line it sits beside, so it stands clear of a decision tray above it.
export const TAKE_BACK_PILL = 't-hover-text rounded-full px-4 text-sm font-semibold pointer-fine:min-h-[34px] min-h-11';
/** The count: dropped on a phone, where the full slip lay over the player's own card on the table (the button's name still says it). */
export const takeBackLeft = (left: number) => <span className="t-hide-phone"> · {left} left</span>;
export const TAKE_BACK_STYLE = {
  background: 'var(--t-bg)',
  border: '1px solid var(--t-gold)',
  color: 'var(--t-gold-bright)',
  fontFamily: 'Outfit, sans-serif',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
} as const;

const meet = (a: DOMRect, b: DOMRect): boolean => a.width > 0 && b.width > 0 && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

/**
 * The slip, kept off what the table is saying. Its standing corner is free at a table of four, but a trick of
 * five on a phone runs into it, a label under a card ("Wins · trump") is wider than the card, and a tall
 * picker lifts the dock until the slip lies on the turn chip. Measured when the slip appears and when the dock
 * changes size (never as cards land, which would move it from under a finger): on a card of the trick, a seat's words or
 * the goal bar it takes the felt's other bottom corner, and with neither free over an open picker it steps down
 * into the dock's own top corner (play.css `.t-slip[data-in]`). A phone on its side keeps the slip in its top line.
 */
export function Slip({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slip = ref.current;
    const dock = slip?.offsetParent;
    if (!slip || !(dock instanceof HTMLElement)) return;
    const place = (): void => {
      slip.style.left = '';
      slip.style.right = '';
      delete slip.dataset.in;
      if (typeof matchMedia !== 'function' || matchMedia('(orientation: landscape) and (max-height: 519.98px)').matches) return;
      const felt = document.querySelector('.t-felt')?.getBoundingClientRect();
      const bar = document.querySelector('.t-goal-bar')?.getBoundingClientRect();
      if (!felt || felt.width === 0) return;
      // What must stay readable: the trick's cards and their labels, the goal bar, and the words and figures in a seat (not its empty corners).
      const said = [...document.querySelectorAll<HTMLElement>('.t-felt .t-pod *')].filter((e) => e.childElementCount === 0 && (e.textContent ?? '').trim() !== '');
      const taken = [...document.querySelectorAll('.t-felt-trick [data-pos], .t-felt-trick [data-pos] > div'), ...said].map((e) => e.getBoundingClientRect());
      if (bar) taken.push(bar);
      const hits = (): boolean => taken.some((r) => meet(slip.getBoundingClientRect(), r));
      if (!hits()) return;
      const at = slip.getBoundingClientRect();
      const origin = dock.getBoundingClientRect().left + dock.clientLeft;
      const toLeft = at.left + at.width / 2 > felt.left + felt.width / 2;
      slip.style.right = 'auto';
      slip.style.left = `${(toLeft ? felt.left + 8 : felt.right - 8 - at.width) - origin}px`;
      if (!hits()) return;
      slip.style.left = '';
      slip.style.right = '';
      // Neither corner is free. Over an open picker the dock's own corner is. Over the trick, a phone gives the slip
      // a place in the dock's own first line (and keeps it there, so the hand does not move up and down as cards land);
      // a wider table keeps the slip's standing place.
      if (dock.querySelector(':scope > .t-dock-tray') !== null) slip.dataset.in = '';
      else if (matchMedia('(max-width: 767.98px)').matches) slip.dataset.row = '';
    };
    const replace = (): void => {
      if (slip.dataset.row === undefined) place();
    };
    replace();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(replace);
    ro.observe(dock);
    // The trick fills a card at a time, and the dock does not change size for it.
    const trick = document.querySelector('.t-felt-trick');
    const mo = new MutationObserver(replace);
    if (trick) mo.observe(trick, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={TAKE_BACK_SLIP}>
      {children}
    </div>
  );
}

export function TakeBackButton({
  kind,
  left,
  onTakeBack,
}: {
  readonly kind: 'window' | 'rewind' | null;
  /** Solo: take-backs left this hand; null at a table without them. */
  readonly left: number | null;
  readonly onTakeBack: () => void;
}) {
  if (kind === null) return null;
  const count = kind === 'rewind' && left !== null;
  return (
    <Slip key={kind}>
      <button
        type="button"
        onClick={onTakeBack}
        aria-label={`Take back your last move${count ? ` (${left} left this hand)` : ''}`}
        className={TAKE_BACK_PILL}
        style={TAKE_BACK_STYLE}
      >
        Take back{count && takeBackLeft(left)}
      </button>
    </Slip>
  );
}
