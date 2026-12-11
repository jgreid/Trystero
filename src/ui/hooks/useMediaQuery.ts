// A media query as React state: true while it matches, false where the
// platform has no `matchMedia` (jsdom, SSR), so a component can render one
// layout or another instead of two copies the stylesheet hides. Two copies
// of a control are two buttons for a screen reader and for tests.

import { useEffect, useState } from 'react';

function matches(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export function useMediaQuery(query: string): boolean {
  const [on, setOn] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    let list: MediaQueryList;
    try {
      list = window.matchMedia(query);
    } catch {
      return;
    }
    const update = (): void => setOn(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return on;
}

/** The stylesheet's phone breakpoint (`theme.css`): narrow, or a phone held sideways. */
export const PHONE_MEDIA_QUERY = '(max-width: 767.98px), (max-height: 519.98px)';

/** Tailwind's `lg` (3.1 redesign layout): the log column beside the felt, the decision tray on it. */
export const WIDE_QUERY = '(min-width: 1024px) and (min-height: 520px)';
