// A dialog fitted to its window: one hook, so a summary that gains a line (a
// new game, a table of six) closes up by rule instead of running under the
// fold until somebody measures it.
//
//   const fit = useFit<HTMLDivElement>(3);
//   <div role="dialog" style={{ maxHeight: … }} className="overflow-y-auto">
//     <div ref={fit}>…everything…</div>
//   </div>
//
// The box is the nearest ancestor that scrolls. While it does, it is stepped
// through `data-fit` 1 … `levels`, which the dialog's own stylesheet answers
// (move a block to a column with room, close up the lines: nothing set
// smaller), and only then is the element with the ref set a step smaller at a
// time, to four fifths at most (nine tenths on a
// phone, where type is already at its floor). A dialog that still scrolls at
// that size goes back to its full size and scrolls as pages do. Run again when the window or the content changes size (a lazy
// part arriving, the web fonts). No layout, no fit: jsdom measures nothing
// and stays at 0.

import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** The nearest ancestor that scrolls its overflow, or null. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  }
  return null;
}

export function useFit<T extends HTMLElement>(levels = 0, on = true): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const inner = ref.current;
    const box = inner && on ? scroller(inner) : null;
    if (!inner || !box) return;
    const fit = (): void => {
      const floor = window.innerWidth < 700 ? 0.9 : 0.8;
      let level = 0;
      let zoom = 1;
      const set = (): void => {
        box.dataset['fit'] = String(level);
        inner.style.zoom = zoom === 1 ? '' : String(zoom);
      };
      // Each step is measured in the same breath, so nothing may ease into place: with "Less motion" every
      // element carries a transition of a thousandth of a millisecond (theme.css), and Firefox and Safari, which
      // animate `zoom`, still read the size from before the step. The dialog's own stylesheet answers
      // `data-fitting` for what its levels move (summary.css).
      inner.style.transition = 'none';
      box.dataset['fitting'] = '';
      set();
      while (box.scrollHeight > box.clientHeight + 1) {
        if (level < levels) level += 1;
        else if (zoom > floor + 0.001) zoom = Math.round((zoom - 0.05) * 100) / 100;
        else {
          // Not to be had: a page that scrolls anyway is read at its own size.
          zoom = 1;
          set();
          break;
        }
        set();
      }
      delete box.dataset['fitting'];
    };
    fit();
    window.addEventListener('resize', fit);
    let frame = 0;
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    seen?.observe(inner);
    return () => {
      window.removeEventListener('resize', fit);
      cancelAnimationFrame(frame);
      seen?.disconnect();
      inner.style.zoom = '';
      inner.style.transition = '';
    };
  }, [levels, on]);
  return ref;
}
