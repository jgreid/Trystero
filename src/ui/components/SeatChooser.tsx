// The chairs before the first deal at a table with friends (wire v14). The
// table is drawn as it will be played, you at the bottom, and each other
// chair carries the one thing a player wants from it: in a partnership game
// "be partners" (you take the chair opposite Ben), elsewhere "sit here".
// Whoever held the chair you take gets yours; an open chair is simply taken.
// Below it, the deal: any player may deal a full table, and a table with
// open chairs can be dealt with bots in them.

import type { JSX } from 'react';
import { partnerOf, playingSeats, type GameDef, type SeatIndex, type SeatTuple } from '../../core/types.js';
import type { SeatingStatus, SeatNames, SeatPresence } from '../../wire/types.js';

export function SeatChooser({
  def,
  seat,
  presence,
  seatNames,
  botNames,
  seating,
  onSit,
  onStart,
}: {
  readonly def: GameDef;
  /** The viewer's chair. */
  readonly seat: SeatIndex;
  readonly presence: SeatTuple<SeatPresence>;
  readonly seatNames: SeatNames | null;
  /** The room's bot names by seat. */
  readonly botNames: readonly string[];
  readonly seating: SeatingStatus;
  readonly onSit: (seat: SeatIndex) => void;
  readonly onStart: () => void;
}): JSX.Element {
  const chairs = playingSeats(def);
  const pairs = def.partnerships !== undefined;
  const open = chairs.filter((s) => presence[s] === 'empty').length;
  const nameOf = (s: SeatIndex): string =>
    presence[s] === 'empty' ? 'Open chair' : (seatNames?.[s] ?? (presence[s] === 'bot' ? botNames[s]! : `Seat ${s + 1}`));
  // Where a chair is drawn, the viewer at the bottom and play passing to the
  // left: at four, left / top / right; at three, left and right.
  const order = chairs.indexOf(seat);
  // Six columns under every table size: the chairs across share the top row
  // (one, two or three of them), the two beside you share the middle row,
  // and yours spans the bottom. A chair has room for a name in heavy type on a phone.
  const far = Math.max(0, chairs.length - 3);
  const areaOf = (s: SeatIndex): string => {
    const steps = (chairs.indexOf(s) - order + chairs.length) % chairs.length;
    if (steps === 1) return '2 / 1 / 3 / 4';
    if (steps === chairs.length - 1) return '2 / 4 / 3 / 7';
    const span = 6 / far;
    return `1 / ${(steps - 2) * span + 1} / 2 / ${(steps - 1) * span + 1}`;
  };
  const muted: React.CSSProperties = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' };
  const action: React.CSSProperties = {
    background: 'transparent',
    color: 'var(--t-gold-bright)',
    borderColor: 'var(--t-gold)',
    fontFamily: 'Outfit, sans-serif',
  };
  const chairBox: React.CSSProperties = { background: 'var(--t-panel)', border: '1px solid var(--t-border-soft)' };
  return (
    <div className="mt-4 max-w-xl">
      <div className="grid items-center gap-2" role="group" aria-label="Seats" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
        {chairs
          .filter((s) => s !== seat)
          .map((s) => {
            const partner = pairs && partnerOf(seat) === s;
            const who = nameOf(s);
            const tag = presence[s] === 'bot' ? 'bot' : presence[s] === 'empty' ? 'open' : presence[s] === 'away' ? 'away' : 'here';
            // In a partnership game the move that makes `s` your partner is
            // the chair opposite `s`; elsewhere the chair itself.
            const target = pairs ? partnerOf(s) : s;
            const label = pairs ? (presence[s] === 'empty' ? 'My partner sits here' : `Partner with ${who}`) : presence[s] === 'empty' ? 'Sit here' : `Swap with ${who}`;
            return (
              <div key={s} className="rounded-sm p-2 text-center" style={{ ...chairBox, gridArea: areaOf(s) }}>
                <p className="break-words text-base font-semibold" style={{ color: presence[s] === 'empty' ? 'var(--t-text-muted)' : 'var(--t-text)' }}>
                  {who}
                </p>
                <p className="text-xs uppercase" style={muted}>
                  {pairs ? (partner ? 'your partner' : 'opponent') : tag}
                  {pairs && tag !== 'here' ? ` · ${tag}` : ''}
                </p>
                {!partner && (
                  <button
                    type="button"
                    onClick={() => onSit(target)}
                    aria-label={label}
                    className="t-hover-outline mt-1 min-h-11 w-full rounded-sm border px-1 text-sm font-semibold"
                    style={action}
                  >
                    {pairs ? (presence[s] === 'empty' ? 'Partner here' : 'Be partners') : 'Sit here'}
                  </button>
                )}
              </div>
            );
          })}
        <div className="rounded-sm p-2 text-center" style={{ ...chairBox, gridArea: '3 / 1 / 4 / 7', borderColor: 'var(--t-gold)' }}>
          <p className="text-base font-semibold" style={{ color: 'var(--t-text)' }}>
            You
          </p>
          <p className="text-xs uppercase tracking-widest" style={muted}>
            {seatNames?.[seat] ?? `Seat ${seat + 1}`}
          </p>
        </div>
      </div>
      {seating.full ? (
        <button
          type="button"
          onClick={onStart}
          className="t-hover-fill mt-3 min-h-12 w-full rounded-md border px-4 text-sm font-semibold uppercase tracking-widest"
          style={{ ...action, background: 'var(--t-border-soft)' }}
        >
          deal the cards
        </button>
      ) : (
        seating.fill && (
          <button type="button" onClick={onStart} className="t-hover-outline mt-3 min-h-11 w-full rounded-sm border px-3 text-sm font-semibold" style={action}>
            Deal now, with {open === 1 ? 'a bot in the open chair' : `bots in the ${open} open chairs`}
          </button>
        )
      )}
      <p className="mt-2 text-sm" style={muted}>
        {seating.full ? 'Anyone at the table can deal. Seats are set once the cards are out.' : 'You can change seats until the cards are dealt.'}
      </p>
    </div>
  );
}
