// Bots tab: per-seat strategy dropdowns + bot speed + debug toggles.

import type { SeatStrategyId } from '../../data/persistence.js';
import { STRATEGY_META } from '../../data/strategyMeta.js';
import type { BotSpeed } from '../../data/names.js';
import { Row, Toggle, selectStyle } from './primitives.js';

const STRATEGY_IDS: readonly SeatStrategyId[] = [
  'human',
  'random',
  'saboteur',
  'tactician',
  'specialist',
  'forecaster',
  'strategist',
];

/** How strong a bot is, in a word beside its name: measured in the Arena (lab/bot-experiments.md). */
const LEVEL: Partial<Record<SeatStrategyId, string>> = { random: 'novice', tactician: 'standard', forecaster: 'expert' };

export function BotsTab({
  seats,
  players = 4,
  botSpeed,
  showAllHands,
  showBotReasoning,
  showBotSpeech,
  onChangeSeat,
  onChangeBotSpeed,
  onChangeShowAllHands,
  onChangeShowBotReasoning,
  onChangeShowBotSpeech,
}: {
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  /** Players at the table: 3 for Ninety-Nine, whose fourth chair stays empty. */
  readonly players?: number;
  readonly botSpeed: BotSpeed;
  readonly showAllHands: boolean;
  readonly showBotReasoning: boolean;
  readonly showBotSpeech: boolean;
  readonly onChangeSeat: (idx: 0 | 1 | 2 | 3, strategy: SeatStrategyId) => void;
  readonly onChangeBotSpeed: (s: BotSpeed) => void;
  readonly onChangeShowAllHands: (v: boolean) => void;
  readonly onChangeShowBotReasoning: (v: boolean) => void;
  readonly onChangeShowBotSpeech: (v: boolean) => void;
}) {
  const seatNames: readonly [string, string, string, string] =
    players === 3
      ? ['South (you, seat 0)', 'Left (seat 1)', 'Right (seat 2)', 'Empty chair (seat 3)']
      : players !== undefined && players > 4
        ? ['You (seat 0)', 'First on your left (seat 1)', 'Second on your left (seat 2)', 'Third on your left (seat 3)']
        : ['South (you, seat 0)', 'West (seat 1)', 'North (seat 2)', 'East (seat 3)'];
  const shown = players === 3 ? ([0, 1, 2] as const) : ([0, 1, 2, 3] as const);
  // "Show all hands" reveals every seat face-up. With more than one human seat
  // (hot-seat play) that defeats the between-turns handoff concealment, so warn
  // when both are on together.
  const humanSeats = shown.filter((i) => seats[i] === 'human').length;
  return (
    <div className="space-y-4">
      {players === 3 && (
        <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>
          A three-player game: the fourth chair stays empty.
        </p>
      )}
      {players !== undefined && players > 4 && (
        <p className="text-sm" style={{ color: 'var(--t-text-muted)' }}>
          {players === 5 ? 'The fifth chair is an expert bot.' : 'The fifth and sixth chairs are expert bots.'}
        </p>
      )}
      {shown.map((idx, n) => {
        // A strategy is described once, at the first seat that plays it.
        const first = shown.findIndex((other) => seats[other] === seats[idx]) === n;
        const hint = first ? STRATEGY_META[seats[idx]]?.description : undefined;
        return (
          <Row key={idx} label={seatNames[idx]} {...(hint ? { hint } : {})}>
            <select
              aria-label={seatNames[idx]}
              value={seats[idx]}
              onChange={(e) => onChangeSeat(idx, e.target.value as SeatStrategyId)}
              className="rounded-sm border px-3 py-1.5 text-sm"
              style={selectStyle}
            >
              {STRATEGY_IDS.map((s) => (
                <option key={s} value={s}>
                  {STRATEGY_META[s]?.name ?? s}
                  {LEVEL[s] ? ` (${LEVEL[s]})` : ''}
                </option>
              ))}
            </select>
          </Row>
        );
      })}
      <Row label="Bot speed">
        <div className="flex items-center gap-2">
          {(['fast', 'normal', 'slow'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeBotSpeed(s)}
              className="rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: botSpeed === s ? 'var(--t-border-soft)' : 'transparent',
                color: botSpeed === s ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: botSpeed === s ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.08em',
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </Row>
      <Toggle
        label="Show speech bubbles"
        value={showBotSpeech}
        onChange={onChangeShowBotSpeech}
      />
      {/* The peek lists literal cards from the Strategist's hidden hand, so
          like "Show all hands" it is a debug/observation aid — label it as
          revealing cards so a player doesn't flip it on mid-match unawares. */}
      <Toggle
        label="Show bot reasoning (reveals Strategist cards, debug)"
        value={showBotReasoning}
        onChange={onChangeShowBotReasoning}
      />
      <Toggle
        label="Show all hands (debug)"
        value={showAllHands}
        onChange={onChangeShowAllHands}
      />
      {showAllHands && humanSeats > 1 && (
        <p
          className="text-xs"
          style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}
        >
          Heads up: with more than one human seat this reveals every hand and
          defeats the hot-seat handoff screen between turns.
        </p>
      )}
    </div>
  );
}
