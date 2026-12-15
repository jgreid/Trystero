// The daily pages' door (`?daily…`): the Bridge board (`?daily`) or The Muted
// Horn's dispatch (`?daily=horn`), each a chunk of its own. A chunk itself, so
// the main one carries a single import for both and neither page's file list.

import { lazy } from 'react';

const Page = lazy(() =>
  location.search.includes('daily=horn')
    ? import('./HornDailyApp.js').then((m) => ({ default: m.HornDailyApp }))
    : import('./DailyApp.js').then((m) => ({ default: m.DailyApp })),
);

export default function DailyRoute({ onLeave }: { readonly onLeave: () => void }) {
  return <Page onLeave={onLeave} />;
}
