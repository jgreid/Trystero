// Static "? picker · , settings · esc close" hint in the right sidebar.

const kbdStyle: React.CSSProperties = {
  background: 'var(--t-border-soft)',
  border: '1px solid var(--t-border-mid)',
  borderRadius: 3,
  padding: '1px 3px',
  color: 'var(--t-gold-bright)',
  fontFamily: 'JetBrains Mono, monospace',
};

export function ShortcutsHint() {
  return (
    <div
      // One line, no wrap: the three hints share a row even in the narrow
      // sidebar column. Tighter tracking + a slightly smaller glyph keep it on a
      // single line; the panel never grows a second row.
      className="overflow-hidden whitespace-nowrap rounded-xl px-3 py-2 text-[10px] uppercase"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-fade)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.06em',
      }}
    >
      <kbd style={kbdStyle}>?</kbd> picker · <kbd style={kbdStyle}>,</kbd> settings ·
      {' '}<kbd style={kbdStyle}>esc</kbd> close
    </div>
  );
}
