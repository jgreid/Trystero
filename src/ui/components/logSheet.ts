// The state of the table's two sheets, shared by the page's header (its
// "Scores" and "Data" buttons) and TableLayout (which owns their contents).
// "Scores" is the phone's log (the 3.1 redesign, step 3); "Data" holds the
// views that are a look back or a study aid, kept off the table until asked
// for. AppShell provides it; a page with no TableLayout mounted (the remote
// waiting room) shows neither button.

import { createContext, useContext } from 'react';

export interface LogSheetState {
  /** Which sheet is open: the log, the Data view, or neither. */
  readonly open: SheetView | false;
  readonly setOpen: (open: SheetView | false) => void;
  /** A TableLayout is mounted, so there is a log to open. */
  readonly hasLog: boolean;
  readonly setHasLog: (has: boolean) => void;
  /** The table has something for the Data view. */
  readonly hasData: boolean;
  readonly setHasData: (has: boolean) => void;
}

export type SheetView = 'log' | 'data';

const noop = (): void => {};
export const LogSheetContext = createContext<LogSheetState>({ open: false, setOpen: noop, hasLog: false, setHasLog: noop, hasData: false, setHasData: noop });

export const useLogSheet = (): LogSheetState => useContext(LogSheetContext);
