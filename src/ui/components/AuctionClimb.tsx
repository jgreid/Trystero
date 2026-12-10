// The auction drawn as a climb on the felt (the data deep dive, 2026-12-10).
// The felt used to be blank while the bots bid, and the calls sat in a grid
// that shows order but not height. Here each call has a column in turn order
// and each bid is a point at its height: the viewer's side in gold, the other
// in the text colour, a pass a tick on the floor, a double a cross on the bid
// it doubles, and a ring where the next call will go. It is drawn at the width
// it is given (measured, not scaled), so the type stays its size when the bid
// box takes most of the felt; with no room for a column a call, or too little
// height, it stands down
// and the bid box's line of calls says the auction. Lazy: only the auction
// games' tables draw it.

import { useEffect, useRef, useState } from 'react';
import type { Partnerships, SeatIndex, SeatedCall } from '../../core/types.js';
import { teamOf } from '../../core/types.js';
import { auctionClimb } from '../data/auctionClimb.js';
import type { BidLabel } from '../data/auctionLedger.js';

export interface AuctionClimbProps {
  readonly calls: readonly SeatedCall[];
  readonly toCall: SeatIndex | null;
  readonly viewerSeat: SeatIndex;
  /** A seat's short name under its column: the compass letter on its plate, "You" for the viewer. */
  readonly seatLetter: (seat: SeatIndex) => string;
  readonly partnerships?: Partnerships | undefined;
  readonly bidLabel?: BidLabel | undefined;
}

const LEFT = 26;
const TOP = 34;
/** The room under the floor line for the pass ticks and the seat letters. */
const FOOT = 46;
/** The tallest it draws, and the shortest before it stands down. */
const HEIGHT_MAX = 300;
const HEIGHT_MIN = 130;
/** The widest and the narrowest a call's column may be. */
const STEP_MAX = 80;
const STEP_MIN = 26;

export default function AuctionClimb({ calls, toCall, viewerSeat, seatLetter, partnerships, bidLabel }: AuctionClimbProps) {
  const box = useRef<HTMLDivElement>(null);
  // Before the first measure (and where nothing measures, as under test): room for a short auction.
  const [room, setRoom] = useState(420);
  const [tall, setTall] = useState(196);
  // The bid box joins and leaves the row as the turn comes round: measure again.
  const mine = toCall === viewerSeat;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // The room is what the row has left beside the bid box, not this box's own
    // width: where the drawing does not fit it gives its place up, so the bid
    // box stands in the middle of the felt and not beside an empty band.
    const row = el.parentElement ?? el;
    const ro = new ResizeObserver(() => {
      const tray = el.nextElementSibling;
      setRoom(row.clientWidth - (tray ? tray.getBoundingClientRect().width + 16 : 0));
      setTall(row.clientHeight);
    });
    ro.observe(row);
    if (el.nextElementSibling) ro.observe(el.nextElementSibling);
    return () => ro.disconnect();
  }, [mine]);

  const climb = auctionClimb(calls, bidLabel);
  const ours = (s: SeatIndex): boolean => (partnerships ? teamOf(partnerships, s) === teamOf(partnerships, viewerSeat) : s === viewerSeat);
  const cols = Math.max(6, climb.calls.length + (toCall === null ? 0 : 1));
  const step = Math.min(STEP_MAX, (room - LEFT) / cols);
  const HEIGHT = Math.min(HEIGHT_MAX, tall);
  const FLOOR = HEIGHT - FOOT;
  const fits = climb.standing !== null && step >= STEP_MIN && HEIGHT >= HEIGHT_MIN;
  const width = LEFT + cols * step;
  const x = (i: number): number => LEFT + step / 2 + i * step;
  const y = (h: number): number => FLOOR - ((h - climb.lo) / (climb.hi - climb.lo)) * (FLOOR - TOP);
  const gold = 'var(--t-gold-bright)';
  const ink = 'var(--t-text)';

  // The standing line: a step from each bid to the next, then out to the call to come.
  let path = '';
  let last: number | null = null;
  climb.calls.forEach((c, i) => {
    if (c.label.kind !== 'bid' || c.height === null) return;
    // The riser stands between two columns, so the space under a point is clear for its label.
    path += last === null ? `M${x(i)},${y(c.height)}` : ` H${x(i) - step / 2} V${y(c.height)} H${x(i)}`;
    last = c.height;
  });
  const end = climb.calls.length - (toCall === null ? 1 : 0);
  if (last !== null) path += ` H${x(end)}`;
  const said = climb.calls.map((c) => `${seatLetter(c.seat)} ${c.label.text}`).join(', ');

  return (
    <div ref={box} className={`relative min-h-0 min-w-0 self-stretch overflow-hidden${fits ? ' flex-1' : ''}`}>
      {fits && (
        <svg
          className="t-climb absolute"
          // Out of the flow, so the room measured is the felt's and not the drawing's own.
          style={{ left: Math.max(0, (room - width) / 2), top: Math.max(0, (tall - HEIGHT) / 2), fontFamily: 'Outfit, sans-serif' }}
          data-mine={toCall === viewerSeat ? '' : undefined}
          role="img" aria-label={`The auction so far: ${said}`} width={width} height={HEIGHT}>
          {climb.rules.map((level) => (
            <g key={level}>
              <line x1={LEFT} x2={width} y1={y(level)} y2={y(level)} stroke="var(--t-border-mid)" strokeWidth={1} />
              {level < climb.hi && (
                <text x={LEFT - 6} y={y(level) - 5} textAnchor="end" fontSize="0.8rem" fill="var(--t-text-2)">
                  {level}
                </text>
              )}
            </g>
          ))}
          <path d={path} fill="none" stroke="var(--t-text-2)" strokeWidth={1.5} />
          {climb.calls.map((c, i) => {
            const mine = ours(c.seat);
            return (
              <g key={i}>
                <text x={x(i)} y={FLOOR + 38} textAnchor="middle" fontSize="0.8rem" fontWeight={600} fill={mine ? gold : 'var(--t-text-2)'}>
                  {seatLetter(c.seat)}
                </text>
                {c.label.kind === 'pass' && <line x1={x(i) - 5} x2={x(i) + 5} y1={FLOOR + 12} y2={FLOOR + 12} stroke="var(--t-text-2)" strokeWidth={2} />}
                {c.label.kind === 'bid' && c.height !== null && (
                  <>
                    <circle cx={x(i)} cy={y(c.height)} r={i === climb.standing ? 7 : 5} fill={mine ? gold : ink} />
                    {/* The viewer's side is named above its point and the other side below: two bids a step apart never collide. */}
                    <text x={x(i)} y={y(c.height) + (mine ? -12 : 24)} textAnchor="middle" fontSize="1rem" fontWeight={700} fill={mine ? gold : ink}>
                      {c.label.text}
                    </text>
                  </>
                )}
                {(c.label.kind === 'double' || c.label.kind === 'redouble') && c.height !== null && (
                  <text x={x(i)} y={y(c.height) + 6} textAnchor="middle" fontSize="1rem" fontWeight={700} fill={mine ? gold : ink}>
                    {c.label.text}
                  </text>
                )}
              </g>
            );
          })}
          {toCall !== null && last !== null && (
            <g>
              <circle cx={x(end)} cy={y(last)} r={9} fill="none" stroke={gold} strokeWidth={2} />
              <text x={x(end)} y={FLOOR + 38} textAnchor="middle" fontSize="0.8rem" fontWeight={700} fill={gold}>
                {seatLetter(toCall)}?
              </text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
