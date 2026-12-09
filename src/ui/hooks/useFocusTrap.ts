// Focus trap for modal dialogs.
//
// On mount, moves keyboard focus into the dialog; while open, keeps Tab /
// Shift+Tab cycling within it so focus can't wander into the inert background;
// on unmount, restores focus to whatever was focused before the dialog opened.
// Attach the returned ref to the dialog container (give it tabIndex={-1} so it
// can hold focus when it has no focusable children).

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// React 19 types: `useRef<T>(null)` is a `RefObject<T | null>` (the ref may
// be unattached), and that is the shape a JSX `ref` prop accepts.
export function useFocusTrap<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = (): HTMLElement[] =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    // Move focus into the dialog: first focusable child, else the container.
    // Without scrolling: the hand summary's first button is at its foot, and
    // focusing it opened the summary scrolled past the result on a phone.
    if (!node.contains(document.activeElement)) {
      (focusables()[0] ?? node).focus({ preventScroll: true });
    }

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === node)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      // Restore focus to the opener so keyboard context isn't lost on close.
      previouslyFocused?.focus?.();
    };
  }, []);

  return ref;
}
