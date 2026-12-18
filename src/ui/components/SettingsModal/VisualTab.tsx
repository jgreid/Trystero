// Visual tab: theme, reduced motion, and the 3.1 redesign's table settings (how much
// the table explains in this game, and how a tap plays a card).

import type { CardPlay, Density, Look, TextSize, Theme } from '../../data/persistence.js';
import { Row } from './primitives.js';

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

/** A switch as one button: its name, then on or off in words (never by colour alone). */
function Switch({ label, name, value, onChange }: { readonly label: string; readonly name: string; readonly value: boolean; readonly onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={name}
      onClick={() => onChange(!value)}
      className="min-h-11 rounded-sm border px-3 py-1.5 text-sm font-semibold"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        textAlign: 'left',
        background: value ? 'var(--t-border-soft)' : 'transparent',
        color: value ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
        borderColor: value ? 'var(--t-gold)' : 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
      }}
    >
      <span>{label}</span>
      <span style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>{value ? 'on' : 'off'}</span>
    </button>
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
  textSize,
  onChangeTextSize,
  contrast,
  onChangeContrast,
  fourColour,
  onChangeFourColour,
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
  readonly textSize: TextSize | 'standard';
  readonly onChangeTextSize: (v: TextSize | 'standard') => void;
  readonly contrast: boolean;
  readonly onChangeContrast: (v: boolean) => void;
  readonly fourColour: boolean;
  readonly onChangeFourColour: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      {/* Comfort first (4.8): what a player with tired eyes opens this tab for. */}
      <Row label="Text size">
        <Choice options={[['standard', 'Standard'], ['large', 'Large'], ['largest', 'Largest']]} value={textSize} onChange={onChangeTextSize} />
      </Row>
      <Row label="Theme">
        <Choice options={[['night', 'Night'], ['light', 'Light']]} value={theme} onChange={onChangeTheme} />
      </Row>
      <Row label="Table look" hint={LOOK_NOTE[look]}>
        <Choice
          options={[['parlor', 'Paris'], ['ledger', 'New York'], ['compass', 'Berlin'], ['theatre', 'London'], ['shanghai', 'Shanghai'], ['tokyo', 'Tokyo']]}
          value={look}
          onChange={onChangeLook}
        />
      </Row>
      {/* The four switches stand two by two, each one button that carries its own name: as four labelled rows they
          pushed this tab past a phone's screen. The longer name is what a screen reader says. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem' }}>
        <Switch label="Contrast" name="Stronger contrast: quiet text and thin lines at full strength" value={contrast} onChange={onChangeContrast} />
        <Switch label="4-colour cards" name="Four-colour cards: clubs green and diamonds blue" value={fourColour} onChange={onChangeFourColour} />
        <Switch label="Less motion" name="Reduce motion" value={reducedMotion} onChange={onChangeReducedMotion} />
        {/* Turning the sound on plays the tick once, so the player hears what they chose. */}
        <Switch
          label="Sound"
          name="Sound: a soft tick at your turn, three notes when you win a match"
          value={sound}
          onChange={(v) => {
            onChangeSound(v);
            if (v) void import('../../data/tick.js').then((m) => m.tick());
          }}
        />
      </div>
      <Row label="Table help (this game)" hint="Beginner counts the cards for you.">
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
