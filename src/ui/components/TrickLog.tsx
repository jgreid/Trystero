// The tricks played so far this hand, in the log: one row a trick, one column
// a seat, so a suit's history reads down a column. The card that led is
// underlined and the card that won is boxed in gold. It fills the log column
// with the thing a player looks for mid-hand ("what went on that trick?")
// instead of leaving it empty; the same cards are on each seat's card.
// Thirteen rows have to share the column with the scores, so the rows are
// set small and tight: it is reference, read a row at a time.
//
// The whole list is a memory aid, so it is the Beginner level's. Played cards
// are not open information (2026-12-11): at Normal and Expert, and on the
// daily board, the list is the last trick alone (`lastOnly`), which is what a
// player at a real table may ask to see.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HandState, SeatIndex } from '../../core/types.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';

interface TrickLogProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  /** The seats at the table (Ninety-Nine leaves seat 3 empty). */
  readonly seats: readonly SeatIndex[];
  /** The last trick alone: every level but Beginner. */
  readonly lastOnly?: boolean;
}

/** The latest tricks always shown while the column is loose (a tight one folds as far as it must). */
const MIN_SHOWN = 3;

/** A name's share of the list's width: its letters and a letter's room either side, and never less than a card needs ("10♠"). */
const nameShare = (name: string): number => Math.max(name.length, 4) + 2;

