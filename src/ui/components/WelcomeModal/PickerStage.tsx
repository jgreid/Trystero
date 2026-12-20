// The home screen (3.1 redesign step 5), the first stage of the welcome modal:
// Continue the match in progress, Today's board, play the bots or friends,
// and the game library with filters (players, partners, bidding, length).

import { useState } from 'react';
import { COMING_NEXT, type GameId } from '../../data/gameCatalog.js';
import { markNewsSeen, unseenNews } from '../../data/whatsNew.js';
import { Brand } from './Brand.js';
import { GameLibrary } from './GameLibrary.js';
import { Modal } from './Modal.js';
import { TESTING_GUIDE_URL, reportTarget } from '../../data/reportProblem.js';
import { BUILT_IN_REPORT_TO } from '../../data/buildConfig.js';
import { computeStreak, dailyKey, playedDays, streakText } from '../../data/dailyStreak.js';

// The tester guide lives in the repository, so it is linked only from a build
// that reports to GitHub (a deployment for friends of a private repository
// sets VITE_REPORT_TO and would otherwise link a 404).
const SHOW_TESTER_GUIDE = reportTarget(BUILT_IN_REPORT_TO).kind === 'github';

/**
 * What the daily board's button adds once you have played one: your streak, or
 * that today's deal is waiting. An invitation, not a warning: nothing here
 * counts days missed. Empty until then (the board explains itself when opened).
 */
export function dailyTileText(now: Date = new Date()): string {
  let storage: Storage | null = null;
  try {
    storage = window.localStorage ?? null;
  } catch {
    /* blocked: nothing to add */
  }
  const s = computeStreak(playedDays(storage), dailyKey(now));
  if (s.total === 0) return '';
  if (s.playedToday) return streakText(s) || 'Played today';
  return s.current > 0 ? `${streakText(s)}, today's deal is waiting` : "Today's deal is waiting";
}

const localStore = (): Storage | null => {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
};

