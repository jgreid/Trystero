// "Play online" on the intro stage (V3_HARDENING_PLAN E2): pick how many
// friends are coming, press one button, and land at a new remote table whose
// waiting panel carries the invite to share. The other seats go to
// server-side bots. Shown only when this build knows a lobby (VITE_LOBBY_URL,
// or one typed into Settings → Network).

import { useState } from 'react';

export type FriendCount = 1 | 2 | 3;

export function PlayOnline({
  gameName,
  onCreate,
  name = '',
  onChangeName,
}: {
  readonly gameName: string;
  /** Create the table; rejects with a readable message when the lobby refuses. */
  readonly onCreate: (friends: FriendCount) => Promise<void>;
  /** The name the friends will see (R23), saved as it is typed. */
  readonly name?: string;
  readonly onChangeName?: (name: string) => void;
}) {
  const [friends, setFriends] = useState<FriendCount>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  return (
    <section
      aria-label="Play online"
      className="mt-4 rounded-md border px-4 py-3"
      style={{ borderColor: 'var(--t-border-soft)', background: 'var(--t-panel-soft)' }}
    >
      <div
        className="mb-2 text-xs font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
      >
        Play online
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          with
        </span>
        {([1, 2, 3] as const).map((n) => (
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
        <span className="text-sm" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          {friends === 1 ? 'friend' : 'friends'}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void create()}
          className="ml-auto min-h-11 rounded-md border px-4 text-xs font-semibold uppercase tracking-widest"
          style={{ ...chip(true), opacity: busy ? 0.6 : 1 }}
        >
          {busy ? 'creating…' : 'create table'}
        </button>
      </div>
      {onChangeName !== undefined && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label
            htmlFor="play-online-name"
            className="text-sm"
            style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
          >
            as
          </label>
          <input
            id="play-online-name"
            type="text"
            value={name}
            maxLength={64}
            autoComplete="nickname"
            placeholder="your name"
            onChange={(e) => onChangeName(e.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-sm border px-3 text-sm"
            style={{ background: 'var(--t-panel)', color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
          />
        </div>
      )}
      <p
        className="mt-2 text-[11px] italic leading-snug"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        A new {gameName} table; {3 - friends === 0 ? 'no bots' : `${3 - friends} bot${3 - friends === 1 ? '' : 's'}`} fill
        the other seats. You get a link to send your friends.
      </p>
      {error !== null && (
        <p role="alert" className="mt-2 text-xs" style={{ color: 'var(--t-rose, #c97070)' }}>
          Couldn&apos;t create the table: {error}
        </p>
      )}
    </section>
  );
}
