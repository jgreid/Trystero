// The seat card (3.1 redesign step 4): tap a seat's name at the table to see who sits
// there, how that bot plays, and what the seat has shown this hand — its
// calls or bid, the cards it has played, the suits it is out of — with its
// match score. In Bridge it also opens the seat's bid card. Words come from
// data/seatCard.ts; loaded lazily, nothing here is on the first-paint path.

import { useState, type ReactNode } from 'react';
import type { StandardSuit } from '../../core/types.js';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import { formatScore } from '../data/formatScore.js';
import type { SeatCardFacts } from '../data/seatCard.js';
import { MiniCard } from './MiniCard.js';
import { portraitHue } from '../data/rivals.js';
import { forget, notebookOf } from '../data/regularsTalk.js';

const SUIT: Readonly<Record<StandardSuit, { glyph: string; red: boolean; name: string }>> = {
  spades: { glyph: '♠', red: false, name: 'spades' },
  hearts: { glyph: '♥', red: true, name: 'hearts' },
  diamonds: { glyph: '♦', red: true, name: 'diamonds' },
  clubs: { glyph: '♣', red: false, name: 'clubs' },
};

const heading = { color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' } as const;
const body = { color: 'var(--t-text-3)' } as const;

export interface SeatCardModalProps {
  readonly facts: SeatCardFacts;
  readonly onClose: () => void;
  /** Bridge: open this seat's bid card (absent when the seat has none to show). */
  readonly onBidCard?: () => void;
  /** Memory aids (the cards the seat has played, the suits it is out of): the Beginner level only. Played cards are not open information. */
  readonly aids?: boolean;
}

export function SeatCardModal({ facts, onClose, onBidCard, aids = false }: SeatCardModalProps) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const title = facts.who === 'You' ? 'Your seat' : `${facts.name}’s seat`;
  const thisHand: string[] = [...facts.roles];
  if (facts.bid) thisHand.push(facts.bid);
  thisHand.push(`${facts.tricks} trick${facts.tricks === 1 ? '' : 's'} taken`);
  // What this regular remembers about the player (Claude-powered regulars): the player's own, kept in this browser.
  const [notes, setNotes] = useState(() => (facts.who === 'You' ? [] : notebookOf(facts.name)));
  const forgetNote = (index: number | null) => {
    forget(facts.name, index);
    setNotes(notebookOf(facts.name));
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={backdropClose(onClose)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl"
        style={{ background: 'var(--t-bg)', border: '1px solid var(--t-gold)', color: 'var(--t-text)', boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <Portrait name={facts.name} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-2xl italic" style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}>
              {facts.name}
            </div>
            <div className="text-sm" style={body}>
              {facts.who}
              {facts.partner ? ` · partner ${facts.partner}` : ''}
              {` · score ${formatScore(facts.score)}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="t-hover-fill shrink-0 rounded-md border px-3 py-1 text-sm"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}
          >
            Close
          </button>
        </div>

        {facts.record && (
          <Section title="Head to head at this game">
            <p className="text-sm" style={body}>{facts.record}</p>
          </Section>
        )}

        {notes.length > 0 && (
          <Section title={`What ${facts.name} remembers about you`}>
            <ul className="m-0 list-none p-0">
              {notes.map((note, i) => (
                <li key={`${i}:${note}`} className="mb-1 flex items-start justify-between gap-2 text-sm" style={body}>
                  <span className="min-w-0 flex-1">{note}</span>
                  <button
                    type="button"
                    onClick={() => forgetNote(i)}
                    aria-label={`Forget: ${note}`}
                    className="t-hover-fill shrink-0 rounded-md border px-2 py-0.5 text-sm"
                    style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}
                  >
                    Forget
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm" style={body}>
              Kept in this browser only.{' '}
              <button type="button" onClick={() => forgetNote(null)} className="underline" style={{ color: 'var(--t-text)' }}>
                Forget everything
              </button>
            </p>
          </Section>
        )}

        {facts.style && (
          <Section title="How it plays">
            <p className="text-sm" style={body}>{facts.style}</p>
          </Section>
        )}

        <Section title="This hand">
          <p className="text-sm" style={body}>{thisHand.join(' · ')}</p>
          {facts.calls.length > 0 && (
            <p className="mt-1 text-sm" aria-label="Calls this hand">
              <span style={body}>Called </span>
              {facts.calls.map((c, i) => (
                <span key={i} style={{ color: c.red ? 'var(--t-red)' : 'var(--t-text)', fontWeight: 600 }}>
                  {i > 0 ? ', ' : ''}
                  {c.text}
                </span>
              ))}
            </p>
          )}
          {aids && facts.showedOut.length > 0 && (
            <p className="mt-1 text-sm" style={body}>
              Out of{' '}
              {facts.showedOut.map((s, i) => (
                <span key={s} aria-label={SUIT[s].name} style={{ color: SUIT[s].red ? 'var(--t-red)' : 'var(--t-text)', fontWeight: 600 }}>
                  {i > 0 ? ' ' : ''}
                  {SUIT[s].glyph}
                </span>
              ))}
            </p>
          )}
        </Section>

        {aids && (
        <Section title={facts.played.length > 0 ? `Played (${facts.played.length})` : 'Played'}>
          {facts.played.length > 0 ? (
            <div className="flex flex-wrap gap-y-1 pl-2" role="group" aria-label={`Cards ${facts.name} has played this hand`}>
              {facts.played.map((card) => (
                <MiniCard key={card.id} card={card} />
              ))}
            </div>
          ) : (
            <p className="text-sm" style={body}>No cards yet this hand.</p>
          )}
        </Section>
        )}

        {onBidCard && (
          <button
            type="button"
            onClick={onBidCard}
            className="t-hover-fill mt-1 w-full rounded-md border px-3 py-2 text-sm font-semibold"
            style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)' }}
          >
            {facts.who === 'You' ? 'Your bid card' : 'Bid card'}
          </button>
        )}
      </div>
    </div>
  );
}

/** A bot's portrait: its initial on a disc in a colour of its own, the same every visit. */
function Portrait({ name }: { readonly name: string }) {
  const hue = portraitHue(name);
  return (
    <span
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl italic"
      style={{
        background: `hsl(${hue} 35% 22%)`,
        border: `1px solid hsl(${hue} 45% 55%)`,
        color: `hsl(${hue} 70% 82%)`,
        fontFamily: 'Cormorant Garamond, serif',
        fontWeight: 600,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="mb-3" aria-label={title}>
      <h3 className="mb-1 text-xs font-semibold" style={heading}>
        {title}
      </h3>
      {children}
    </section>
  );
}
