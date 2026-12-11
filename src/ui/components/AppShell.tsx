// The page both apps render into (E10): the themed background, the
// screen-reader announcer, the header, the banners under it, then the table.

import { useMemo, useState, type ReactNode } from 'react';
import type { Announcement } from '../hooks/useTrickAnnouncer.js';
import { LiveAnnouncer } from './LiveAnnouncer.js';
import { LogSheetContext, type SheetView } from './logSheet.js';

interface AppShellProps {
  readonly header: ReactNode;
  /** Trick and phase announcements (useTrickAnnouncer). */
  readonly announcement?: Announcement;
  /** Status and error notices between the header and the table. */
  readonly banners?: ReactNode;
  readonly children: ReactNode;
}

export function AppShell({ header, announcement, banners, children }: AppShellProps) {
  const [open, setOpen] = useState<SheetView | false>(false);
  const [hasLog, setHasLog] = useState(false);
  const [hasData, setHasData] = useState(false);
  const logSheet = useMemo(() => ({ open: hasLog && open, setOpen, hasLog, setHasLog, hasData, setHasData }), [open, hasLog, hasData]);
  return (
    <LogSheetContext.Provider value={logSheet}>
    <div
      className="t-shell mx-auto min-h-screen max-w-[1500px] px-4 py-4 font-sans"
      style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}
    >
      {announcement && <LiveAnnouncer message={announcement.text} nonce={announcement.seq} />}
      {header}
      {banners}
      {children}
    </div>
    </LogSheetContext.Provider>
  );
}

/** A one-line notice under the header: gold for news, rose for trouble. */
export function Notice({
  tone,
  role = 'status',
  children,
}: {
  readonly tone: 'gold' | 'rose';
  readonly role?: 'status' | 'alert';
  readonly children: ReactNode;
}) {
  const color = tone === 'gold' ? 'var(--t-gold-bright)' : 'var(--t-rose, #c97070)';
  return (
    <div
      role={role}
      className="t-notice mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm px-4 py-2 text-sm"
      style={{
        background: 'var(--t-panel-soft)',
        border: `1px solid ${color}`,
        color,
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.04em',
      }}
    >
      {children}
    </div>
  );
}
