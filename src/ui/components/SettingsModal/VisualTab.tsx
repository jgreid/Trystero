// Visual tab: theme, reduced motion, and the 3.1 redesign's table settings (how much
// the table explains in this game, and how a tap plays a card).

import type { CardPlay, Density, Theme } from '../../data/persistence.js';
import { Row, Toggle } from './primitives.js';

function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  readonly options: readonly (readonly [T, string])[];
  readonly value: T;
  readonly onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold"
          style={{
            background: value === v ? 'var(--t-border-soft)' : 'transparent',
            color: value === v ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
            borderColor: value === v ? 'var(--t-gold)' : 'var(--t-border-mid)',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function VisualTab({
  theme,
  reducedMotion,
  onChangeTheme,
  onChangeReducedMotion,
  density,
  onChangeDensity,
  cardPlay,
  onChangeCardPlay,
}: {
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  readonly onChangeTheme: (t: Theme) => void;
  readonly onChangeReducedMotion: (v: boolean) => void;
  readonly density: Density;
  readonly onChangeDensity: (d: Density) => void;
  readonly cardPlay: CardPlay;
  readonly onChangeCardPlay: (c: CardPlay) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Theme">
        <Choice options={[['night', 'Night'], ['light', 'Light']]} value={theme} onChange={onChangeTheme} />
      </Row>
      <Toggle label="Reduce motion" value={reducedMotion} onChange={onChangeReducedMotion} />
      <Row label="Table help (this game)">
        <Choice
          options={[['learn', 'Learn'], ['play', 'Play'], ['expert', 'Expert']]}
          value={density}
          onChange={onChangeDensity}
        />
      </Row>
      <Row label="Playing a card">
        <Choice
          options={[['auto', 'Auto'], ['confirm', 'Tap, then confirm'], ['tap', 'One tap']]}
          value={cardPlay}
          onChange={onChangeCardPlay}
        />
      </Row>
    </div>
  );
}
