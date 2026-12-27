// The goal bar (the 3.1 redesign, step 2): one line above the felt that says what
// the viewer is trying to do this hand, how they are doing (pips toward a
// trick target), and whose move it is. The words come from `goalLine`; the
// bar only lays them out. It replaces the felt's old scattered status (the
// contract line by the viewer's name, the "your turn" pulse, the trick
// counter in the corner).

import type { GoalLine } from '../data/goalLine.js';

/** "Trump ♠" among the facts: the one fact every play depends on, so it gets its own badge. */
const TRUMP_FACT = /^Trump ([♠♥♦♣])$/;
const SUIT_VAR: Readonly<Record<string, string>> = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };

interface GoalBarProps {
  readonly line: GoalLine;
  readonly trick: string | null;
  readonly compact?: boolean;
  /** The hand so far, a trick at a time: true where the viewer's side took it. Drawn as a sparkline by the looks that ask for one. */
  readonly won?: readonly boolean[];
  /** Tricks in the hand, for the sparkline's length. */
  readonly tricks?: number;
  /** Two sides share the tricks (partners, or declarer and defence): the pips become the tug bar. */
  readonly sides?: boolean;
}

export function GoalBar({ line, trick, compact = false, won, tricks = 0, sides = false }: GoalBarProps) {
  const { title, progress, turn, yourTurn, moment } = line;
  // Trump leaves the facts line for a badge of its own, shown at every width
  // (a phone hides the facts line, and used to hide trump with it).
  const trump = line.details.map((d) => TRUMP_FACT.exec(d)?.[1]).find((g) => g !== undefined);
  // Where the sentence already gives the count ("bid 4 · have 2") the graphic does not repeat it.
  // ("1 of 6 orders met" says it too.)
  const said = progress !== null && (new RegExp(`\\bha(ve|s) ${progress.have}\\b`).test(title) || title.includes(`${progress.have} of ${progress.need} `));
  const details = line.details.filter((d) => !TRUMP_FACT.test(d));
  // A count of orders met is the pips' own figure: a phone, short of width, lets the pips say it alone.
  const cut = title.endsWith(' met') ? title.lastIndexOf(' · ') : -1;
  return (
    <div
      className="t-goal-bar mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-4 py-2.5"
      style={{
        background: 'var(--t-panel)',
        border: `1px solid ${moment?.good ? 'var(--t-gold)' : 'var(--t-border-mid)'}`,
        fontFamily: 'Outfit, sans-serif',
      }}
      data-testid="goal-bar"
    >
      <div className="t-goal-main min-w-[8rem] flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="m-0 text-base font-semibold leading-tight sm:text-xl" style={{ color: 'var(--t-text)' }}>
            {cut < 0 ? title : <>{title.slice(0, cut)}<span className="t-hide-phone">{title.slice(cut)}</span></>}
          </h2>
          {progress !== null && progress.need > 0 && (
            sides && won && tricks >= progress.need ? (
              <Tug have={progress.have} need={progress.need} theirs={won.filter((w) => !w).length} tricks={tricks} figure={!said} />
            ) : (
              <Pips have={progress.have} need={progress.need} figure={!said} />
            )
          )}
          {won && tricks > 0 && <Spark won={won} tricks={tricks} />}
          {moment && (
            // key: the chip re-mounts (and replays its entrance) when the moment changes.
            <span
              key={moment.text}
              role="status"
              className="t-moment rounded-full px-2.5 py-0.5 text-sm font-semibold"
              style={
                moment.good
                  ? { background: 'var(--t-gold-bright)', color: 'var(--t-bg)' }
                  : { border: '1px solid var(--t-red)', color: 'var(--t-red)' }
              }
            >
              {moment.text}
            </span>
          )}
        </div>
        {/* Expert density drops the facts line; the trick number stays readable for tests via the counter span. */}
        {(trick !== null || details.length > 0) && (
          <p className="t-goal-facts m-0 mt-1 text-sm leading-snug" style={{ color: 'var(--t-text-2)' }}>
            {/* Its own element (and class): e2e and the bot-worker check read the trick number from it. */}
            {trick !== null && <span className="t-trick-counter">{trick}</span>}
            {!compact && trick !== null && details.length > 0 && ' · '}
            {!compact && details.join(' · ')}
          </p>
        )}
      </div>
      {trump !== undefined && (
        <div
          className="t-trump flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold sm:px-2.5 sm:py-1 sm:text-sm"
          style={{ border: '1px solid var(--t-border-mid)', color: 'var(--t-text-2)' }}
        >
          {/* A phone's goal bar keeps to two rows: the bordered suit alone says trump there. */}
          <span className="t-hide-phone">Trump</span>
          <span aria-hidden="true" className="text-2xl leading-none" style={{ color: `var(--t-suit-${SUIT_VAR[trump]})` }}>
            {trump}
          </span>
          <span className="sr-only">{SUIT_VAR[trump]}</span>
        </div>
      )}
      {turn !== null && (
        <div
          role="status"
          className="whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold sm:px-4 sm:py-1.5 sm:text-base"
          style={
            yourTurn
              ? { background: 'var(--t-gold-bright)', color: 'var(--t-bg)' }
              : { border: '1px solid var(--t-border-mid)', color: 'var(--t-text-2)' }
          }
        >
          {/* A phone, and any screen short of room, names who is to move; the lit seat and the phase say what the move is. */}
          {yourTurn || !/ to \w+$/.test(turn) ? turn : <>{turn.slice(0, turn.lastIndexOf(' to '))}<span className="t-hide-phone t-turn-verb">{turn.slice(turn.lastIndexOf(' to '))}</span></>}
        </div>
      )}
    </div>
  );
}

