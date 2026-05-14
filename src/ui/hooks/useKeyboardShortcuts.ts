// Global keyboard shortcuts:
//   - Esc: close settings (or welcome) modal.
//   - ?:   open welcome modal (close settings if open).
//   - ,:   open settings modal (close welcome if open).
//
// Ignored when an INPUT/TEXTAREA/SELECT has focus, so a user typing into
// the target-score field doesn't trigger a global open. Extracted from
// App.tsx so the keys are a single declarative table that's easy to
// extend (e.g. r=replay, p=pause).

import { useEffect } from 'react';

export interface UseKeyboardShortcutsOptions {
  readonly settingsOpen: boolean;
  readonly welcomeOpen: boolean;
  readonly setSettingsOpen: (open: boolean) => void;
  readonly setWelcomeOpen: (open: boolean) => void;
}

export function useKeyboardShortcuts({
  settingsOpen,
  welcomeOpen,
  setSettingsOpen,
  setWelcomeOpen,
}: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement) {
        const t = e.target.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
      }
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (welcomeOpen) setWelcomeOpen(false);
      } else if (e.key === '?') {
        e.preventDefault();
        setWelcomeOpen(true);
        setSettingsOpen(false);
      } else if (e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
        setWelcomeOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, welcomeOpen, setSettingsOpen, setWelcomeOpen]);
}
