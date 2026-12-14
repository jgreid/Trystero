// Game-specific scoreboard variants:
//   <SuitsBoard>   — Sloppy Seconds: per-suit captured points, second-place gold
//   <SuitPulse>    — Sloppy Seconds: bar chart of points still in play
//   <HeartsBoard>  — Hearts: hearts + Q♠ + points so far, with moon watch
//
// All three read engine state directly (HandState + MatchState). They're sized
// to drop into the App sidebar.

import type {
  Card,
  HandState,
  Suit,
  SeatIndex,
} from '../../core/types.js';
import type { GameDef } from '../../core/types.js';
import { STANDARD_SUITS, playingSeats } from '../../core/types.js';
import { penaltyStats } from '../data/penalties.js';
import { IS_RED, SUIT_SYM } from '../data/cardLabels.js';

const POINTS_PER_RANK = (rank: number): number => (rank === 14 ? 1 : rank);
// Max points capturable in one suit. The ace ranks highest for tricks but is
// worth only 1 point in Sloppy Seconds (POINTS_PER_RANK), so the suit total is
// 2 + 3 + … + 13 + 1 = 91, not 104. Derived from POINTS_PER_RANK so the bar's
// denominator can't drift from the actual point rule.
const TOTAL_PER_SUIT = Array.from({ length: 13 }, (_, i) => POINTS_PER_RANK(i + 2)).reduce(
  (sum, p) => sum + p,
  0,
);

interface BoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly cumulativeScores: readonly [number, number, number, number];
}

// ─── Sloppy Seconds: per-suit captured points ───────────────────────────────

