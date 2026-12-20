// A seat's bid card (convention card), opened from the seat at the table.
//
// A bot's card is what that bot's system bids (data/bidCard.ts, written from
// the bidder), every line with a link to where the convention is described,
// and a "Where these come from" note on how the auction's explanations are
// made. The viewer's own card is theirs to fill in: it starts from a preset
// and is saved in this browser with the rest of their settings. Loaded lazily:
// nothing here is on the first-paint path.

import '../styles/bidcard.css';
import { useEffect, useLayoutEffect, useState } from 'react';
import type { BiddingStyleId, BiddingSystemId } from '../../core/types.js';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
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
  | { readonly kind: 'bot'; readonly name: string; readonly system: BiddingSystemId; /** The bot's bidding style when it is not Standard. */ readonly style?: BiddingStyleId }
  | { readonly kind: 'me'; readonly name: string; readonly partnershipSystem: BiddingSystemId }
  | { readonly kind: 'unknown'; readonly name: string };

interface BidCardModalProps {
  readonly subject: BidCardSubject;
  readonly onClose: () => void;
}

const GOLD = 'var(--t-gold-bright)';
const label = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.06em' } as const;

export function BidCardModal({ subject, onClose }: BidCardModalProps) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const [mine, setMine] = useState<MyBidCard | null>(() => (subject.kind === 'me' ? loadMyBidCard() : null));
  const [editing, setEditing] = useState(false);
  const [showSources, setShowSources] = useState(false);

  const card: BidCard | null =
    subject.kind === 'bot'
      ? botBidCard(subject.system, subject.style)
      : subject.kind === 'me'
        ? (mine ?? botBidCard(subject.partnershipSystem))
        : null;

  const title = subject.kind === 'me' ? 'Your bid card' : `${subject.name}’s bid card`;

  // A card is ten sections: more than one screen holds. Read, it is a few pages of whole sections,
  // each sized to the window (three columns wide, two on a tablet, one on a phone), with the page's
  // sections named beside the arrows. Edited, it is one form, every section in reach.
  const wide = useMediaQuery('(min-width: 1100px)');
  const mid = useMediaQuery('(min-width: 700px)');
  const [pageIdx, setPageIdx] = useState(0);
  // The budget follows the window's height as well as its columns.
  const [height, setHeight] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight));
  useEffect(() => {
    const onResize = () => {
      setHeight(window.innerHeight);
      setFit(1);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // The budgets were set at 24 px type; a large monitor's bigger type (theme.css) holds less text in the same window.
  const rem = typeof window === 'undefined' ? 24 : parseFloat(getComputedStyle(document.documentElement).fontSize) || 24;
  // Your own card has a row of buttons under it: that much less room for the page.
  const tall = Math.max(0.5, (height - (subject.kind === 'me' ? 340 : 260)) / 640) * Math.min(1, 24 / rem) ** 2;
  // An upright phone's page is as much as its screen holds under the card's heading (it was two or three rows,
  // half a screen, and the card came to thirty-one pages). A phone on its side has no height for a page: one list that scrolls.
  const budget = height < 520 ? Infinity : wide ? 2000 * tall : mid ? 900 * tall : Math.max(300, (height - (subject.kind === 'me' ? 350 : 290)) * 2.2);
  // (The wide budget is generous on purpose: 1450 left a third of a laptop's window empty under seven pages. The loop below trims a page that runs over.)
  // The budget counts words, and how tall words stand depends on the look's type and the column's width: a page
  // that still runs past the screen gives up an eighth of its budget until it fits (a page never scrolls).
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const box = dialogRef.current?.parentElement;
    if (box && !editing && !showSources && budget !== Infinity && fit > 0.5 && box.scrollHeight > box.clientHeight + 1) setFit(fit * 0.88);
  }, [dialogRef, editing, showSources, budget, fit, pageIdx, mine]);
  const pages = paginate(card?.sections ?? [], editing ? Infinity : budget * fit);
  const at = Math.min(pageIdx, Math.max(0, pages.length - 1));
  const shown = pages[at] ?? [];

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
      style={{ background: 'var(--t-modal-backdrop)' }}
      onClick={backdropClose(onClose)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="t-bidcard-dialog w-full max-w-2xl rounded-xl p-4 sm:p-5"
        // The dialog's own ground, not the panel's: three looks (New York, Berlin, Tokyo) have a clear panel, and the card was set over the table.
        style={{ background: 'var(--t-modal-bg)', border: '1px solid var(--t-gold)', color: 'var(--t-text)' }}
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
          <div className="t-bidcard">
            {pages.length > 1 && (
              <div className="mb-2 flex items-center gap-2 text-sm" style={{ columnSpan: 'all', color: 'var(--t-text-3)' }}>
                <ActionButton onClick={() => setPageIdx(Math.max(0, at - 1))} disabled={at === 0}>
                  ‹ Back
                </ActionButton>
                <ActionButton onClick={() => setPageIdx(Math.min(pages.length - 1, at + 1))} disabled={at === pages.length - 1}>
                  Next ›
                </ActionButton>
                <span aria-live="polite">
                  Page {at + 1} of {pages.length}
                </span>
              </div>
            )}
            {shown.map(({ section, si, rows }) => (
              <section key={`${section.id}-${rows[0]?.ri ?? 0}`} aria-label={section.title} className="mb-3">
                <h3 className="mb-1 text-xs font-semibold uppercase" style={{ ...label, color: GOLD, breakAfter: 'avoid' }}>
                  {section.title}
                </h3>
                {/* Each row is a block, so a long section runs on into the next column. */}
                <dl className="text-sm leading-snug">
                  {rows.map(({ row, ri }) => (
                    <div key={`${section.id}-${ri}`} className="flex gap-x-3 py-0.5" style={{ breakInside: 'avoid' }}>
                      <dt className="w-24 shrink-0 font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', color: 'var(--t-text)' }}>
                        {row.label}
                      </dt>
                      <dd className="min-w-0 flex-1" style={{ color: 'var(--t-text-3)' }}>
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

        <div className="mt-2 border-t pt-2" style={{ borderColor: 'var(--t-border-mid)' }}>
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

type Section = BidCard['sections'][number];
type Part = { readonly section: Section; readonly si: number; readonly rows: readonly { readonly row: Section['rows'][number]; readonly ri: number }[] };

/** Sections in order, as many rows to a page as the budget of text allows (a row costs its words plus its label); a long section carries over. */
function paginate(sections: readonly Section[], budget: number): Part[][] {
  const pages: Part[][] = [[]];
  let used = 0;
  sections.forEach((section, si) => {
    let part: { row: Section['rows'][number]; ri: number }[] = [];
    const flush = () => {
      if (part.length > 0) pages[pages.length - 1]!.push({ section, si, rows: part });
      part = [];
    };
    used += 60;
    section.rows.forEach((row, ri) => {
      const cost = 45 + row.value.length;
      if (used + cost > budget && used > 60) {
        flush();
        pages.push([]);
        used = 60;
      }
      part.push({ row, ri });
      used += cost;
    });
    flush();
  });
  return pages.filter((p) => p.length > 0);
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

function ActionButton({ onClick, children, disabled = false }: { readonly onClick: () => void; readonly children: string; readonly disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="t-hover-fill rounded-md border px-4 py-1.5 text-xs font-semibold uppercase tracking-widest"
      style={{ borderColor: 'var(--t-gold)', color: GOLD, fontFamily: 'Outfit, sans-serif', opacity: disabled ? 0.4 : 1 }}
    >
      {children}
    </button>
  );
}
