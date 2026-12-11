// Per-game intro stage: rules teaser + concept list + primary CTA.

import { GAME_CATALOG, type GameId, type IntroHelpers } from '../../data/gameCatalog.js';
import { Modal } from './Modal.js';
import { useState } from 'react';
import { PlayOnline, type FriendCount } from './PlayOnline.js';
import { atSeats, playingSeats, seatChoices } from '../../../core/types.js';

const introHelpers: IntroHelpers = {
  name: (text) => (
    <span
      style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontStyle: 'italic',
        fontSize: '1.25rem',
        color: 'var(--t-gold-bright)',
      }}
    >
      {text}
    </span>
  ),
  emphasis: (text, color = 'var(--t-gold-bright)') => (
    <span style={{ color, fontWeight: 600 }}>{text}</span>
  ),
  italic: (text) => (
    <span
      style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontStyle: 'italic',
        color: 'var(--t-text)',
      }}
    >
      {text}
    </span>
  ),
};

export function IntroStage({
  gameId,
  isSameAsCurrent,
  matchInProgress,
  onBack,
  onBegin,
  players,
  onChangePlayers,
  onLearn,
  length,
  onChangeLength,
  onOpenRules,
  onClose,
  onPlayOnline,
  initialFriendsOpen = false,
  remoteName,
  onChangeRemoteName,
}: {
  readonly gameId: GameId;
  readonly isSameAsCurrent: boolean;
  readonly matchInProgress: boolean;
  readonly onBack: () => void;
  readonly onBegin: () => void;
  /** Start the guided hand instead. */
  readonly onLearn?: () => void;
  /** The match length chosen for a game that offers a short game up front (Oh Hell, Wizard), with its setter. */
  readonly length?: number;
  readonly onChangeLength?: (length: number) => void;
  /** The table size chosen for a game played at more than one (Oh Hell: three to six), with its setter. */
  readonly players?: number;
  readonly onChangePlayers?: (players: number) => void;
  readonly onOpenRules?: () => void;
  readonly onClose?: () => void;
  /** Present when a lobby is configured: offer "Play online" (E2). */
  readonly onPlayOnline?: (friends: FriendCount) => Promise<void>;
  /** Open with the friends box showing ("Play with friends" chosen on the first screen). */
  readonly initialFriendsOpen?: boolean;
  /** The name the friends will see (R23), with its setter. */
  readonly remoteName?: string;
  readonly onChangeRemoteName?: (name: string) => void;
}) {
  const c = GAME_CATALOG[gameId];
  // The game at the table size picked here: its lengths, and how many chairs friends can fill.
  const def = atSeats(c.def, players);
  const sizes = seatChoices(c.def);
  const [friendsOpen, setFriendsOpen] = useState(initialFriendsOpen);
  const wideEnough = (): boolean => typeof window === 'undefined' || window.innerWidth >= 640;
  // The steps fold while the friends box is up, so the box and its button stay on the page.
  const [stepsOpen, setStepsOpen] = useState(() => wideEnough() && !initialFriendsOpen);
  const warnDiscard = matchInProgress;
  // Begin / Restart / Switch — three flavors of the primary CTA.
  let primaryLabel: string;
  // With a lobby the intro offers two equal ways in: the bots, or friends.
  if (!matchInProgress) primaryLabel = onPlayOnline ? 'Play the bots' : 'Begin';
  else if (isSameAsCurrent) primaryLabel = `Restart ${c.def.name}`;
  else primaryLabel = `Switch to ${c.def.name}`;

  return (
    <Modal
      {...(onClose ? { onClose } : {})}
      ariaLabel={`${c.def.name} — intro`}
      maxWidth={580}
    >
      {/* One row: the way back, the game's name, its era (clear of the close button). */}
      <div className="mb-1 flex items-center justify-between gap-2 pr-8">
        <button
          type="button"
          onClick={onBack}
          className="t-hover-text min-h-11 rounded-sm px-2 py-1 text-xs uppercase tracking-widest transition-colors"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          ← back
        </button>
        <div
          className="min-w-0 text-center text-3xl leading-none"
          style={{
            color: 'var(--t-text)',
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
          }}
        >
          {c.def.name}
        </div>
        <span
          className="text-xs uppercase tracking-widest"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'JetBrains Mono, monospace',
          }}
        >
          {c.era}
        </span>
      </div>
      <div
        className="mb-3 text-center text-base italic"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Cormorant Garamond, serif',
          letterSpacing: '0.05em',
        }}
      >
        {c.tagline}
      </div>
      <p
        className="mb-3 text-base leading-normal"
        style={{ color: 'var(--t-text-2)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        {c.renderIntro(introHelpers)}
      </p>
      {/* The steps as a ruled list, two columns where the dialog is wide enough. On a phone they
          fold under one line, so the pitch and the way in share the first screen. */}
      <details open={stepsOpen} onToggle={(e) => setStepsOpen(e.currentTarget.open)} className="mb-3">
        <summary
          className={`min-h-11 cursor-pointer items-center text-xs font-semibold uppercase${friendsOpen ? '' : ' sm:hidden'}`}
          style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
        >
          How it plays, in {c.concepts.length} steps
        </summary>
        <div className="t-steps">
          {c.concepts.map((concept) => (
            <div
              key={concept.num}
              className="flex items-baseline gap-3 border-t py-1.5"
              style={{ borderColor: 'var(--t-border-soft)', breakInside: 'avoid' }}
            >
              <span
                className="font-mono text-xs uppercase tracking-widest"
                style={{ color: 'var(--t-gold-bright)' }}
              >
                {concept.num}
              </span>
              <span
                className="text-sm leading-snug"
                style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
              >
                {concept.text}
              </span>
            </div>
          ))}
        </div>
      </details>

      {sizes.length > 1 && onChangePlayers && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Players">
          <span className="text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
            How many?
          </span>
          {sizes.map((n) => {
            const on = (def.seatCount ?? 4) === n;
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                aria-label={`${n} players`}
                onClick={() => onChangePlayers(n)}
                className="min-h-11 min-w-11 rounded-sm border px-3 text-base font-semibold"
                style={{
                  background: on ? 'var(--t-border-soft)' : 'transparent',
                  color: on ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                  borderColor: on ? 'var(--t-gold)' : 'var(--t-border-mid)',
                }}
              >
                {n}
              </button>
            );
          })}
          <span className="text-sm italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
            you and {(def.seatCount ?? 4) - 1} others
          </span>
        </div>
      )}

      {def.describeMatchLength && onChangeLength && (
        <div className="mb-3" role="group" aria-label="Match length">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
              How long?
            </span>
            {def.targetScorePresets.map((n) => {
              const on = (length ?? def.defaultTargetScore) === n;
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChangeLength(n)}
                  className="min-h-11 rounded-sm border px-3 text-sm font-semibold"
                  style={{
                    background: on ? 'var(--t-border-soft)' : 'transparent',
                    color: on ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                    borderColor: on ? 'var(--t-gold)' : 'var(--t-border-mid)',
                  }}
                >
                  {n === def.defaultTargetScore ? 'Full game' : n === Math.min(...def.targetScorePresets) ? 'Short' : 'Medium'}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-sm italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
            {def.describeMatchLength({ targetScore: length ?? def.defaultTargetScore, houseRules: {} })}
          </div>
        </div>
      )}

      {warnDiscard && (
        <div
          className="mb-3 rounded-md border px-3 py-1.5 text-xs"
          role="alert"
          style={{
            background: 'rgba(232, 112, 112, 0.08)',
            borderColor: 'rgba(232, 112, 112, 0.45)',
            color: 'var(--t-text-2)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.02em',
          }}
        >
          <span style={{ color: 'var(--t-red)', fontWeight: 600, marginRight: 6 }}>
            Heads up:
          </span>
          your current match will be discarded.
        </div>
      )}

      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-between">
        {/* The quiet pair: read the rules, or be walked through a first hand by the coach (4.0). */}
        <div className="flex flex-wrap gap-2">
          {[
            ['Full Rules', onOpenRules],
            ['Guided hand', onLearn],
          ].map(
            ([label, act]) =>
              typeof act === 'function' && (
                <button
                  key={label as string}
                  type="button"
                  onClick={act}
                  className="t-hover-outline min-h-11 rounded-md border px-4 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
                  style={{
                    background: 'transparent',
                    color: 'var(--t-text-muted)',
                    borderColor: 'var(--t-border-mid)',
                    fontFamily: 'Outfit, sans-serif',
                    letterSpacing: '0.08em',
                  }}
                >
                  {label as string}
                </button>
              ),
          )}
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row">
          {onPlayOnline && (
            <button
              type="button"
              aria-expanded={friendsOpen}
              onClick={() => {
                setStepsOpen(friendsOpen && wideEnough());
                setFriendsOpen(!friendsOpen);
              }}
              className="t-hover-fill min-h-11 rounded-md border px-6 py-2 text-sm font-semibold uppercase tracking-widest transition-colors"
              style={{
                background: friendsOpen ? 'var(--t-border-soft)' : 'transparent',
                color: 'var(--t-gold-bright)',
                borderColor: 'var(--t-gold)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.08em',
              }}
            >
              Play with friends
            </button>
          )}
          <button
            type="button"
            onClick={onBegin}
            // The one filled button on the page: the way into the game.
            className="t-hover-fill min-h-11 rounded-md border px-7 py-2 text-base font-semibold uppercase tracking-widest transition-colors"
            style={{
              background: 'var(--t-gold-bright)',
              color: 'var(--t-bg)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.08em',
            }}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
      {onPlayOnline && friendsOpen && (
        <PlayOnline
          gameName={c.def.name}
          otherSeats={playingSeats(def).length - 1}
          onCreate={onPlayOnline}
          {...(remoteName !== undefined ? { name: remoteName } : {})}
          {...(onChangeRemoteName ? { onChangeName: onChangeRemoteName } : {})}
        />
      )}
    </Modal>
  );
}
