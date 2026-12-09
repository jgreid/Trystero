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
      // 3.1 redesign: sentence case at the 13 px floor; it may wrap in the narrow column.
      className="t-keys t-hide-phone rounded-xl px-3 py-2 text-xs"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.06em',
      }}
    >
      <kbd style={kbdStyle}>?</kbd> picker · <kbd style={kbdStyle}>,</kbd> settings ·
      {' '}<kbd style={kbdStyle}>esc</kbd> close
    </div>
  );
}