export default function TrickLog({ state, playerNames, seats, lastOnly = false }: TrickLogProps) {
  // The rows on offer, and the number of the first of them.
  const first = lastOnly ? Math.max(0, state.completedTricks.length - 1) : 0;
  const tricks = lastOnly ? state.completedTricks.slice(first) : state.completedTricks;
  const ref = useRef<HTMLElement>(null);
  // In the wide log column the list gives way before the column scrolls: the
  // earliest tricks fold into one row ("Tricks 1 to 5: show") and the latest
  // stay in view. `all` is the player asking for the lot, for this hand.
  const [hidden, setHidden] = useState(0);
  const [all, setAll] = useState(false);
  const [tick, setTick] = useState(0);
  // `tight`: folding the tricks was not enough, so the column drops what the
  // rest of the table already says (the finished auction, the legend below):
  // `data-tight` on the column, `t-tight-hide` on those parts. It holds until
  // the next hand or a resize, so the panels do not come and go as tricks land.
  const [tight, setTight] = useState(false);
  const hand = state.handNumber;
  const fitKey = useRef('');
  const fitFor = useRef<HandState | null>(null);
  const fitSteps = useRef(0);
  // A new hand, and a new phase of one (the auction's panels give way to the
  // play's): the column is measured afresh, so it is not left tight, with a
  // "Show the whole column" link, over panels that are no longer there.
  const phase = state.phase.kind;
  useEffect(() => {
    setAll(false);
    setTight(false);
  }, [hand, phase]);
  useEffect(() => {
    const col = ref.current?.closest('aside.t-log');
    if (!col || typeof ResizeObserver === 'undefined') return;
    // The column's outer box only: a scroll bar coming and going narrows the
    // inside, and fitting must not answer its own doing.
    let was = '';
    // Start over from a loose column, in the same update as the new measure (a
    // later reset would undo the tightening that measure asks for).
    const bump = () => {
      setTight(false);
      setTick((t) => t + 1);
    };
    const ro = new ResizeObserver(() => {
      const r = col.getBoundingClientRect();
      const now = `${Math.round(r.width)}x${Math.round(r.height)}`;
      if (now !== was) bump();
      was = now;
    });
    ro.observe(col);
    // A panel opened or shut by hand (Stats) changes what fits: measure again.
    col.addEventListener('toggle', bump, true);
    return () => {
      ro.disconnect();
      col.removeEventListener('toggle', bump, true);
    };
  }, []);
  // On every move: the panels above change height as the hand goes on. It only
  // sets state when the measure changes, and every step is sized so the next
  // measure cannot undo it (a fold frees at least what it was asked for; an
  // unfold takes at most the room there is).
  useLayoutEffect(() => {
    const el = ref.current;
    const col = el?.closest('aside.t-log');
    if (!el || !col) return;
    col.toggleAttribute('data-tight', tight && !all);
    // A bound on the steps one move (or one resize) may take. The two measures below can
    // disagree by a few pixels (a look may hang a mark outside a panel's box),
    // and a fold and an unfold that each look right to one of them would
    // otherwise trade places for ever (React error 185).
    if (fitFor.current !== state || fitKey.current !== `${tick}:${String(all)}`) {
      fitFor.current = state;
      fitKey.current = `${tick}:${String(all)}`;
      fitSteps.current = 0;
    }
    if (++fitSteps.current > 16) return;
    if (all) {
      if (hidden !== 0) setHidden(0);
      return;
    }
    // How far the column's content runs past the column (negative: room to spare).
    const bottom = Math.max(...Array.from(col.children, (c) => c.getBoundingClientRect().bottom));
    // The browser's own count where the column does scroll (it rounds up, and counts margins the boxes do not).
    const scrolls = col.scrollHeight - col.clientHeight;
    const over = scrolls > 1 ? scrolls : bottom + col.scrollTop - col.getBoundingClientRect().bottom;
    const rowH = el.querySelector('tbody tr:last-child')?.getBoundingClientRect().height ?? 0;
    let next = hidden;
    // Room to unfold is counted short by a few pixels, for the same reason.
    const room = rowH > 0 ? Math.max(0, Math.floor((-over - 6) / rowH)) : 0;
    if (rowH > 0 && tight) {
      // A tight column keeps the link row whatever is folded: rows trade one for one.
      next = over > 1 ? hidden + Math.ceil(over / rowH) : hidden - room;
      // To the last trick, and then to none: the link row alone, before the column scrolls.
      next = Math.max(0, Math.min(next, tricks.length));
    } else if (rowH > 0) {
      // The fold takes a row itself: fold one more than asked, and open fully
      // only when every folded trick has room without counting that row back.
      if (over > 1) next = hidden + Math.ceil(over / rowH) + (hidden === 0 ? 1 : 0);
      else if (hidden > 0) next = room >= hidden ? 0 : Math.max(2, hidden - room);
      next = Math.max(0, Math.min(next, tricks.length - MIN_SHOWN));
      if (next === 1) next = 0;
    }
    if (next !== hidden) setHidden(next);
    else if (over > 1 && !tight) setTight(true);
  }, [state, all, tick, hidden, tight, tricks.length]);
  const link = (label: string) => (
    <button type="button" onClick={() => setAll(true)} className="t-hover-text block w-full text-left text-xs underline" style={{ color: 'var(--t-text-muted)' }}>
      {label}
    </button>
  );
  const whole = tight && !all;
  if (tricks.length === 0) return <section ref={ref} hidden={!whole} className="px-3">{whole && link('Show the whole column')}</section>;
  const from = all ? 0 : Math.min(hidden, tricks.length);
  return (
    <section
      ref={ref}
      aria-label={lastOnly ? 'The last trick' : 'Tricks so far'}
      className="rounded-xl px-3 py-2"
      style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
    >
      <table className="w-full table-fixed" style={{ fontSize: '0.8rem', lineHeight: 1.1 }}>
        {/* A column is as wide as its name is long: in four equal columns "You" had room to spare beside
            "Vande…" and "Trigge…". The cut stays for a name that still does not fit. */}
        <colgroup>
          <col style={{ width: '1.75rem' }} />
          {seats.map((s) => (
            <col key={s} style={{ width: `${(nameShare(playerNames[s] ?? '') / seats.reduce<number>((sum, x) => sum + nameShare(playerNames[x] ?? ''), 0)) * 90}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="w-7 text-left font-normal">
              <span className="sr-only">Trick</span>
            </th>
            {seats.map((s) => (
              <th key={s} className="truncate px-1 text-center font-normal">
                {playerNames[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(from > 0 || whole) && (
            <tr>
              <td colSpan={seats.length + 1}>{link(from === 0 ? 'Show the whole column' : lastOnly ? 'The last trick: show' : from === 1 ? 'Trick 1: show' : `Tricks 1 to ${from}: show`)}</td>
            </tr>
          )}
          {tricks.map((t, i) => i < from ? null : (
            <tr key={first + i}>
              <td className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                {first + i + 1}
              </td>
              {seats.map((s) => {
                const play = t.plays.find((p) => p.seat === s);
                if (!play) return <td key={s} />;
                const won = t.winner === s;
                return (
                  <td key={s} className="px-1 text-center">
                    <span
                      className="inline-block rounded px-1 font-semibold leading-none"
                      style={{
                        color: IS_RED[play.card.suit] ? 'var(--t-red)' : 'var(--t-text)',
                        border: `1px solid ${won ? 'var(--t-gold)' : 'transparent'}`,
                        textDecoration: t.plays[0] === play ? 'underline' : 'none',
                        textUnderlineOffset: 3,
                      }}
                    >
                      {rankLabel(play.card)}
                      {SUIT_SYM[play.card.suit]}
                      {won && <span className="sr-only"> (won)</span>}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="t-tight-hide m-0 mt-1 text-xs" style={{ color: 'var(--t-text-muted)' }}>
        Underlined led · boxed won
      </p>
    </section>
  );
}
