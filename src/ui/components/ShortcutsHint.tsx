// Static "? picker · , settings · esc close" hint in the left aside.

const kbdStyle: React.CSSProperties = {
  background: 'var(--t-border-soft)',
  border: '1px solid var(--t-border-mid)',
  borderRadius: 3,
  padding: '1px 4px',
  color: 'var(--t-gold-bright)',
  fontFamily: 'JetBrains Mono, monospace',
};

export function ShortcutsHint() {
  return (
    <div
      className="rounded-xl px-3 py-2 text-[10px] uppercase tracking-widest"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-soft)',
        color: 'var(--t-text-fade)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.18em',
      }}
    >
      <kbd style={kbdStyle}>?</kbd> picker · <kbd style={kbdStyle}>,</kbd> settings ·
      {' '}<kbd style={kbdStyle}>esc</kbd> close
    </div>
  );
}
