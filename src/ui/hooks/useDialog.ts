// Shared modal behaviour (V3_HARDENING_PLAN E8): one hook every dialog uses,
// so they all trap focus, close on Esc, and hand focus back to their opener.
//
//   const ref = useDialog<HTMLDivElement>(onClose);
//   <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1}>…</div>
//
// Esc is handled on the dialog node (focus is inside it — the trap moves it
// there on mount) and stops there, so the app-wide shortcut handler never
// sees the same key. `backdropClose(onClose)` makes a click on the backdrop
// itself (not on the dialog) close it too, for dialogs where that is safe.

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useFocusTrap } from './useFocusTrap.js';

export function useDialog<T extends HTMLElement>(onEscape?: () => void): RefObject<T | null> {
  const ref = useFocusTrap<T>();
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !escape.current) return;
      e.preventDefault();
      e.stopPropagation();
      escape.current();
    };
    node.addEventListener('keydown', onKey);
    return () => node.removeEventListener('keydown', onKey);
  }, [ref]);
  return ref;
}

/** An `onClick` for a modal's backdrop: closes only on a click on the backdrop itself. */
export function backdropClose(onClose: () => void) {
  return (e: { target: unknown; currentTarget: unknown }): void => {
    if (e.target === e.currentTarget) onClose();
  };
}
