// Visual tab: theme + reduced-motion toggle.

import type { Theme } from '../../data/persistence.js';
import { Row, Toggle } from './primitives.js';

export function VisualTab({
  theme,
  reducedMotion,
  onChangeTheme,
  onChangeReducedMotion,
}: {
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  readonly onChangeTheme: (t: Theme) => void;
  readonly onChangeReducedMotion: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Theme">
        <div className="flex items-center gap-2">
          {(['night', 'light'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChangeTheme(t)}
              className="rounded-sm border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: theme === t ? 'var(--t-border-soft)' : 'transparent',
                color: theme === t ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: theme === t ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </Row>
      <Toggle
        label="Reduce motion"
        value={reducedMotion}
        onChange={onChangeReducedMotion}
      />
    </div>
  );
}