/**
 * The hand as a word-sized graphic (Tufte's sparkline): one tick a trick, up
 * where the viewer's side took it, down where it did not, a dot for each
 * trick to come. Decoration for the eye: the count is said in words beside it.
 */
function Spark({ won, tricks }: { readonly won: readonly boolean[]; readonly tricks: number }) {
  return (
    <span className="t-spark" aria-hidden="true">
      {Array.from({ length: Math.max(tricks, won.length) }, (_, i) => (
        <i key={i} data-w={won[i] === undefined ? undefined : won[i] ? 'u' : 'd'} />
      ))}
    </span>
  );
}

/**
 * The hand as a tug of war (the data deep dive, 2026-12-10): one cell a trick.
 * The viewer's side fills from the left in gold, the other side from the
 * right, and the cell the viewer's side needs last is marked. Whoever takes
 * the marked cell has won the hand's question (the contract, the bid, the odd
 * trick), so one glance says how far each side is from it.
 */
function Tug({ have, need, theirs, tricks, figure }: { readonly have: number; readonly need: number; readonly theirs: number; readonly tricks: number; readonly figure: boolean }) {
  return (
    <span className="t-tug flex min-w-0 max-w-full items-center gap-2" role="img" aria-label={`Your side ${have} of the ${need} it needs; the other side ${theirs} of the ${tricks - need + 1} it needs`}>
      {figure && (
        <span className="text-base font-semibold" style={{ color: 'var(--t-gold-bright)' }} aria-hidden="true">
          {have}
        </span>
      )}
      <span className="flex min-w-0 gap-[3px]" aria-hidden="true">
        {Array.from({ length: tricks }, (_, i) => (
          <span
            key={i}
            style={{
              // Shrinks on a narrow phone rather than run under the trump badge.
              width: 14,
              minWidth: 4,
              height: i === need - 1 ? 14 : 8,
              background: i < have ? 'var(--t-gold-bright)' : i >= tricks - theirs ? 'var(--t-text-2)' : 'transparent',
              boxShadow: `inset 0 0 0 1.5px ${i === need - 1 ? 'var(--t-gold-bright)' : i < have || i >= tricks - theirs ? 'transparent' : 'var(--t-border-mid)'}`,
            }}
          />
        ))}
      </span>
      <span className="text-base font-semibold" style={{ color: 'var(--t-text-2)' }} aria-hidden="true">
        {theirs}
      </span>
    </span>
  );
}

/** Tricks toward a target: filled pips for tricks taken, then the count in words for screen readers. */
function Pips({ have, need, figure }: { readonly have: number; readonly need: number; readonly figure: boolean }) {
  const shown = Math.min(need, 13);
  return (
    <span className="t-goal-pips flex items-center gap-1.5" role="img" aria-label={`${have} of ${need} tricks`}>
      <span className="t-pip-row flex gap-[3px]" aria-hidden="true">
        {Array.from({ length: shown }, (_, i) => (
          <span
            key={i}
            style={{
              width: 16,
              height: 8,
              borderRadius: 3,
              background: i < have ? 'var(--t-gold-bright)' : 'var(--t-border-mid)',
            }}
          />
        ))}
      </span>
      {figure && (
        <span className="text-base font-semibold" style={{ color: have >= need ? 'var(--t-gold-bright)' : 'var(--t-text-2)' }} aria-hidden="true">
          {have}/{need}
        </span>
      )}
    </span>
  );
}
