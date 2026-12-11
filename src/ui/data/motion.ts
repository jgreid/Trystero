// Motion in script (the hand closing its gap, the turn mark): the same two
// switches the stylesheet obeys, the system's "reduce motion" and the one in
// Settings → Visual (`reduce-motion` on the root element).

/** True when nothing should move. */
export const still = (): boolean =>
  document.documentElement.classList.contains('reduce-motion') ||
  (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** The curve everything on the table moves by: quick away, soft landing. */
export const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
