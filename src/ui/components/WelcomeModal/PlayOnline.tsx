// "Play online" on the intro stage (V3_HARDENING_PLAN E2), opened by "Play
// with friends": pick how many friends are coming and your name, press one
// button, and land at a new remote table whose waiting room carries the
// invite to share. The other seats go to
// server-side bots. Shown only when this build knows a lobby (VITE_LOBBY_URL,
// or one typed into Settings → Network).

import { useRef, useState } from 'react';

export type FriendCount = 1 | 2 | 3 | 4 | 5;

export function PlayOnline({
  gameName,
  otherSeats = 3,
  rules = [],
  onCreate,
  name = '',
  onChangeName,
}: {
  readonly gameName: string;
  /** Chairs besides yours: 3 at a four-seat table, 2 at a three-player game. */
  readonly otherSeats?: number;
  /** The house rules the table will play, in words (`houseRuleNames`); none for the game as shipped. */
  readonly rules?: readonly string[];
  /** Create the table; rejects with a readable message when the lobby refuses. */
  readonly onCreate: (friends: FriendCount) => Promise<void>;
  /** The name the friends will see (R23), saved as it is typed. */
  readonly name?: string;
  readonly onChangeName?: (name: string) => void;
}) {
  const [friends, setFriends] = useState<FriendCount>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrolled = useRef(false);
  const create = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await onCreate(friends);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  const chip = (active: boolean): React.CSSProperties => ({
    background: active ? 'var(--t-border-soft)' : 'transparent',
    color: active ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
    borderColor: active ? 'var(--t-gold)' : 'var(--t-border-mid)',
    fontFamily: 'Outfit, sans-serif',
  });
  const label: React.CSSProperties = {
    color: 'var(--t-text-muted)',
    fontFamily: 'Outfit, sans-serif',
    letterSpacing: '0.08em',
  };
  const bots = otherSeats - friends;
  return (
    <section
      ref={(el) => {
        // Opened from "Play with friends": bring it on screen (a phone shows
        // the rules above it).
        if (el && !scrolled.current) {
          scrolled.current = true;
          el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        }
      }}
      aria-label="Play online"
      className="t-online mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border px-4 py-2"
      style={{ borderColor: 'var(--t-gold)', background: 'var(--t-panel-soft)' }}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase" style={label}>
          Friends coming
        </span>
        {([1, 2, 3, 4, 5] as const).filter((n) => n <= otherSeats).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={friends === n}
            onClick={() => setFriends(n)}
            className="min-h-11 min-w-11 rounded-sm border px-3 text-sm font-semibold"
            style={chip(friends === n)}
          >
            {n}
          </button>
        ))}
      </div>
      {onChangeName !== undefined && (
        <div className="flex min-w-48 flex-1 items-center gap-2">
          <label htmlFor="play-online-name" className="whitespace-nowrap text-xs font-semibold uppercase" style={label}>
            Your name
          </label>
          <input
            id="play-online-name"
            type="text"
            value={name}
            maxLength={64}
            autoComplete="nickname"
            placeholder="so your friends know it's you"
            onChange={(e) => onChangeName(e.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-sm border px-3 text-sm"
            style={{ background: 'var(--t-panel)', color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
          />
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void create()}
        className="t-hover-fill min-h-11 grow rounded-md sm:grow-0 border px-4 text-sm font-semibold uppercase tracking-widest"
        style={{ ...chip(true), opacity: busy ? 0.6 : 1 }}
      >
        {busy ? 'creating…' : 'create table'}
      </button>
      <p className="m-0 w-full text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
        A new {gameName} table for you and {friends === 1 ? 'one friend' : `${friends} friends`}
        {bots === 0 ? '.' : `; ${bots} bot${bots === 1 ? '' : 's'} fill the other seat${bots === 1 ? '' : 's'}.`} Next
        you get a link to send; the cards are dealt when everyone is in.
      </p>
      {rules.length > 0 && (
        <p className="m-0 w-full text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          <strong style={{ color: 'var(--t-gold-bright)' }}>House rules: {rules.join(' · ')}.</strong> Everyone at the table sees them. Change them in
          Settings → Game.
        </p>
      )}
      {error !== null && (
        <p role="alert" className="m-0 w-full text-xs" style={{ color: 'var(--t-rose, #c97070)' }}>
          Couldn&apos;t create the table: {error}
        </p>
      )}
    </section>
  );
}