export function SuitsBoard({ state, playerNames, cumulativeScores }: BoardProps) {
  const seats = [0, 1, 2, 3] as const;
  return (
    <div
      className="rounded-xl p-2"
      style={{
        background: 'var(--t-panel)',
        border: '1px solid rgba(201,169,97,0.28)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div className="t-tight-hide">
        <BoardHeader title="suit standings" />
      </div>
      <div className="mb-1 grid grid-cols-[32px_1fr_1fr_1fr_1fr] gap-1 px-0.5">
        <div />
        {seats.map((s) => (
          <div
            key={s}
            className="text-center text-xs font-bold uppercase tracking-wider"
            style={{
              color: playerNames[s] === 'You' ? 'var(--t-text)' : 'var(--t-text-3)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.06em',
            }}
          >
            {playerNames[s].slice(0, 4)}
          </div>
        ))}
      </div>
      <div className="space-y-0">
        {STANDARD_SUITS.map((suit) => {
          const points = seats.map((s) => pointsInSuit(state.wonCards[s], suit));
          const max = Math.max(...points);
          const uniq = [...new Set(points)].sort((a, b) => b - a);
          const second = uniq[1];
          const isTrump = state.trump.suit === suit;
          const isOut = state.trump.ineligible === suit;
          return (
            <div
              key={suit}
              className="grid grid-cols-[32px_1fr_1fr_1fr_1fr] items-center gap-1 rounded-sm px-0.5 py-0.5"
              style={{ background: isTrump ? 'var(--t-border-soft)' : 'transparent' }}
            >
              <div className="flex items-center gap-0.5">
                <span
                  className="leading-none"
                  style={{
                    fontSize: '1.3rem',
                    color: IS_RED[suit] ? 'var(--t-red)' : isTrump ? 'var(--t-gold-bright)' : 'var(--t-text)',
                    opacity: isOut ? 0.4 : 1,
                    textShadow: '0 1px 2px rgba(0,0,0,0.4)',
                  }}
                >
                  {SUIT_SYM[suit]}
                </span>
                {isTrump && (
                  <span
                    className="text-xs font-bold leading-none"
                    style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
                  >
                    T
                  </span>
                )}
                {isOut && (
                  <span
                    className="text-xs leading-none"
                    style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
                  >
                    ×
                  </span>
                )}
              </div>
              {seats.map((s) => {
                const pts = points[s]!;
                const isFirst = pts === max && max > 0;
                const isSecond = second !== undefined && pts === second;
                return (
                  <div
                    key={s}
                    className="text-center"
                    style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', fontSize: '1.2rem', lineHeight: 1.05 }}
                  >
                    <span
                      style={{
                        color: isSecond ? 'var(--t-gold-bright)' : isFirst ? 'var(--t-red)' : 'var(--t-text)',
                        fontWeight: isSecond ? 800 : isFirst ? 700 : 600,
                        opacity: pts === 0 ? 0.42 : 1,
                      }}
                    >
                      {pts}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <CumulativeFooter playerNames={playerNames} scores={cumulativeScores} under />
    </div>
  );
}

// ─── Sloppy Seconds: suit-points still in play ──────────────────────────────

export function SuitPulse({ state }: { readonly state: HandState }) {
  const trickPlays = state.phase.kind === 'playing' ? state.phase.trick.plays : [];
  return (
    <div
      className="t-tight-hide mt-2 rounded-xl p-2"
      style={{
        background: 'var(--t-panel)',
        border: '1px solid var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <BoardHeader title="suit pulse" />
      <div className="space-y-1.5">
        {STANDARD_SUITS.map((suit) => {
          let inHands = 0;
          for (const seat of [0, 1, 2, 3] as const) {
            for (const c of state.hands[seat]) {
              if (c.suit === suit) inHands += POINTS_PER_RANK(c.rank);
            }
          }
          let inTrick = 0;
          for (const p of trickPlays) {
            if (p.card.suit === suit) inTrick += POINTS_PER_RANK(p.card.rank);
          }
          const alive = inHands + inTrick;
          const fillPct = (alive / TOTAL_PER_SUIT) * 100;
          return (
            <div key={suit} className="flex items-center gap-2 pr-2">
              <span
                className="text-center leading-none"
                style={{
                  fontSize: '1.2rem',
                  color: IS_RED[suit] ? 'var(--t-red)' : 'var(--t-text)',
                  width: 18,
                  opacity: alive === 0 ? 0.35 : 1,
                }}
              >
                {SUIT_SYM[suit]}
              </span>
              <div
                className="h-2.5 flex-1 overflow-hidden rounded-full"
                style={{ background: 'var(--t-border-soft)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${fillPct}%`,
                    background:
                      alive === 0
                        ? 'transparent'
                        : 'linear-gradient(90deg, var(--t-gold-mid), var(--t-gold-bright))',
                    boxShadow: alive > 0 ? '0 0 6px var(--t-border-strong)' : 'none',
                  }}
                />
              </div>
              <div
                className="text-right"
                style={{
                  fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                  fontSize: '0.875rem',
                  color: alive === 0 ? 'var(--t-text-muted)' : 'var(--t-text-2)',
                  width: 42,
                  lineHeight: 1.05,
                }}
              >
                <span style={{ fontWeight: 600 }}>{alive}</span>
                <span style={{ color: 'var(--t-text-muted)', fontSize: '0.875rem' }}>
                  /{TOTAL_PER_SUIT}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div
        className="mt-2 border-t pt-1.5 text-xs italic uppercase"
        style={{
          color: 'var(--t-text-muted)',
          fontFamily: 'Outfit, sans-serif',
          borderColor: 'var(--t-border-soft)',
          letterSpacing: '0.08em',
        }}
      >
        points still up for grabs
      </div>
    </div>
  );
}

// ─── Hearts: hearts + Q♠ + total points + moon watch ────────────────────────

export function HeartsBoard({
  state,
  playerNames,
  cumulativeScores,
  def,
}: BoardProps & {
  /** The game: its seats, and its own penalty cards where it has them (Black Maria). */
  readonly def?: GameDef;
}) {
  const seats = def ? playingSeats(def) : ([0, 1, 2, 3] as const);
  const statOf = (s: SeatIndex) => {
    if (!def?.botHints.cardPenalty) return heartsStats(state.wonCards[s]);
    const x = penaltyStats(def, state, s);
    return { hearts: x.hearts, hasQueen: false, points: x.points, spades: x.spades };
  };
  const stats = state.hands.map((_, s) => statOf(s as SeatIndex));
  const totalPoints = stats.reduce((sum, x) => sum + x.points, 0);
  const concentratorIdx = totalPoints > 0 ? stats.findIndex((x) => x.points === totalPoints) : -1;
  // The moon is Hearts' rule; another game has it only where its table turned it on.
  const moonInPlay = def?.botHints.cardPenalty ? state.houseRules?.['shootTheMoon'] === true : true;
  const possibleMoon = moonInPlay && totalPoints >= 13 && concentratorIdx >= 0;

  const moonNote = possibleMoon && stats[concentratorIdx]!.points >= 20;
  const totals = cumulativeScores.some((x) => x !== 0);
  return (
    <div
      // With no totals and no notice only the seats' own rows are left: the whole panel stands down with them.
      className={`rounded-xl p-2${totals || moonNote ? '' : ' t-all-at-seat'}`}
      style={{
        background: 'var(--t-panel)',
        border: '1px solid rgba(201,169,97,0.28)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {/* Each seat already says its points for the hand, so the wide column leaves these rows
          out (t-all-at-seat); the phone's score sheet and Ledger, whose seats carry no figures, keep them. */}
      <div className="t-all-at-seat">
      <div
        className="mb-1 flex items-baseline justify-between border-b pb-1"
        style={{ borderColor: 'var(--t-border-mid)' }}
      >
        <div
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
          }}
        >
          points this hand
        </div>
        <div
          className="text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        >
          lower wins{totals && <span className="t-row-match hidden w-12 text-right">Match</span>}
        </div>
      </div>
      <div className="t-rows space-y-1">
        {seats.map((s) => {
          const x = stats[s];
          // One render after the table changes size the hand is still the old table's.
          if (!x) return null;
          return (
            <div key={s} className="flex items-center justify-between rounded-sm px-1 py-0.5">
              <div className="flex min-w-0 items-baseline gap-2">
                <span
                  className="truncate text-sm"
                  style={{
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                    color: playerNames[s] === 'You' ? 'var(--t-text)' : 'var(--t-text-3)',
                  }}
                >
                  {playerNames[s]}
                </span>
                {x.hearts > 0 && (
                  <span
                    className="flex items-baseline gap-0.5 text-xs"
                    style={{ color: 'var(--t-red)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
                  >
                    <span style={{ fontSize: '0.875rem' }}>♥</span>
                    {x.hearts}
                  </span>
                )}
                {x.hasQueen && (
                  <span
                    className="text-xs font-bold"
                    style={{ color: 'var(--t-red)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
                  >
                    ♠Q
                  </span>
                )}
                {'spades' in x && x.spades.length > 0 && (
                  <span
                    className="text-xs font-bold"
                    style={{ color: 'var(--t-red)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {x.spades.join(' ')}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
                <span
                  style={{
                    fontSize: '1.1rem',
                    color:
                      x.points === 0
                        ? 'var(--t-gold-bright)'
                        : x.points >= 13
                          ? 'var(--t-red)'
                          : 'var(--t-text)',
                    fontWeight: 700,
                  }}
                >
                  {x.points}
                </span>
                <span className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                  pt{x.points === 1 ? '' : 's'}
                </span>
                {/* Ledger's ruled table: the match total closes the seat's own row, and the totals row below stands down. */}
                {totals && <span className="t-row-match hidden w-12 text-right font-bold" style={{ fontSize: '1.1rem' }}>{cumulativeScores[s]}</span>}
              </div>
            </div>
          );
        })}
      </div>
      </div>
      {moonNote && (
        <div
          className="mt-1.5 border-t pt-1.5 text-center text-xs uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-mid)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
            borderColor: 'var(--t-border-soft)',
          }}
        >
          ✦ {playerNames[concentratorIdx as SeatIndex]} could shoot the moon
        </div>
      )}
      {/* Before a hand has been scored the match totals are all nothing: a second row of zeros under the first says no more. */}
      {totals && <CumulativeFooter playerNames={playerNames} scores={cumulativeScores} seats={seats} />}
    </div>
  );
}

// ─── Shared bits ────────────────────────────────────────────────────────────

function BoardHeader({ title }: { title: string }) {
  return (
    <div
      className="mb-1 border-b pb-1 text-xs font-semibold uppercase tracking-widest"
      style={{
        color: 'var(--t-gold-bright)',
        fontFamily: 'Outfit, sans-serif',
        borderColor: 'var(--t-border-mid)',
        letterSpacing: '0.08em',
      }}
    >
      {title}
    </div>
  );
}

function CumulativeFooter({
  playerNames,
  scores,
  seats = [0, 1, 2, 3],
  under = false,
}: {
  /** The totals sit under a table whose columns are the seats: one row on its grid, the names not said twice. */
  readonly under?: boolean;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  /** The seats at the table (three for Black Maria); absent: all four. */
  readonly seats?: readonly SeatIndex[];
}) {
  return (
    <div
      className={`t-col-score grid border-t text-xs uppercase tracking-widest ${under ? 'mt-1 grid-cols-[32px_1fr_1fr_1fr_1fr] items-baseline gap-1 px-0.5 pt-1' : 'mt-2 grid-cols-4 gap-2 pt-2'}`}
      style={{
        borderColor: 'var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        ...(under ? {} : { gridTemplateColumns: `auto repeat(${seats.length}, minmax(0, 1fr))` }),
      }}
    >
      {/* Said, so the totals do not read as the hand's points a second time. */}
      <div className={under ? 'whitespace-nowrap' : 'self-end'}>Match</div>
      {seats.map((s) => (
        <div key={s} className="text-center">
          <div className={under ? 'sr-only' : undefined} style={{ color: 'var(--t-text-muted)' }}>{playerNames[s].slice(0, 4)}</div>
          <div
            className="mt-0.5"
            style={{
              color: 'var(--t-gold-bright)',
              fontFamily: 'Outfit, sans-serif',
              fontSize: '1.05rem',
              fontWeight: 600,
            }}
          >
            {scores[s]}
          </div>
        </div>
      ))}
    </div>
  );
}

function pointsInSuit(cards: readonly Card[], suit: Suit): number {
  let total = 0;
  for (const c of cards) if (c.suit === suit) total += POINTS_PER_RANK(c.rank);
  return total;
}

function heartsStats(cards: readonly Card[]): { hearts: number; hasQueen: boolean; points: number } {
  let hearts = 0;
  let hasQueen = false;
  for (const c of cards) {
    if (c.suit === 'hearts') hearts++;
    else if (c.suit === 'spades' && c.rank === 12) hasQueen = true;
  }
  return { hearts, hasQueen, points: hearts + (hasQueen ? 13 : 0) };
}
