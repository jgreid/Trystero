// Take-backs at a table with friends (wire v8, the 3.1 redesign). In the dock:
// - your own ask: "Take back · N left" (the same slip as a solo table's,
//   TakeBackButton) while the server says you can, then
//   "Asking the table…" with who has still to answer;
// - someone else's ask that waits on you: "Ann asks to take back their last
//   move" with Allow / No and the seconds left (no answer is a no).
// The server decides everything; this only shows its `takeBack` status.

import { useEffect, useState } from 'react';
import type { SeatIndex, TakeBackStatus } from '../../wire/types.js';
import { TAKE_BACK_PILL, TAKE_BACK_SLIP, TAKE_BACK_STYLE, takeBackLeft } from './TakeBackButton.js';

type Names = readonly [string, string, string, string];

interface RemoteTakeBackProps {
  readonly status: TakeBackStatus | null;
  readonly seat: SeatIndex | null;
  readonly playerNames: Names;
  /** False while the socket is down: nothing can be sent. */
  readonly live: boolean;
  readonly onRequest: () => void;
  readonly onAnswer: (accept: boolean) => void;
}

/** Seconds left from a `timeoutMs` taken when the status arrived. */
function useCountdown(timeoutMs: number | null): number | null {
  const [left, setLeft] = useState<number | null>(timeoutMs === null ? null : Math.ceil(timeoutMs / 1000));
  useEffect(() => {
    if (timeoutMs === null) {
      setLeft(null);
      return;
    }
    const end = Date.now() + timeoutMs;
    const tick = (): void => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [timeoutMs]);
  return left;
}

const who = (names: Names, s: SeatIndex): string => (names[s] === 'You' ? 'you' : names[s]);

export function RemoteTakeBack({ status, seat, playerNames, live, onRequest, onAnswer }: RemoteTakeBackProps) {
  const pending = status?.pending ?? null;
  const seconds = useCountdown(pending?.timeoutMs ?? null);
  if (status === null || seat === null) return null;
  const pill = 'min-h-11 rounded-full px-4 text-sm font-semibold';
  const quiet = { border: '1px solid var(--t-border-mid)', color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' } as const;

  if (pending !== null && pending.from !== seat && pending.awaiting.includes(seat)) {
    return (
      <div
        role="alertdialog"
        aria-label="Take-back request"
        className="mx-auto flex max-w-md flex-wrap items-center justify-center gap-3 rounded-xl px-4 py-3"
        style={{ background: 'var(--t-panel)', border: '1px solid var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
      >
        <p className="m-0 text-base" style={{ color: 'var(--t-text)' }}>
          {playerNames[pending.from]} asks to take back their last move.
          {seconds !== null && <span style={{ color: 'var(--t-text-2)' }}> {seconds} s</span>}
        </p>
        <div className="flex gap-2">
          <button type="button" disabled={!live} onClick={() => onAnswer(true)} className={pill} style={{ background: 'var(--t-gold-bright)', color: 'var(--t-bg)', fontFamily: 'Outfit, sans-serif' }}>
            Allow
          </button>
          <button type="button" disabled={!live} onClick={() => onAnswer(false)} className={`t-hover-text ${pill}`} style={quiet}>
            No
          </button>
        </div>
      </div>
    );
  }
  if (pending !== null && pending.from === seat) {
    return (
      <p role="status" className="m-0 text-center text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
        Asking the table to take back your move · waiting for {pending.awaiting.map((s) => who(playerNames, s)).join(', ')}
        {seconds !== null ? ` · ${seconds} s` : ''}
      </p>
    );
  }
  if (pending === null && status.canRequest[seat]) {
    const left = status.left[seat];
    return (
      <div className={TAKE_BACK_SLIP}>
        <button
          type="button"
          disabled={!live}
          onClick={onRequest}
          aria-label={`Ask to take back your last move (${left} left this hand)`}
          className={TAKE_BACK_PILL}
          style={TAKE_BACK_STYLE}
        >
          Take back{takeBackLeft(left)}
        </button>
      </div>
    );
  }
  return null;
}
