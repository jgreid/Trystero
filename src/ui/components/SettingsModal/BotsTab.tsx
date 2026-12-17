// Bots tab: who sits in each chair (you, or a bot at one of three levels: Beginner, Standard, Expert),
// bot speed and the debug toggles. The engines behind the levels are not named here (4.7), and the test
// bots are not offered: a seat an old save left on one keeps it, under its own name, until it is changed.

import type { SeatStrategyId } from '../../data/persistence.js';
import { LADDER, STRATEGY_META, levelName, oneBotLevel } from '../../data/strategyMeta.js';
import { RECOMMENDED_BOT } from '../../data/persistence.js';
import type { GameId } from '../../data/gameCatalog.js';
import type { BotSpeed } from '../../data/names.js';
import { Row, Toggle, selectStyle } from './primitives.js';

export function BotsTab({
  gameId,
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
  /** The game at the table: its expert, and whether it has one bot level. */
  readonly gameId: GameId;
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
      ? ['South (you)', 'Left', 'Right', 'Empty chair']
      : players !== undefined && players > 4
        ? ['You', 'First on your left', 'Second on your left', 'Third on your left']
        : ['South (you)', 'West', 'North', 'East'];
  const shown = players === 3 ? ([0, 1, 2] as const) : ([0, 1, 2, 3] as const);
  // "Show all hands" reveals every seat face-up. With more than one human seat
  // (hot-seat play) that defeats the between-turns handoff concealment, so warn
  // when both are on together.
  const expert = RECOMMENDED_BOT[gameId];
  const single = oneBotLevel(gameId);
  const offered: readonly SeatStrategyId[] = single ? ['human', expert] : ['human', ...LADDER, expert];
  // In a game with one level every bot on the ladder is the same choice.
  const shownAs = (s: SeatStrategyId): SeatStrategyId => (single && (LADDER as readonly string[]).includes(s) ? expert : s);
  const label = (s: SeatStrategyId): string => (s === 'human' ? 'Human' : levelName(s, expert, single));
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
        // A level is described once, at the first seat that plays it.
        const value = shownAs(seats[idx]);
        const first = shown.findIndex((other) => shownAs(seats[other]) === value) === n;
        const hint = !first ? undefined : single && value === expert ? 'This game has one bot level.' : STRATEGY_META[value]?.description;
        return (
          <Row key={idx} label={seatNames[idx]} {...(hint ? { hint } : {})}>
            <select
              aria-label={seatNames[idx]}
              value={value}
              onChange={(e) => onChangeSeat(idx, e.target.value as SeatStrategyId)}
              className="rounded-sm border px-3 py-1.5 text-sm"
              style={selectStyle}
            >
              {(offered.includes(value) ? offered : [...offered, value]).map((s) => (
                <option key={s} value={s}>
                  {label(s)}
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
        label="Show bot reasoning"
        name="Show bot reasoning (reveals Strategist cards, debug)"
        hint="Reveals the Bridge expert's cards (debug)."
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
