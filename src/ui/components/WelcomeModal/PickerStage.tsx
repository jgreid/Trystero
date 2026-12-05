// Game-tile picker — the first stage of the welcome modal.

import { COMING_NEXT, GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { Brand } from './Brand.js';
import { Modal } from './Modal.js';
import { TESTING_GUIDE_URL, reportTarget } from '../../data/reportProblem.js';
import { BUILT_IN_REPORT_TO } from '../../data/buildConfig.js';

// The tester guide lives in the repository, so it is linked only from a build
// that reports to GitHub (a deployment for friends of a private repository
// sets VITE_REPORT_TO and would otherwise link a 404).
const SHOW_TESTER_GUIDE = reportTarget(BUILT_IN_REPORT_TO).kind === 'github';

export function PickerStage({
  onSelect,
  onClose,
  friends = false,
  onChooseFriends,
}: {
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
      {onChooseFriends !== undefined && (
        <div className="mb-4 flex justify-center gap-2" role="group" aria-label="Who are you playing with?">
          {([false, true] as const).map((f) => (
            <button
              key={String(f)}
              type="button"
              aria-pressed={friends === f}
              onClick={() => onChooseFriends(f)}
              className="t-hover-fill min-h-11 rounded-md border px-4 text-xs font-semibold uppercase tracking-widest"
              style={{
                background: friends === f ? 'var(--t-border-soft)' : 'transparent',
                color: friends === f ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                borderColor: friends === f ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {f ? 'Play with friends' : 'Play the bots'}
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
            className="block uppercase"
            style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', fontSize: '0.75rem', letterSpacing: '0.24em', fontWeight: 600 }}
          >
            Today's Bridge board
          </span>
          <span className="mt-0.5 block text-sm" style={{ color: 'var(--t-text-muted)' }}>
            One deal for everyone, played with the bots and scored against par. Share how you did.
          </span>
        </a>
      )}
      <div
        className="mb-3 text-center uppercase"
        style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '0.7rem',
          letterSpacing: '0.32em',
          color: 'var(--t-gold)',
          fontWeight: 600,
        }}
      >
        {friends ? 'pick a game to play with friends' : 'pick a game'}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {GAME_ORDER.map((id, i) => {
          const c = GAME_CATALOG[id];
          const isLast = i === GAME_ORDER.length - 1 && GAME_ORDER.length % 2 === 1;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`t-hover-tile rounded-sm px-4 py-3 text-left transition-all ${isLast ? 'sm:col-span-2' : ''}`}
              style={{
                background: 'var(--t-panel)',
                border: '1px solid var(--t-border-mid)',
                cursor: 'pointer',
              }}
            >
              <div className="flex items-baseline justify-between">
                <div
                  style={{
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                    fontSize: '1.4rem',
                    fontWeight: 600,
                    color: 'var(--t-text)',
                    lineHeight: 1.1,
                  }}
                >
                  {c.def.name}
                </div>
                <div
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.65rem',
                    color: 'var(--t-text-fade)',
                    letterSpacing: '0.08em',
                  }}
                >
                  {c.era}
                </div>
              </div>
              <div
                className="mt-1.5"
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '0.78rem',
                  color: 'var(--t-text-3)',
                  letterSpacing: '0.01em',
                }}
              >
                {c.tagline}
              </div>
            </button>
          );
        })}
      </div>

      <div
        className="mb-4 border-b pb-4 text-center"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <div
          className="mb-1.5 text-[10px] uppercase"
          style={{
            letterSpacing: '0.25em',
            color: 'var(--t-text-fade)',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          coming next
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

      <div
        className="pt-2 text-center italic"
        style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: '0.85rem',
          color: 'var(--t-text-fade)',
          lineHeight: 1.5,
        }}
      >
        <span style={{ color: 'var(--t-text-dim)' }}>Trystero</span> takes its name from the
        secret postal network in Thomas Pynchon's{' '}
        <span style={{ color: 'var(--t-text-dim)' }}>The Crying of Lot 49</span>.
        <br />
        Look for the muted post horn.
      </div>
      {SHOW_TESTER_GUIDE && (
        <div
          className="mt-3 text-center text-[11px] uppercase"
          style={{ fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em', color: 'var(--t-text-fade)' }}
        >
          <a
            href={TESTING_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="t-hover-text inline-flex min-h-11 items-center px-2"
            style={{ color: 'var(--t-text-muted)', textDecoration: 'none' }}
          >
            testing Trystero? read the tester guide ↗
          </a>
        </div>
      )}
    </Modal>
  );
}
