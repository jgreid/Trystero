// The friend's side of an invite: before taking a seat, say who asked them
// and to what, and ask their name, so the table shows "Ben" rather than
// "Seat 2" and nobody lands mid-pass without knowing where they are. A
// spectator link skips this (watching needs no name).

import { useState } from 'react';
import { GAME_CATALOG, type GameId } from '../../data/gameCatalog.js';
import { Modal } from './Modal.js';

export function JoinCard({
  gameId,
  from,
  name,
  onJoin,
  onWatch,
  onDecline,
}: {
  readonly gameId: GameId;
  /** The host's name from the invite, when it carried one. */
  readonly from?: string;
  /** The name saved from an earlier table, prefilled. */
  readonly name: string;
  readonly onJoin: (name: string) => void;
  readonly onWatch: () => void;
  readonly onDecline: () => void;
}) {
  const c = GAME_CATALOG[gameId];
  const [draft, setDraft] = useState(name);
  const btn = (primary: boolean): React.CSSProperties => ({
    background: primary ? 'var(--t-border-soft)' : 'transparent',
    color: primary ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
    borderColor: primary ? 'var(--t-gold)' : 'var(--t-border-mid)',
    fontFamily: 'Outfit, sans-serif',
    letterSpacing: '0.08em',
  });
  return (
    <Modal ariaLabel={`Join a game of ${c.def.name}`} maxWidth={460}>
      <p className="mb-1 text-center text-sm uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
        {from !== undefined ? `${from} invited you to` : 'You are invited to'}
      </p>
      <h2 className="mb-1 text-center text-4xl italic" style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}>
        {c.def.name}
      </h2>
      <p className="mb-5 text-center italic" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Cormorant Garamond, serif' }}>
        {c.tagline}
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onJoin(draft);
        }}
      >
        <label htmlFor="join-name" className="block text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
          Your name
        </label>
        <input
          id="join-name"
          type="text"
          value={draft}
          maxLength={64}
          autoComplete="nickname"
          placeholder={from !== undefined ? `so ${from} knows it's you` : 'so the table knows who you are'}
          onChange={(e) => setDraft(e.target.value)}
          className="min-h-11 w-full rounded-sm border px-3 text-base"
          style={{ background: 'var(--t-panel)', color: 'var(--t-text)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
        />
        <button type="submit" className="t-hover-fill min-h-12 w-full rounded-md border px-4 text-sm font-semibold uppercase" style={btn(true)}>
          join the table
        </button>
      </form>
      <p className="mt-3 text-center text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
        The rules are under Settings at the table.{' '}
        <button type="button" onClick={onWatch} className="t-hover-text min-h-11 px-1 underline">
          just watch
        </button>{' '}
        ·{' '}
        <button type="button" onClick={onDecline} className="t-hover-text min-h-11 px-1 underline">
          not now
        </button>
      </p>
    </Modal>
  );
}
