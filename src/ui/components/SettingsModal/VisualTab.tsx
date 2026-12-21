// Visual tab: the table's look (the theme with it), reduced motion, and the 3.1 redesign's table settings (how much
// the table explains in this game, and how a tap plays a card).

import type { CardPlay, Density, Look, TextSize, Theme } from '../../data/persistence.js';
import { Row, lit } from './primitives.js';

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
          style={lit(value === v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** The tables on offer: Paris twice (the one look that has a night and a day), then the looks that paint their own ground. */
type TableChoice = Theme | Exclude<Look, 'parlor'>;
const TABLES: readonly (readonly [TableChoice, string])[] = [['night', 'Paris by night'], ['light', 'Paris by day'], ['ledger', 'New York'], ['theatre', 'London']];
/** What each is for, in a line: a city's name alone gives no reason to pick it. */
const TABLE_FOR: Record<TableChoice, string> = {
  night: 'The house table, after dark.',
  light: 'The house table, in daylight.',
  ledger: 'A pale drafting sheet.',
  theatre: 'No score column: more room for the cards.',
};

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
        ...lit(value),
      }}
    >
      <span>{label}</span>
      <span style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>{value ? 'on' : 'off'}</span>
    </button>
  );
}

export function VisualTab({
  theme,
  reducedMotion,
  onChangeReducedMotion,
  density,
  onChangeDensity,
  cardPlay,
  onChangeCardPlay,
  look,
  onChangeTable,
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
  readonly onChangeReducedMotion: (v: boolean) => void;
  readonly density: Density;
  readonly onChangeDensity: (d: Density) => void;
  readonly cardPlay: CardPlay;
  readonly onChangeCardPlay: (c: CardPlay) => void;
  readonly look: Look;
  /** The look, and for Paris its theme too, in one change (two changes in a row each started from the same settings and the second undid the first). */
  readonly onChangeTable: (look: Look, theme: Theme) => void;
  readonly sound: boolean;
  readonly onChangeSound: (v: boolean) => void;
  readonly textSize: TextSize | 'standard';
  readonly onChangeTextSize: (v: TextSize | 'standard') => void;
  readonly contrast: boolean;
  readonly onChangeContrast: (v: boolean) => void;
  readonly fourColour: boolean;
  readonly onChangeFourColour: (v: boolean) => void;
}) {
  const table: TableChoice = look === 'parlor' ? theme : look;
  return (
    // Rows 10 px apart: with the web fonts loaded (CI has them, a sandbox may not) the tab ran 10 to 22 px past a phone's screen.
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
      {/* Comfort first (4.8): what a player with tired eyes opens this tab for. */}
      <Row label="Text size">
        <Choice options={[['standard', 'Standard'], ['large', 'Large'], ['largest', 'Largest']]} value={textSize} onChange={onChangeTextSize} />
      </Row>
      {/* One choice, not two (2026-12-21): Night and Light change Paris alone, so beside New York or London the
          Theme switch did nothing. Paris is offered by night and by day; the line under says what the chosen table is for. */}
      <Row label="Table look" hint={TABLE_FOR[table]}>
        <Choice options={TABLES} value={table} onChange={(t) => (t === 'night' || t === 'light' ? onChangeTable('parlor', t) : onChangeTable(t, theme))} />
      </Row>
      {/* The four switches stand two by two, each one button that carries its own name: as four labelled rows they
          pushed this tab past a phone's screen. The longer name is what a screen reader says. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem' }}>
        <Switch label="Contrast" name="Stronger contrast: quiet text and thin lines at full strength" value={contrast} onChange={onChangeContrast} />
        <Switch label="4 colours" name="Four-colour cards: clubs green and diamonds blue" value={fourColour} onChange={onChangeFourColour} />
        <Switch label="Less motion" name="Reduce motion" value={reducedMotion} onChange={onChangeReducedMotion} />
        {/* Turning the sound on plays the tick once, so the player hears what they chose. */}
        <Switch
          label="Sound"
          name="Sound: a soft tick at your turn, a tap for each card, a note for each trick and for the end of a match"
          value={sound}
          onChange={(v) => {
            onChangeSound(v);
            if (v) void import('../../data/sounds.js').then((m) => m.play('turn'));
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
