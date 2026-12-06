// A seat's bid card (convention card), opened from the seat at the table.
//
// A bot's card is what that bot's system bids (data/bidCard.ts, written from
// the bidder), every line with a link to where the convention is described,
// and a "Where these come from" note on how the auction's explanations are
// made. The viewer's own card is theirs to fill in: it starts from a preset
// and is saved in this browser with the rest of their settings. Loaded lazily:
// nothing here is on the first-paint path.

import { useState } from 'react';
import type { BiddingSystemId } from '../../core/types.js';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import {
  type BidCard,
  type MyBidCard,
  SOURCES,
  type SourceId,
  botBidCard,
  clearMyBidCard,
  loadMyBidCard,
  presetCard,
  saveMyBidCard,
} from '../data/bidCard.js';

export type BidCardSubject =
  | { readonly kind: 'bot'; readonly name: string; readonly system: BiddingSystemId }
  | { readonly kind: 'me'; readonly name: string; readonly partnershipSystem: BiddingSystemId }
  | { readonly kind: 'unknown'; readonly name: string };

interface BidCardModalProps {
  readonly subject: BidCardSubject;
  readonly onClose: () => void;
}

const GOLD = 'var(--t-gold-bright)';
const label = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.16em' } as const;

export function BidCardModal({ subject, onClose }: BidCardModalProps) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const [mine, setMine] = useState<MyBidCard | null>(() => (subject.kind === 'me' ? loadMyBidCard() : null));
  const [editing, setEditing] = useState(false);
  const [showSources, setShowSources] = useState(false);

  const card: BidCard | null =
    subject.kind === 'bot'
      ? botBidCard(subject.system)
      : subject.kind === 'me'
        ? (mine ?? botBidCard(subject.partnershipSystem))
        : null;

  const title = subject.kind === 'me' ? 'Your bid card' : `${subject.name}’s bid card`;

  const edit = (sectionIdx: number, rowIdx: number, value: string) => {
    const base = mine ?? presetCard(subject.kind === 'me' ? subject.partnershipSystem : 'sa');
    const sections = base.sections.map((s, i) =>
      i !== sectionIdx ? s : { ...s, rows: s.rows.map((r, j) => (j !== rowIdx ? r : { ...r, value })) },
    );
    setMine({ ...base, sections });
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto p-3 sm:p-6"
      style={{ background: 'rgba(0,0,0,0.8)' }}
      onClick={backdropClose(onClose)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-2xl rounded-xl p-4 sm:p-6"
        style={{ background: 'var(--t-panel)', border: '1px solid var(--t-gold)', color: 'var(--t-text)' }}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase" style={label}>
              {title}
            </div>
            <div className="text-2xl italic" style={{ color: GOLD, fontFamily: 'Cormorant Garamond, serif' }}>
              {card ? card.system : 'No card shared'}
            </div>
            {subject.kind === 'bot' && (
              <div className="mt-1 text-sm" style={{ color: 'var(--t-text-3)' }}>
                This is exactly what the bot bids. Point at any call in the auction to see what it showed.
              </div>
            )}
            {subject.kind === 'me' && (
              <div className="mt-1 text-sm" style={{ color: 'var(--t-text-3)' }}>
                {mine
                  ? 'Your own card, saved in this browser. The bots don’t change how they bid to match it.'
                  : 'You haven’t filled in a card yet: this is your partnership’s system. Edit it to make it yours.'}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close bid card" className="t-hover-fill rounded-md border px-3 py-1 text-sm" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}>
            Close
          </button>
        </div>

        {!card && (
          <p className="text-sm" style={{ color: 'var(--t-text-3)' }}>
            {subject.name} hasn’t shared a bid card. Ask them what they play.
          </p>
        )}

        {card && (
          <div className="space-y-4">
            {card.sections.map((section, si) => (
              <section key={section.id} aria-label={section.title}>
                <h3 className="mb-1 text-xs font-semibold uppercase" style={{ ...label, color: GOLD }}>
                  {section.title}
                </h3>
                <dl className="grid grid-cols-[minmax(6rem,9rem)_1fr] gap-x-3 gap-y-1 text-sm">
                  {section.rows.map((row, ri) => (
                    <div key={`${section.id}-${ri}`} className="contents">
                      <dt className="font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text)' }}>
                        {row.label}
                      </dt>
                      <dd style={{ color: 'var(--t-text-3)' }}>
                        {editing ? (
                          <textarea
                            aria-label={`${section.title}: ${row.label}`}
                            rows={2}
                            className="w-full resize-y rounded-sm border px-2 py-0.5"
                            style={{ background: 'var(--t-bg)', borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}
                            value={row.value}
                            onChange={(e) => edit(si, ri, e.target.value)}
                          />
                        ) : (
                          <>
                            {row.value}
                            {row.source && <SourceLink id={row.source} />}
                          </>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
            {subject.kind === 'me' && (editing || (mine?.notes ?? '') !== '') && (
              <section aria-label="Notes">
                <h3 className="mb-1 text-xs font-semibold uppercase" style={{ ...label, color: GOLD }}>
                  Notes
                </h3>
                {editing ? (
                  <textarea
                    aria-label="Notes"
                    rows={3}
                    className="w-full rounded-sm border px-2 py-1 text-sm"
                    style={{ background: 'var(--t-bg)', borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}
                    value={mine?.notes ?? ''}
                    onChange={(e) => setMine({ ...(mine ?? presetCard(subject.partnershipSystem)), notes: e.target.value })}
                  />
                ) : (
                  <p className="whitespace-pre-wrap text-sm" style={{ color: 'var(--t-text-3)' }}>{mine?.notes}</p>
                )}
              </section>
            )}
          </div>
        )}

        {subject.kind === 'me' && (
          <div className="mt-4 flex flex-wrap gap-2">
            {editing ? (
              <>
                <ActionButton
                  onClick={() => {
                    if (mine) saveMyBidCard(mine);
                    setEditing(false);
                  }}
                >
                  Save card
                </ActionButton>
                <ActionButton
                  onClick={() => {
                    setMine(loadMyBidCard());
                    setEditing(false);
                  }}
                >
                  Cancel
                </ActionButton>
              </>
            ) : (
              <ActionButton onClick={() => setEditing(true)}>{mine ? 'Edit card' : 'Fill in my card'}</ActionButton>
            )}
            {mine && !editing && (
              <ActionButton
                onClick={() => {
                  clearMyBidCard();
                  setMine(null);
                }}
              >
                Reset to the preset
              </ActionButton>
            )}
          </div>
        )}

        <div className="mt-5 border-t pt-3" style={{ borderColor: 'var(--t-border-mid)' }}>
          <button
            type="button"
            className="text-xs font-semibold uppercase underline-offset-2 hover:underline"
            style={{ ...label, color: GOLD }}
            aria-expanded={showSources}
            onClick={() => setShowSources((v) => !v)}
          >
            Where these explanations come from {showSources ? '▴' : '▾'}
          </button>
          {showSources && <SourcesNote />}
        </div>
      </div>
    </div>
  );
}

function SourceLink({ id }: { readonly id: SourceId }) {
  const s = SOURCES[id];
  return (
    <a
      href={s.url}
      target="_blank"
      rel="noreferrer noopener"
      className="ml-1.5 whitespace-nowrap text-xs underline-offset-2 hover:underline"
      style={{ color: 'var(--t-gold-mid)' }}
      title={s.title}
    >
      source ↗
    </a>
  );
}

function SourcesNote() {
  return (
    <div className="mt-2 space-y-2 text-sm" style={{ color: 'var(--t-text-3)' }}>
      <p>
        Every explanation you see in the auction is generated by the game from the calls made so far and the bidding system of the side that made
        them. It is written from the same rules the bots use to choose their calls, and an automated test bids thousands of deals and checks every
        explained point range and suit length against the hand that actually made the call, so an explanation can’t quietly drift from what the bots do.
      </p>
      <p>
        The system itself is Standard American with five-card majors, close to the ACBL’s Standard American Yellow Card, with the
        simplifications listed under “Not played”. The Forcing 1♣ option is the weak-balanced half of the Polish and Swedish club systems.
        Hand valuation uses high-card points, the Rule of 20 for openings and the Losing-Trick Count once a fit is found.
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        {(Object.keys(SOURCES) as SourceId[]).map((id) => (
          <li key={id}>
            <a href={SOURCES[id].url} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:underline" style={{ color: 'var(--t-gold-mid)' }}>
              {SOURCES[id].title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActionButton({ onClick, children }: { readonly onClick: () => void; readonly children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="t-hover-fill rounded-md border px-4 py-1.5 text-xs font-semibold uppercase tracking-widest"
      style={{ borderColor: 'var(--t-gold)', color: GOLD, fontFamily: 'Outfit, sans-serif' }}
    >
      {children}
    </button>
  );
}