const DAILY_CLASS = 't-daily t-hover-tile flex min-h-11 items-center justify-center whitespace-nowrap rounded-md text-sm font-semibold';
const DAILY_STYLE = { minWidth: 0, paddingInline: '0.4rem', border: '1px solid var(--t-gold)', color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', textDecoration: 'none' } as const;

/** The daily pages: the address, the button's word, and the link's whole name. */
const DAILIES = [
  ['?daily', 'Bridge', "Today's Bridge board"],
  ['?daily=hearts', 'Hearts', "Today's Hearts hand"],
  ['?daily=spades', 'Spades', "Today's Spades hand"],
  ['?daily=horn', 'Muted Horn', "Today's Muted Horn lot"],
] as const;

export function PickerStage({
  onSelect,
  onClose,
  friends = false,
  onChooseFriends,
  resume,
}: {
  /** The match in progress: a Continue card at the top that returns to it. */
  readonly resume?: { readonly title: string; readonly detail: string; readonly onContinue: () => void };
  readonly onSelect: (id: GameId) => void;
  readonly onClose?: () => void;
  /** "Play with friends" chosen on this screen: the next intro opens its friends box. */
  readonly friends?: boolean;
  /** Present when the build has a lobby: offers bots / friends up front. */
  readonly onChooseFriends?: (friends: boolean) => void;
}) {
  // What a returning player has not seen since the last update (data/whatsNew.ts): shown until dismissed or a game is picked.
  const [news, setNews] = useState(() => unseenNews(localStore()));
  const sawNews = () => {
    if (!news) return;
    markNewsSeen(localStore());
    setNews(null);
  };
  return (
    <Modal {...(onClose ? { onClose } : {})} ariaLabel="Trystero — pick a game" maxWidth={620}>
      {/* One row that wraps: the name over the door, then what to do (carry on, bots or friends, today's board). The close button has the corner. */}
      <div className="t-home-top">
        <Brand />
        {resume && (
          <button
            type="button"
            onClick={resume.onContinue}
            className="t-resume t-hover-tile min-h-11 rounded-md px-4 text-left"
            style={{ background: 'var(--t-gold-bright)', color: 'var(--t-bg)', border: '1px solid var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}
          >
            <strong className="text-base font-semibold">{resume.title}</strong> <span className="text-sm">{resume.detail}</span>
          </button>
        )}
        <div className="t-home-acts">
        {onChooseFriends !== undefined && (
          <div className="t-who flex gap-2" role="group" aria-label="Who are you playing with?">
            {([false, true] as const).map((f) => (
              <button
                key={String(f)}
                type="button"
                aria-pressed={friends === f}
                aria-label={f ? 'Play with friends' : 'Play the bots'}
                onClick={() => onChooseFriends(f)}
                className="t-hover-fill min-h-11 flex-1 whitespace-nowrap rounded-md border px-3 text-sm font-semibold"
                style={{
                  background: friends === f ? 'var(--t-border-soft)' : 'transparent',
                  color: friends === f ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                  borderColor: friends === f ? 'var(--t-gold)' : 'var(--t-border-mid)',
                  fontFamily: 'Outfit, sans-serif',
                }}
              >
                <span className="t-who-x">{f ? 'Play with ' : 'Play the '}</span>
                {f ? 'friends' : 'bots'}
              </button>
            ))}
          </div>
        )}
        </div>
        {!friends && (
          <div className="t-home-acts" style={{ alignItems: 'center' }}>
          {/* Today's deals: one word and a short button each, so four fit where two stood. The streak is the Bridge board's (its own result card has the rest). */}
          <span className="text-sm font-semibold" style={{ flex: 'none', color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }} aria-hidden="true">
            Today
          </span>
          {DAILIES.map(([href, name, label]) => {
            const tile = href === '?daily' ? dailyTileText() : '';
            return (
              <a key={href} href={href} className={DAILY_CLASS} style={DAILY_STYLE} aria-label={tile === '' ? label : `${label} · ${tile}`} title={tile === '' ? label : `${label} · ${tile}`}>
                {name === 'Muted Horn' ? (
                  <>
                    <span className="t-who-x">Muted&nbsp;</span>Horn
                  </>
                ) : (
                  name
                )}
              </a>
            );
          })}
          </div>
        )}
      </div>
      {news && (
        <div
          role="note"
          aria-label="What's new"
          style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', margin: '0 0 0.5rem', padding: '0.4rem 0.4rem 0.4rem 0.75rem', border: '1px solid var(--t-gold)', borderRadius: 6, fontFamily: 'Outfit, sans-serif', fontSize: '0.95rem', lineHeight: 1.35, color: 'var(--t-text)' }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ color: 'var(--t-gold-bright)' }}>New since your last visit</strong>
            {/* One line an item on a phone, all of them on one line of a wide window. */}
            <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '0 1.5rem', margin: '0.15rem 0 0', padding: 0, listStyle: 'none' }}>
              {news.items.map((item) => (
                <li key={item}>
                  <span aria-hidden="true" style={{ color: 'var(--t-gold)' }}>• </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <button type="button" onClick={sawNews} aria-label="Dismiss what's new" className="t-hover-text" style={{ flex: 'none', minWidth: 44, minHeight: 44, borderRadius: 6, border: '1px solid var(--t-border-mid)', background: 'transparent', color: 'var(--t-gold-bright)', fontWeight: 600 }}>
            OK
          </button>
        </div>
      )}
      <GameLibrary
        onSelect={(id) => {
          sawNews();
          onSelect(id);
        }}
      />

      {/* The help page, in plain words (HelpPage.tsx): the one link a new player needs before a table exists. Outside the foot, whose type is small. */}
      <div className="text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <a href="?help" className="t-hover-text" style={{ display: 'inline-flex', minHeight: 36, alignItems: 'center', padding: '0 0.75rem', fontSize: '1rem', color: 'var(--t-gold-bright)', fontWeight: 600, textDecoration: 'underline' }}>
          Help: how it works
        </a>
      </div>

      {/* One line under the index on a wide window (theme.css), stacked on a phone. */}
      <div className="t-home-foot">
      {COMING_NEXT.length > 0 && (
      <div
        className="mb-4 border-b pb-4 text-center"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <div
          className="mb-1.5 text-xs"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          Coming next
        </div>
        <div
          className="text-sm italic"
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            color: 'var(--t-text-3)',
            letterSpacing: '0.04em',
          }}
        >
          {COMING_NEXT.join(' · ')}
        </div>
      </div>
      )}

      <div
        className="pt-2 text-center text-sm italic"
        style={{ fontFamily: 'Cormorant Garamond, serif', color: 'var(--t-text-muted)' }}
      >
        Trystero takes its name from the secret postal network in Thomas Pynchon's The Crying of Lot 49.{' '}
        <br />
        Look for the muted post horn.
      </div>
      {SHOW_TESTER_GUIDE && (
        <div
          className="mt-3 text-center text-xs"
          style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-muted)' }}
        >
          <a
            href={TESTING_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="t-hover-text inline-flex min-h-11 items-center px-2"
            style={{ color: 'var(--t-text-muted)', textDecoration: 'none' }}
          >
            Testing Trystero? Read the tester guide ↗
          </a>
        </div>
      )}
      </div>
    </Modal>
  );
}
