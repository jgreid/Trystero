// Per-game intro stage: rules teaser + concept list + primary CTA.

import { GAME_CATALOG, VARIANT_CHOICE, variantsOf, type GameId } from '../../data/gameCatalog.js';
import { GAME_COPY, type IntroHelpers } from '../../data/gameCopy.js';
import { Modal } from './Modal.js';
import { betaOf } from '../../data/beta.js';
import { BetaTag } from '../BetaTag.js';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PlayOnline, type FriendCount } from './PlayOnline.js';
import { atSeats, playingSeats, seatChoices } from '../../../core/types.js';
import type { GameDef } from '../../../core/types.js';
import { changedHouseRules, houseRuleNames } from '../../../core/houseRulesText.js';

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

/**
 * The games with a daily hand of their own (DailyHandApp), and its address. Their door is here, on the game's
 * own page: the home screen's Today band is for the day's puzzles (data/today.ts).
 */
const DAILY_HAND: Partial<Record<GameId, string>> = { hearts: '?daily=hearts', spades: '?daily=spades' };

export function IntroStage({
  gameId,
  isSameAsCurrent,
  matchInProgress,
  onBack,
  onBegin,
  players,
  onChangePlayers,
  onChangeGame,
  onLearn,
  length,
  onChangeLength,
  place,
  stage,
  onChangeStage,
  rules,
  onChangeRules,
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
  /** A staged game the table has got somewhere in: where it is, the stage picked here, and its setter. */
  readonly place?: { readonly at: number; readonly reached: number };
  readonly stage?: number;
  readonly onChangeStage?: (stage: number) => void;
  /** The game's saved house rules and their setter, for a game with named levels. */
  readonly rules?: Readonly<Record<string, boolean>>;
  readonly onChangeRules?: (rules: Readonly<Record<string, boolean>>) => void;
  /** The table size chosen for a game played at more than one (Oh Hell: three to six), with its setter. */
  readonly players?: number;
  readonly onChangePlayers?: (players: number) => void;
  /** Move to a variant of this game kept on the same page (Bridge: scored against a field). */
  readonly onChangeGame?: (id: GameId) => void;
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
  const copy = GAME_COPY[gameId];
  // The game at the table size picked here: its lengths, and how many chairs friends can fill.
  const def = atSeats(c.def, players);
  const sizes = seatChoices(c.def);
  const variants = variantsOf(gameId);
  const [friendsOpen, setFriendsOpen] = useState(initialFriendsOpen);
  const wideEnough = (): boolean => typeof window === 'undefined' || window.innerWidth >= 640 && window.innerHeight >= 520;
  // The steps fold while the friends box is up, so the box and its button stay on the page.
  // A table with a place in a staged game has played it: the list of its circuits takes the room the steps
  // had (they stay under their one line), and below a laptop's window the pitch gives way too, so the way in stays on the page.
  const returning = place !== undefined && def.coop?.stages?.groups !== undefined;
  const [stepsOpen, setStepsOpen] = useState(() => wideEnough() && !initialFriendsOpen && !returning);
  /** Room for the pitch above a returning table's circuits: a laptop's window or larger. */
  const roomy = (): boolean => typeof window === 'undefined' || window.innerWidth >= 1024 && window.innerHeight >= 800;
  // Where the open steps would put the way in under the screen they start folded: once, before the first paint;
  // the player may open them. (This runs before Modal's `fit`, which then sets smaller what is still a little over.)
  const fit = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const dialog = fit.current?.closest('[role=dialog]');
    if (dialog && dialog.getBoundingClientRect().bottom > window.innerHeight) setStepsOpen(false);
  }, []);
  const warnDiscard = matchInProgress;
  // Begin / Restart / Switch — three flavors of the primary CTA.
  const beta = betaOf(c.id);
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
      fit
    >
      {/* One row: the way back and the game's name, centred between it and the close button's corner. */}
      <div className="mb-1 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="t-hover-text min-h-11 w-16 shrink-0 rounded-sm py-1 text-left text-xs uppercase tracking-widest transition-colors"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
        >
          ← back
        </button>
        <div className="min-w-0 flex-1 text-center text-3xl leading-none" style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>
          {c.def.name}
        </div>
        <span ref={fit} className="w-16 shrink-0" />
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
      {beta !== null && (
        <p className="mb-3 text-center text-sm leading-snug" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
          <BetaTag />
          {beta.pitch}
        </p>
      )}
      <p
        className={`mb-3 text-base leading-normal sm:text-lg${returning ? (roomy() ? ' t-hide-phone' : ' hidden') : ''}`}
        style={{ color: 'var(--t-text-2)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        {copy.renderIntro(introHelpers)}
      </p>
      {/* The words above are the game as shipped: a house rule that is on says what it changes (a game with levels names its level below). */}
      {!def.levels && changedHouseRules(def, rules).length > 0 && (
        <p className="mb-3 text-sm leading-snug" aria-label="House rules that are on" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
          {changedHouseRules(def, rules).map((rule) => (
            <span key={rule.id} className="block">
              <strong style={{ color: 'var(--t-gold-bright)' }}>House rule{rule.default ? ' off' : ''}: {rule.label}.</strong> {rule.description}
            </span>
          ))}
        </p>
      )}
      {/* The steps as a ruled list, two columns where the dialog is wide enough. On a phone they
          fold under one line, so the pitch and the way in share the first screen. */}
      <details open={stepsOpen} onToggle={(e) => setStepsOpen(e.currentTarget.open)} className="mb-3">
        <summary
          className={`cursor-pointer text-xs leading-[2.75rem] font-semibold uppercase${friendsOpen || !stepsOpen ? '' : ' sm:hidden'}`}
          style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
        >
          How it plays, in {copy.concepts.length} steps
        </summary>
        <div className="t-steps">
          {copy.concepts.map((concept) => (
            <div
              key={concept.num}
              className="flex items-baseline gap-3 border-t py-1.5"
              style={{ borderColor: 'var(--t-border-soft)', breakInside: 'avoid' }}
            >
              <span
                className="font-sans tabular-nums text-xs uppercase tracking-widest"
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

      {/* How many and how long: side by side where the dialog is wide, one under the other on a phone. */}
      <div className="flex flex-wrap items-start gap-x-8">
      {variants.length > 1 && onChangeGame && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Scoring">
          <Ask>Scored?</Ask>
          {variants.map((id) => (
            <Pick key={id} on={id === gameId} onClick={() => onChangeGame(id)}>
              {VARIANT_CHOICE[id] ?? GAME_CATALOG[id].def.name}
            </Pick>
          ))}
        </div>
      )}
      {sizes.length > 1 && onChangePlayers && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Players">
          <Ask>How many?</Ask>
          {sizes.map((n) => (
            <Pick key={n} on={(def.seatCount ?? 4) === n} label={`${n} players`} wide onClick={() => onChangePlayers(n)}>
              {n}
            </Pick>
          ))}
        </div>
      )}

      {def.describeMatchLength && onChangeLength && (
        <div className="mb-3" role="group" aria-label="Match length">
          <div className="flex flex-wrap items-center gap-2">
            <Ask>How long?</Ask>
            {def.targetScorePresets.map((n) => (
              <Pick key={n} on={(length ?? def.defaultTargetScore) === n} onClick={() => onChangeLength(n)}>
                {n === def.defaultTargetScore ? 'Full game' : n === Math.min(...def.targetScorePresets) ? 'Short' : n > def.defaultTargetScore ? 'Long' : 'Medium'}
              </Pick>
            ))}
          </div>
          <div className="mt-1 text-sm italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
            {def.describeMatchLength({ targetScore: length ?? def.defaultTargetScore, houseRules: {} })}
          </div>
        </div>
      )}

      {/* A game with named levels: the level in force is the first whose rules all stand as it sets them. */}
      {def.levels && def.houseRules && rules && onChangeRules && (() => {
        const stands = (id: string): boolean => rules[id] ?? def.houseRules!.find((r) => r.id === id)?.default ?? false;
        const level = def.levels.find((l) => Object.entries(l.rules).every(([id, on]) => stands(id) === on));
        return (
          <div className="mb-3 w-full" role="group" aria-label="Level">
            <div className="flex flex-wrap items-center gap-2">
              <Ask>Level?</Ask>
              {def.levels.map((l) => (
                <Pick key={l.name} on={l === level} onClick={() => onChangeRules({ ...rules, ...l.rules })}>
                  {l.name}
                </Pick>
              ))}
              {/* What it changes, on the choices' own line where there is room. */}
              {level && (
                <span className="text-sm italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
                  {level.says}
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* A staged game the table has got somewhere in: its named runs with what is cleared in each, or (a game
          with none) the start, where it stands, the furthest it has been. */}
      {place && onChangeStage && def.coop?.stages?.groups && (
        <StageGroups stages={def.coop.stages} groups={def.coop.stages.groups} place={place} at={stage ?? place.at} onChange={onChangeStage} />
      )}
      {place && onChangeStage && def.coop?.stages && !def.coop.stages.groups && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Start from">
          <Ask>From?</Ask>
          {[...new Set([1, place.at, Math.min(place.reached, def.coop.stages.count)])].map((n) => (
            <Pick key={n} on={(stage ?? place.at) === n} onClick={() => onChangeStage(n)}>
              {n === 1 ? 'The start' : `Lot ${n}`}
            </Pick>
          ))}
        </div>
      )}
      </div>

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

      {/* The way in stays in reach where a long page scrolls (a phone, a game with three questions to ask). */}
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-between" style={{ position: 'sticky', bottom: 0, zIndex: 1, background: 'var(--t-modal-bg)', paddingBlock: 6 }}>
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
          {DAILY_HAND[gameId] !== undefined && (
            <a
              href={DAILY_HAND[gameId]}
              aria-label={`Today's ${c.def.name} hand`}
              className="t-hover-outline flex min-h-11 items-center rounded-md border px-4 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
              style={{ color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em', textDecoration: 'none' }}
            >
              Today&apos;s hand
            </a>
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
          rules={houseRuleNames(def, rules)}
          onCreate={onPlayOnline}
          {...(remoteName !== undefined ? { name: remoteName } : {})}
          {...(onChangeRemoteName ? { onChangeName: onChangeRemoteName } : {})}
        />
      )}
    </Modal>
  );
}

/** The question a row of choices answers. */
function Ask({ children }: { readonly children: ReactNode }) {
  return (
    <span className="basis-full text-xs uppercase tracking-widest sm:basis-auto" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
      {children}
    </span>
  );
}

type Stages = NonNullable<NonNullable<GameDef['coop']>['stages']>;

/**
 * Where to start a staged game whose stages come in named runs (The Muted
 * Horn's seven circuits): every run by name with how much of it is cleared,
 * the ones not reached yet named but shut. A run starts where the table
 * stands in it, else at its first stage; one line under the list says which
 * lot that is and offers the other.
 */
function StageGroups({ stages, groups, place, at, onChange }: { readonly stages: Stages; readonly groups: NonNullable<Stages['groups']>; readonly place: { readonly at: number; readonly reached: number }; readonly at: number; readonly onChange: (stage: number) => void }) {
  const { size, names } = groups;
  const firstOf = (g: number): number => g * size + 1;
  const lastOf = (g: number): number => Math.min(stages.count, firstOf(g) + size - 1);
  const within = (n: number, g: number): boolean => n >= firstOf(g) && n <= lastOf(g);
  // Where the table stands in a run: the lot it was to play next, else the first one not cleared, else none.
  const standing = (g: number): number | null => (within(place.at, g) ? place.at : within(place.reached, g) ? place.reached : null);
  // Read once: the list is laid out for the window the intro opened in.
  const width = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const cols = width < 640 ? 2 : width < 900 ? 4 : names.length;
  const chosen = Math.floor((at - 1) / size);
  const other = at === firstOf(chosen) ? standing(chosen) : firstOf(chosen);
  return (
    <div className="mb-3 w-full" role="group" aria-label="Start from">
      <Ask>From?</Ask>
      {/* Two to a line on a phone, all seven on one line where the dialog is wide. */}
      <div className="mt-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {names.map((name, g) => {
          const open = place.reached >= firstOf(g);
          const cleared = Math.max(0, Math.min(lastOf(g) - firstOf(g) + 1, place.reached - firstOf(g)));
          const of = lastOf(g) - firstOf(g) + 1;
          const on = g === chosen;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              disabled={!open}
              aria-label={`Circuit ${g + 1}, ${name}: ${open ? `${cleared} of ${of} cleared` : 'not reached yet'}`}
              onClick={() => onChange(standing(g) ?? firstOf(g))}
              // A phone names the runs reached and the one after: the rest wait, so the way in stays near the page.
              className={`${open || place.reached >= firstOf(g - 1) ? '' : 't-hide-phone '}flex min-h-11 flex-col items-start justify-center rounded-sm border px-2 py-1 text-left text-sm font-semibold leading-tight`}
              style={{ background: on ? 'var(--t-border-soft)' : 'transparent', color: on ? 'var(--t-gold-bright)' : open ? 'var(--t-text-2)' : 'var(--t-text-muted)', borderColor: on ? 'var(--t-gold)' : 'var(--t-border-mid)', opacity: open ? 1 : 0.6 }}
            >
              <span>{g + 1} · {name}</span>
              <span className="text-xs tabular-nums" style={{ color: cleared === of ? 'var(--t-gold)' : 'var(--t-text-muted)' }}>{open ? `${cleared} of ${of}` : 'not yet'}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm" style={{ color: 'var(--t-text-2)' }}>
        <span>Starts at Lot {at}{stages.nameOf && stages.nameOf(at) !== `Lot ${at}` ? `: ${stages.nameOf(at)}` : ''}</span>
        {other !== null && other !== at && (
          <button type="button" onClick={() => onChange(other)} className="t-hover-text min-h-9 cursor-pointer" style={{ color: 'var(--t-text-muted)', textDecoration: 'underline' }}>
            {other === firstOf(chosen) ? `or from Lot ${other}, the circuit’s first` : `or carry on at Lot ${other}`}
          </button>
        )}
      </div>
    </div>
  );
}

/** One choice in a row: pressed when it is the one in force. `wide`: a bare number, set larger. */
function Pick({ on, label, wide = false, onClick, children }: { readonly on: boolean; readonly label?: string; readonly wide?: boolean; readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...(label ? { 'aria-label': label } : {})}
      onClick={onClick}
      className={`min-h-11 rounded-sm border px-3 font-semibold ${wide ? 'min-w-11 text-base' : 'text-sm'}`}
      style={{
        background: on ? 'var(--t-border-soft)' : 'transparent',
        color: on ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
        borderColor: on ? 'var(--t-gold)' : 'var(--t-border-mid)',
      }}
    >
      {children}
    </button>
  );
}
