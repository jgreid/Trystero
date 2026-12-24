// Two-stage welcome modal: picker (game tiles) → intro (per-game concepts).
// The two stages live in `./WelcomeModal/` as their own files; this file
// is the orchestrator (which stage is showing, propagation of callbacks).

import { lazy, Suspense, useEffect, useState } from 'react';
import { openingVariant, type GameId } from '../data/gameCatalog.js';
import { ownRecord } from '../data/rivals.js';
import type { StagePlace } from '../data/persistence.js';
import { PickerStage } from './WelcomeModal/PickerStage.js';
import type { FriendCount } from './WelcomeModal/PlayOnline.js';

// A game's intro page and its copy (data/gameCopy.tsx: every game's pitch and
// steps) are a chunk of their own: the home index is the first paint, and a
// saved table never opens them. The chunk is fetched as soon as the index is
// up, so it is there by the time a game is picked.
const loadIntro = () => import('./WelcomeModal/IntroStage.js');
const IntroStage = lazy(() => loadIntro().then((m) => ({ default: m.IntroStage })));

interface WelcomeModalProps {
  readonly initialGameId?: GameId;
  /**
   * The game currently loaded in the match. Used to label "Restart" vs "Begin"
   * and to surface a discard-progress warning on the intro stage. Distinct from
   * `initialGameId` (which controls which game's intro opens first).
   */
  readonly currentGameId?: GameId;
  /**
   * Whether the current match has any progress worth warning about (handNumber
   * > 1 or any cumulative score). When true, the intro stage shows a
   * "discard current match" caution.
   */
  readonly matchInProgress?: boolean;
  /** `length`: the match length picked on the intro, for a game that offers one there. */
  readonly onBegin: (id: GameId, length?: number, players?: number, stage?: number) => void;
  /** Where the table is in each staged game (The Muted Horn's lots), to offer a start from. */
  readonly stages?: Readonly<Record<string, StagePlace>>;
  /** The table size last chosen for a game (game id → players), to open its intro on. */
  readonly tableSize?: Readonly<Record<string, number>>;
  /** Each game's house rules as saved, and their setter: a game with named levels (`GameDef.levels`) offers them on its intro. */
  readonly houseRules?: Readonly<Record<string, Readonly<Record<string, boolean>>>>;
  readonly onChangeHouseRules?: (id: GameId, rules: Readonly<Record<string, boolean>>) => void;
  /** Start the game's guided hand (4.0): a coach names a move at each decision and says why. */
  readonly onLearn?: (id: GameId) => void;
  readonly onOpenRules?: (id: GameId) => void;
  readonly onClose?: () => void;
  /** Create a remote table for `id` with `friends` human seats (E2); absent without a lobby. */
  readonly onPlayOnline?: (id: GameId, friends: FriendCount, players?: number) => Promise<void>;
  /** The name the friends will see (R23), with its setter; shown beside "Play online". */
  readonly remoteName?: string;
  readonly onChangeRemoteName?: (name: string) => void;
  /** The match in progress, for the home screen's Continue card (3.1 redesign). */
  readonly resume?: { readonly title: string; readonly detail: string; readonly onContinue: () => void };
}

export function WelcomeModal({
  initialGameId,
  currentGameId,
  matchInProgress = false,
  onBegin,
  stages,
  tableSize,
  houseRules,
  onChangeHouseRules,
  onLearn,
  onOpenRules,
  onClose,
  onPlayOnline,
  remoteName,
  onChangeRemoteName,
  resume,
}: WelcomeModalProps) {
  const [stage, setStage] = useState<'picker' | 'intro'>(initialGameId ? 'intro' : 'picker');
  const [selected, setSelected] = useState<GameId>(initialGameId ?? 'sloppySeconds');
  // "Play with friends" on the first screen: the picked game's intro opens
  // with its friends box already showing.
  const [friends, setFriends] = useState(false);
  // The match length picked on the intro (Oh Hell, Wizard); a new game starts at its default.
  const [length, setLength] = useState<number | undefined>(undefined);
  // The table size picked on the intro (Oh Hell: three to six); a game opens on the size last played.
  const [players, setPlayers] = useState<number | undefined>(undefined);
  const size = players ?? tableSize?.[selected];
  // The stage picked on the intro of a staged game; unpicked, the table carries on where it was.
  const [lot, setLot] = useState<number | undefined>(undefined);

  useEffect(() => {
    void loadIntro().catch(() => undefined);
  }, []);

  if (stage === 'intro') {
    return (
      <Suspense fallback={null}>
      <IntroStage
        gameId={selected}
        isSameAsCurrent={selected === currentGameId}
        matchInProgress={matchInProgress}
        onBack={() => {
          setLength(undefined);
          setPlayers(undefined);
          setLot(undefined);
          setStage('picker');
        }}
        onBegin={() => (lot !== undefined ? onBegin(selected, length, size, lot) : size !== undefined ? onBegin(selected, length, size) : onBegin(selected, length))}
        {...(stages?.[selected] ? { place: stages[selected], onChangeStage: setLot } : {})}
        {...(lot !== undefined ? { stage: lot } : {})}
        {...(onChangeHouseRules ? { rules: houseRules?.[selected] ?? {}, onChangeRules: (rules: Readonly<Record<string, boolean>>) => onChangeHouseRules(selected, rules) } : {})}
        {...(onLearn ? { onLearn: () => onLearn(selected) } : {})}
        {...(length !== undefined ? { length } : {})}
        onChangeLength={setLength}
        {...(size !== undefined ? { players: size } : {})}
        onChangePlayers={(n) => {
          // The lengths on offer change with the table (Wizard's rounds), so the pick starts over.
          setLength(undefined);
          setPlayers(n);
        }}
        onChangeGame={(id) => {
          // A variant has its own lengths and table: the picks start over.
          setLength(undefined);
          setPlayers(undefined);
          setLot(undefined);
          setSelected(id);
        }}
        initialFriendsOpen={friends}
        {...(onOpenRules ? { onOpenRules: () => onOpenRules(selected) } : {})}
        {...(onClose ? { onClose } : {})}
        {...(onPlayOnline ? { onPlayOnline: (friends: FriendCount) => (size !== undefined ? onPlayOnline(selected, friends, size) : onPlayOnline(selected, friends)) } : {})}
        {...(remoteName !== undefined ? { remoteName } : {})}
        {...(onChangeRemoteName ? { onChangeRemoteName } : {})}
      />
      </Suspense>
    );
  }

  return (
    <PickerStage
      onSelect={(id) => {
        // Bridge opens on the scoring this player last used, and against a field for someone new to it.
        setSelected(openingVariant(id, currentGameId, (g) => { const r = ownRecord(g); return r.wins + r.losses + r.ties > 0; }));
        setStage('intro');
      }}
      {...(onClose ? { onClose } : {})}
      friends={friends}
      {...(onPlayOnline ? { onChooseFriends: setFriends } : {})}
      {...(resume ? { resume } : {})}
    />
  );
}
