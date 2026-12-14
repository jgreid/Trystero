// Visual tab: theme, reduced motion, and the 3.1 redesign's table settings (how much
// the table explains in this game, and how a tap plays a card).

import type { CardPlay, Density, Look, Theme } from '../../data/persistence.js';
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

/** The chosen look in a line (all six at once were a paragraph that pushed the tab past a phone's screen). */
const LOOK_NOTE: Readonly<Record<Look, string>> = {
  parlor: 'Paris: Art Nouveau turning Deco.',
  ledger: 'New York: drafting paper, ink, one red.',
  compass: 'Berlin: Bauhaus primaries.',
  theatre: 'London: baize and brass.',
  shanghai: 'Shanghai: lacquer, jade and cinnabar.',
  tokyo: 'Tokyo: ink on paper, one red seal.',
};

export function VisualTab({
  theme,
  reducedMotion,
  onChangeTheme,
  onChangeReducedMotion,
  density,
  onChangeDensity,
  cardPlay,
  onChangeCardPlay,
  look,
  onChangeLook,
  sound,
  onChangeSound,
}: {
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  readonly onChangeTheme: (t: Theme) => void;
  readonly onChangeReducedMotion: (v: boolean) => void;
  readonly density: Density;
  readonly onChangeDensity: (d: Density) => void;
  readonly cardPlay: CardPlay;
  readonly onChangeCardPlay: (c: CardPlay) => void;
  readonly look: Look;
  readonly onChangeLook: (l: Look) => void;
  readonly sound: boolean;
  readonly onChangeSound: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Theme">
        <Choice options={[['night', 'Night'], ['light', 'Light']]} value={theme} onChange={onChangeTheme} />
      </Row>
      <Row label="Table look">
        <Choice
          options={[['parlor', 'Paris'], ['ledger', 'New York'], ['compass', 'Berlin'], ['theatre', 'London'], ['shanghai', 'Shanghai'], ['tokyo', 'Tokyo']]}
          value={look}
          onChange={onChangeLook}
        />
      </Row>
      <p className="m-0 text-sm" style={{ color: 'var(--t-text-muted)' }}>
        {LOOK_NOTE[look]}
      </p>
      <Toggle label="Reduce motion" value={reducedMotion} onChange={onChangeReducedMotion} />
      {/* The table's sounds. Turning them on plays the tick once, so the player hears what they chose. */}
      <Toggle
        // A label is a word or two; what it does is the line under it (as a label, the sentence stood four lines tall in capitals).
        label="Sound"
        name="Sound: a soft tick at your turn, three notes when you win a match"
        hint="A soft tick at your turn, three notes when you win a match."
        value={sound}
        onChange={(v) => {
          onChangeSound(v);
          if (v) void import('../../data/tick.js').then((m) => m.tick());
        }}
      />
      <Row label="Table help (this game)" hint="Beginner adds a card count: the cards played and still out, and who has shown out of a suit.">
        <Choice
          options={[['learn', 'Beginner'], ['play', 'Normal'], ['expert', 'Expert']]}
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
