// Shared modal behaviour (V3_HARDENING_PLAN E8): one hook every dialog uses,
// so they all trap focus, close on Esc, and hand focus back to their opener.
//
//   const ref = useDialog<HTMLDivElement>(onClose);
//   <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1}>…</div>
//
// Esc goes to the topmost open dialog, wherever focus is. It used to be
// handled on the dialog node only, which a key never reached once focus fell
// out of it — the replay's "next" button disabling itself on End dropped
// focus to <body> (F3). The handler sits on `document` and stops the key
// there, so the app-wide shortcut handler (on `window`) never sees it, and a
// dialog under another one (the hand summary under the replay) does not
// close with it. A topmost dialog with no close action swallows nothing.
// `backdropClose(onClose)` makes a click on the backdrop itself (not on the
// dialog) close it too, for dialogs where that is safe.

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useFocusTrap } from './useFocusTrap.js';

/** Open dialogs, oldest first; the last one owns Esc. */
const openDialogs: object[] = [];

export function useDialog<T extends HTMLElement>(onEscape?: () => void): RefObject<T | null> {
  const ref = useFocusTrap<T>();
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const token = {};
    openDialogs.push(token);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || openDialogs.at(-1) !== token || !escape.current) return;
      e.preventDefault();
      e.stopPropagation();
      escape.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = openDialogs.indexOf(token);
      if (i >= 0) openDialogs.splice(i, 1);
    };
  }, []);
  return ref;
}

/**
 * An `onClick` for a modal's backdrop: closes only on a click on the backdrop
 * itself. The backdrop carries `role="presentation"` (jsx-a11y): the click is
 * a mouse shortcut for the Escape key `useDialog` already handles.
 */
export function backdropClose(onClose: () => void) {
  return (e: { target: unknown; currentTarget: unknown }): void => {
    if (e.target === e.currentTarget) onClose();
  };
}
