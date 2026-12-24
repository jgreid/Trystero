// The mark of a beta game (data/beta.ts): on its home tile, its intro and its
// question after a hand. Styled here, not in the stylesheet: the main
// stylesheet is at its size budget and this is one small label.

const STYLE = {
  marginRight: '0.4em',
  padding: '0 0.4em',
  border: '1.5px solid var(--t-gold)',
  borderRadius: 3,
  color: 'var(--t-gold-bright)',
  font: '700 0.875rem/1.4 Outfit, sans-serif',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  verticalAlign: 'middle',
} as const;

export function BetaTag() {
  return <span style={STYLE}>beta</span>;
}
