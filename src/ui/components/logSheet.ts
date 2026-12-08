// The phone's log sheet state (the 3.1 redesign, step 3), shared by the page's
// header (its "Scores" button) and TableLayout (which owns the sheet's
// contents). AppShell provides it; a page with no TableLayout mounted (the
// remote waiting room) shows no "Scores" button.

import { createContext, useContext } from 'react';

export interface LogSheetState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** A TableLayout is mounted, so there is a log to open. */
  readonly hasLog: boolean;
  readonly setHasLog: (has: boolean) => void;
}

const noop = (): void => {};
export const LogSheetContext = createContext<LogSheetState>({ open: false, setOpen: noop, hasLog: false, setHasLog: noop });

export const useLogSheet = (): LogSheetState => useContext(LogSheetContext);
