// The home screen (3.1 redesign step 5), the first stage of the welcome modal:
// Continue the match in progress, Today's board, play the bots or friends,
// and the game library with filters (players, partners, bidding, length).

import { COMING_NEXT, type GameId } from '../../data/gameCatalog.js';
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
 * The daily tile's second line: the pitch until you've played one, then your
 * streak and whether today's deal is still waiting. An invitation, not a
 * warning: nothing here counts days missed.
 */
export function dailyTileText(now: Date = new Date()): string {
  let storage: Storage | null = null;
  try {
    storage = window.localStorage ?? null;
  } catch {
    /* blocked: the pitch */
  }
  const s = computeStreak(playedDays(storage), dailyKey(now));
  if (s.total === 0) return 'One deal for everyone, played with the bots and scored against a field of bot tables. Share how you did.';
  if (s.playedToday) return `${streakText(s) || 'Played today'}. A new deal at midnight.`;
  return s.current > 0 ? `${streakText(s)}. Today's deal is waiting.` : "Today's deal is waiting. One a day, the same for everyone.";
}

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
  return (
    <Modal {...(onClose ? { onClose } : {})} ariaLabel="Trystero — pick a game" maxWidth={620}>
      <Brand />
      {resume && (
        <button
          type="button"
          onClick={resume.onContinue}
          className="t-resume t-hover-tile mb-4 block w-full rounded-md px-4 py-3 text-left"
          style={{ background: 'var(--t-gold-bright)', color: 'var(--t-bg)', border: '1px solid var(--t-gold)' }}
        >
          <span className="block text-base font-semibold" style={{ fontFamily: 'Outfit, sans-serif' }}>
            {resume.title}
          </span>
          <span className="block text-sm">{resume.detail}</span>
        </button>
      )}
      {onChooseFriends !== undefined && (
        <div className="t-who mb-3 flex justify-center gap-2" role="group" aria-label="Who are you playing with?">
          {([false, true] as const).map((f) => (
            <button
              key={String(f)}
              type="button"
              aria-pressed={friends === f}
              aria-label={f ? 'Play with friends' : 'Play the bots'}
              onClick={() => onChooseFriends(f)}
              className="t-hover-fill min-h-11 flex-1 whitespace-nowrap rounded-md border px-3 text-sm font-semibold sm:flex-none sm:px-4"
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
      {!friends && (
        <a
          href="?daily"
          className="t-hover-tile mb-4 block rounded-sm px-4 py-3 text-center"
          style={{ background: 'var(--t-panel)', border: '1px solid var(--t-gold)', textDecoration: 'none' }}
        >
          <span
            className="block"
            style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', fontSize: '0.9375rem', fontWeight: 600 }}
          >
            Today's <span className="t-who-x">Bridge </span>board
          </span>
          {/* The pitch (never played) stands down where the row is short; a streak always shows. */}
          <span className={`mt-0.5 block text-sm${dailyTileText().startsWith('One deal') ? ' t-daily-pitch' : ''}`} style={{ color: 'var(--t-text-muted)' }}>
            {dailyTileText()}
          </span>
        </a>
      )}
      <GameLibrary friends={friends} onSelect={onSelect} />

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
        className="pt-2 text-center italic"
        style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: '0.875rem',
          color: 'var(--t-text-muted)',
          lineHeight: 1.5,
        }}
      >
        <span style={{ color: 'var(--t-text-muted)' }}>Trystero</span> takes its name from the
        secret postal network in Thomas Pynchon's{' '}
        <span style={{ color: 'var(--t-text-muted)' }}>The Crying of Lot 49</span>.{' '}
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
