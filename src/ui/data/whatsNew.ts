// "What's new": one short note on the home screen for a player who comes back
// after an update, so a new thing is found without reading a changelog. A
// player's first visit shows nothing (everything is new), and a note that has
// been dismissed, or followed by picking a game, is not shown again.
//
// The notes are written by hand, newest first, a few plain words each, about
// things a player can see or do (never internals). The note is tied to its
// own `id`, not to the version number, so a release without a new entry
// shows nothing and a release cannot be blocked by a missing one. Add an
// entry when a release has something a returning player should try.

/** One note: what a returning player has not seen yet. */
export interface News {
  /** Names the note in storage; the release it was written for. */
  readonly id: string;
  /** Three or four things, each short enough for one line of a phone (36 characters), in the words the app uses. */
  readonly items: readonly string[];
}

/** Newest first. Only the first is ever shown. */
export const WHATS_NEW: readonly News[] = [
  {
    id: '5.3',
    items: ['Today: the day’s puzzles up front', 'Hearts, Spades: today’s hand inside', 'House rules at a friends’ table'],
  },
  {
    id: '5.2.1',
    items: ['Under the Rose: try a 5-point bid', 'Take back is for slips, not peeks', 'A tidier table in The Muted Horn'],
  },
  {
    id: '5.2',
    items: ['Under the Rose, a beta: hide a card', 'Dailies: a result to text a friend', 'Regulars have games they play worse', 'Nine games up front; Bridge on IMPs'],
  },
  {
    id: '5.1',
    items: ['Bridge: a friend’s play by yours'],
  },
  {
    id: '5.0',
    items: [
      'Tables: Paris, New York, London',
      'Summaries that fit one screen',
      'Clearer orders in The Muted Horn',
      'Larger, plainer notes in Settings',
    ],
  },
  {
    id: '4.10',
    items: [
      'Daily hands of Hearts and Spades',
      'Your record against each regular',
      'Sounds, in Settings → Visual',
      'A help page, under the games',
    ],
  },
];

const SEEN_KEY = 'trystero:news-seen';
/** The saved match and settings (data/persistence.ts): its presence is what makes a player a returning one. */
const STATE_KEY = 'trystero:v1';

/** The note to show now, or null. A first visit is marked as having seen the latest and shows nothing. */
export function unseenNews(storage: Pick<Storage, 'getItem' | 'setItem'> | null, news: readonly News[] = WHATS_NEW): News | null {
  const latest = news[0];
  if (!storage || !latest) return null;
  try {
    if (storage.getItem(SEEN_KEY) === latest.id) return null;
    if (storage.getItem(STATE_KEY) === null) {
      storage.setItem(SEEN_KEY, latest.id);
      return null;
    }
    return latest;
  } catch {
    return null;
  }
}

/** The player dismissed the note, or went on to a game. */
export function markNewsSeen(storage: Pick<Storage, 'setItem'> | null, news: readonly News[] = WHATS_NEW): void {
  const latest = news[0];
  if (!storage || !latest) return;
  try {
    storage.setItem(SEEN_KEY, latest.id);
  } catch {
    /* storage blocked or full: the note shows again, which is the lesser fault */
  }
}
