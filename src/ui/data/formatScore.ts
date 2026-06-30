// Render a score for display. Most games score in whole numbers; Bridge (IMPs)
// scores on the continuous BBO-style scale (tenths). This formats to at most one
// decimal place and drops a trailing ".0", so whole-number games render exactly
// as before ("12", "-5", "0") while IMP boards read in tenths ("9.8", "30").
//
// It also rounds to one decimal first, which absorbs the floating-point drift
// from summing tenths into a cumulative total (e.g. 19.700000000000003 → "19.7").
export function formatScore(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
