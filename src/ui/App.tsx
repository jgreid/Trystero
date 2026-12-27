// Top-level routing: local vs remote mode. Local mode is the rich
// pass-and-play / tournament / replay experience built on `useMatch`;
// remote mode (Settings → Network) is a thin shell over `useRemoteMatch`.
//
// Layout structure here is a thin orchestrator over hooks + extracted
// presentational components. The table, header, badges, etc., all live
// under `components/` so RemoteApp can adopt the same chrome without
// reaching into App.tsx.

import type { BiddingAgreements, GameDef } from '../core/types.js';
import { formatScore } from './data/formatScore.js';
import { matchRecord, ownRecord, recordAgainst, recordMatch, recordWith, recordWords, rivalNames, rivalryMoment, rivalryWords } from './data/rivals.js';
import { namesForTable } from './data/names.js';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  GAME_CATALOG,
  type GameId,
} from './data/gameCatalog.js';
import { handNoun } from './data/handNoun.js';
import { useMatch } from './hooks/useMatch.js';
import { useSettings } from './hooks/useSettings.js';
import { useTournament } from './hooks/useTournament.js';
import { useSpeechBus } from './hooks/useSpeechBus.js';
import { CLAUDE_NAME, seatsClaude, useRegulars } from './hooks/useRegulars.js';
import { coachName } from './data/coachName.js';
import { playsDown } from '../bots/form.js';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts.js';
import { handCountsBySeat, tricksWonBySeat } from './data/tableCounts.js';
import { activeHumanSeatOf, decideHandoff, humansAllOut, initialViewerSeat } from './data/handoff.js';
import { parseInviteHash, type InvitePayload } from './data/inviteLink.js';
import { applyComfort, sizedDef, snapshotFits, stagePlace, withGameSwitch, withStageAt, withStageCleared, withTableSize, type MatchSnapshot } from './data/persistence.js';
import { formatDiagnostics } from './data/diagnostics.js';
import { bridgeEngineSummary } from './data/botRunner.js';
import { effectiveLobbyUrl } from './data/buildConfig.js';
import { feedbackEndpoint } from './data/feedback.js';
import { Header, HeaderButton } from './components/Header.js';
import { AppShell, Notice } from './components/AppShell.js';
import { Sidebar } from './components/Sidebar.js';
import { DEFAULT_BRIDGE_SYSTEM, seatCardLabel, seatCardSubject } from './data/bidCardSeats.js';
import { ActionDock, PhasePickers } from './components/ActionDock.js';
import { TableLayout } from './components/TableLayout.js';
import { useMediaQuery, WIDE_QUERY } from './hooks/useMediaQuery.js';
import { showsAids, useTableHelp, withDensity } from './hooks/useTableHelp.js';
import type { Density, SettingsSnapshot } from './data/persistence.js';
import { NewToGame } from './components/NewToGame.js';
import { dimReason } from './data/playHints.js';
import { TakeBackButton } from './components/TakeBackButton.js';
import { useTrickAnnouncer } from './hooks/useTrickAnnouncer.js';
import { useReplayRecorder } from './hooks/useReplayRecorder.js';
import { Table } from './components/Table.js';
import { WelcomeModal } from './components/WelcomeModal.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';

// Remote mode is opt-in (Settings → Network); keep the WebSocket transport
// + reconstruction off the first-paint critical path.
const RemoteApp = lazy(() =>
  import('./RemoteApp.js').then((m) => ({ default: m.RemoteApp })),
);
// The daily pages (`?daily`, `?daily=horn`): each its own chunk, behind one door.
const DailyApp = lazy(() => import('./DailyRoute.js'));
const HelpPage = lazy(() => import('./HelpPage.js').then((m) => ({ default: m.HelpPage })));
const FeedbackAdmin = lazy(() => import('./FeedbackAdmin.js').then((m) => ({ default: m.FeedbackAdmin })));

// Code-split: these surfaces are off the first-paint critical path
// (settings + summary modals are only opened on user action; replay viewer
// and tournament summary are opened post-game). Vite emits separate chunks
// that the browser fetches when first mounted. Saves ~30KB gzip from the
// initial bundle.
const SettingsModal = lazy(() =>
  import('./components/SettingsModal.js').then((m) => ({ default: m.SettingsModal })),
);
const ReplayViewer = lazy(() =>
  import('./components/ReplayViewer.js').then((m) => ({ default: m.ReplayViewer })),
);
// A seat's bid card (Bridge): opened from the seat, never on first paint.
const BidCardModal = lazy(() =>
  import('./components/BidCardModal.js').then((m) => ({ default: m.BidCardModal })),
);
// The hand summary and every game's score breakdown: first needed when a hand
// ends, so it stays off the first-paint path (warmed once the table is up, below).
const loadHandSummary = () => import('./components/HandSummaryModal.js');
const HandSummaryModal = lazy(() => loadHandSummary().then((m) => ({ default: m.HandSummaryModal })));
// The all-bot table's controls and the bots' reasoning peek: each behind a
// setting most players never turn on, so neither rides in the first paint.
// Nothing to draw until a hand has been scored, so it is not on the first-paint path.
// Off the first-paint path of a solo table (bundle budget): the card an invited
// friend lands on, and the pass-the-device screen of a hot-seat table.
const JoinCard = lazy(() => import('./components/WelcomeModal/JoinCard.js').then((m) => ({ default: m.JoinCard })));
const HandoffOverlay = lazy(() => import('./components/HandoffOverlay.js').then((m) => ({ default: m.HandoffOverlay })));
// The guided hand's coach and its lesson line (4.0): loaded when a lesson starts.
const loadCoach = () => import('./components/Coach.js');
const Coach = lazy(() => loadCoach().then((m) => ({ default: m.Coach })));
const LessonBanner = lazy(() => loadCoach().then((m) => ({ default: m.LessonBanner })));
// The Data view (the match as a line, the stats): off the table until its header button is pressed.
const DataPanels = lazy(() => import('./components/DataPanels.js'));
const ObservationPanel = lazy(() =>
  import('./components/ObservationPanel.js').then((m) => ({ default: m.ObservationPanel })),
);
const StrategistReasoningPeek = lazy(() =>
  import('./components/StrategistReasoningPeek.js').then((m) => ({ default: m.StrategistReasoningPeek })),
);
const TournamentSummary = lazy(() =>
  import('./components/TournamentSummary.js').then((m) => ({ default: m.TournamentSummary })),
);
import type {
  Call,
  Card,
  Suit,
  CompletedTrick,
  HandState,
  Move,
  Premium,
  SeatIndex,
  TrumpCall,
  Claim,
} from '../core/types.js';
import { atSeats, chairCount, challengeOpen, playingSeats, recommendedBot, usesBiddingSystems } from '../core/types.js';
import { tableStyles } from '../bots/tableStyles.js';
import { encodeHouseRules, finalizeHand } from '../core/engine.js';
import { setPack } from './data/cardLabels.js';

// App owns settings and routes between modes. Each branch is a distinct
// component so React's Rules-of-Hooks count stays stable per render — the
// branches use the shared settings via props rather than re-calling
// useSettings (which would split state into two separate stores).
export function App() {
  const settingsResult = useSettings();
  const { settings, setSettings } = settingsResult;

  // ─── Theme + reduced motion (both modes, E6) ────────────────────────────
  // Applied here, above the mode switch: a session that booted straight into
  // remote mode (an invite link) used to never get its theme, because only
  // LocalApp ran these effects.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') root.classList.add('theme-light');
    else root.classList.remove('theme-light');
  }, [settings.theme]);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.reducedMotion) root.classList.add('reduce-motion');
    else root.classList.remove('reduce-motion');
  }, [settings.reducedMotion]);
  // Comfort (4.8): the type step, stronger contrast, the four-colour pack.
  useEffect(() => {
    applyComfort(document.documentElement, settings, typeof window.matchMedia === 'function' && window.matchMedia('(prefers-contrast: more)').matches);
  }, [settings.textSize, settings.contrast, settings.fourColour]); // eslint-disable-line react-hooks/exhaustive-deps
  // The table's look: <html data-look>, and the looks' stylesheet the first
  // time one other than the standing table is chosen (a lazy chunk).
  useEffect(() => {
    if (settings.look) {
      document.documentElement.dataset.look = settings.look;
      void import('./styles/looks.css');
    } else {
      delete document.documentElement.dataset.look;
      void import('./styles/parlor.css');
    }
  }, [settings.look]);

  // Invite-link entry: a `#join?ws=…&game=…` fragment (see data/inviteLink.ts)
  // switches this session into remote mode pointed at the shared room. Applied
  // once at mount, then stripped from the address bar so a reload doesn't
  // re-apply a stale invite over whatever the user changed since. The guard
  // ref keeps the effect one-shot even as `settings` churns the deps.
  const inviteHandled = useRef(false);
  const [inviteInvalid, setInviteInvalid] = useState(false);
  useEffect(() => {
    if (inviteHandled.current || typeof window === 'undefined') return;
    inviteHandled.current = true;
    if (!window.location.hash.startsWith('#join')) return;
    const invite = parseInviteHash(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (invite === null || !(invite.gameId in GAME_CATALOG)) {
      // A truncated or tampered link used to be ignored silently (E11).
      setInviteInvalid(true);
      return;
    }
    // A seat waits for the join card (who invited you, your name); a
    // spectator link, or the invite to the table this browser already sits
    // at (a second tab, a reopened link), goes straight in.
    if (invite.role === 'spectator' || invite.wsUrl === settings.remoteUrl) {
      setSettings({
        ...withGameSwitch(settings, invite.gameId as GameId),
        mode: 'remote',
        remoteUrl: invite.wsUrl,
        remoteRole: invite.role ?? 'seated',
      });
    } else {
      setPendingInvite(invite);
    }
  }, [settings, setSettings]);
  const [pendingInvite, setPendingInvite] = useState<InvitePayload | null>(null);
  const [daily, setDaily] = useState(dailyFromUrl);
  const [feedbackPage, setFeedbackPage] = useState(() => pageFlag('feedback'));
  const [helpPage, setHelpPage] = useState(() => pageFlag('help'));

  // The help page (`?help`): how the cardroom works, in plain words. Linked from the home screen and Settings → Save.
  if (helpPage) {
    return (
      <ErrorBoundary surface={{ title: 'Help', actionLabel: 'back to the table', onAction: () => leavePage(setHelpPage) }}>
        <Suspense fallback={null}>
          <HelpPage onLeave={() => leavePage(setHelpPage)} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  // The playtest feedback page (`?feedback`), for whoever runs the deployment.
  if (feedbackPage) {
    return (
      <ErrorBoundary surface={{ title: 'Feedback', actionLabel: 'back to the table', onAction: () => leavePage(setFeedbackPage) }}>
        <Suspense fallback={null}>
          <FeedbackAdmin onLeave={() => leavePage(setFeedbackPage)} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (daily && pendingInvite === null) {
    return (
      <ErrorBoundary
        surface={{ title: 'Daily board', actionLabel: 'back to the table', onAction: () => leaveDaily(setDaily) }}
      >
        <Suspense fallback={null}>
          <DailyApp onLeave={() => leaveDaily(setDaily)} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (pendingInvite !== null) {
    const enter = (role: 'seated' | 'spectator', remoteName?: string) => {
      setPendingInvite(null);
      setSettings({
        ...withGameSwitch(settings, pendingInvite.gameId as GameId),
        mode: 'remote',
        remoteUrl: pendingInvite.wsUrl,
        remoteRole: role,
        ...(remoteName !== undefined ? { remoteName: remoteName.trim().slice(0, 64) } : {}),
      });
    };
    return (
      <Suspense fallback={null}>
      <JoinCard
        gameId={pendingInvite.gameId as GameId}
        {...(pendingInvite.from !== undefined ? { from: pendingInvite.from } : {})}
        name={settings.remoteName}
        onJoin={(name) => enter('seated', name)}
        onWatch={() => enter('spectator')}
        onDecline={() => setPendingInvite(null)}
      />
      </Suspense>
    );
  }

  // Remote mode without a room has nothing to connect to (it used to show
  // "This table isn't reachable" forever): stay on the local table until a
  // room is set — by an invite, Play online, or the Network tab.
  if (settings.mode === 'remote' && settings.remoteUrl.trim() !== '') {
    return (
      <ErrorBoundary
        surface={{
          title: 'Remote play',
          actionLabel: 'back to local',
          onAction: () => setSettings({ ...settings, mode: 'local' }),
        }}
      >
      <Suspense fallback={null}>
        <RemoteApp
          settings={settings}
          onSwitchToLocal={() => setSettings({ ...settings, mode: 'local' })}
          onLeaveRoom={() => setSettings({ ...settings, mode: 'local', remoteUrl: '' })}
          onChangeRoom={(wsUrl) => setSettings({ ...settings, remoteUrl: wsUrl, remoteRole: 'seated' })}
          onChangeSettings={setSettings}
        />
      </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <LocalApp
      settingsResult={settingsResult}
      {...(inviteInvalid ? { onDismissInvalidInvite: () => setInviteInvalid(false) } : {})}
    />
  );
}

interface LocalAppProps {
  readonly settingsResult: ReturnType<typeof useSettings>;
  /** Present while the "invalid invite link" banner should show (E11). */
  readonly onDismissInvalidInvite?: () => void;
}

function LocalApp({ settingsResult, onDismissInvalidInvite }: LocalAppProps) {
  const { settings, setSettings, initialGame, persistGame, clearGame } = settingsResult;
  const wide = useMediaQuery(WIDE_QUERY);
  const { density, confirm } = useTableHelp(settings, settings.gameId);

  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  // 3.1 redesign rivals: the same bots come back from visit to visit (saved in this browser).
  if (namesRef.current === null) namesRef.current = rivalNames();
  const botNames = namesRef.current;

  // Welcome modal — opens on mount unless a saved match with progress is
  // about to resume (E11: phone testers reload often, and the header's
  // "change game" reopens it). Closing it (X / Esc / picking the same game)
  // leaves any persisted match intact so they can continue.
  const [welcomeOpen, setWelcomeOpen] = useState(
    () =>
      !(
        initialGame !== null &&
        snapshotFits(sizedDef(settings, settings.gameId), initialGame) &&
        seedFromUrl() === null &&
        isMatchInProgress(initialGame.match, initialGame.hand)
      ),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  // "Full rules" on a game's intro: Settings opens on that game's rules (it
  // used to open on the Game tab of whatever game was at the table), and
  // closing it goes back to the intro the player came from.
  const [rulesFor, setRulesFor] = useState<GameId | null>(null);
  const [introGame, setIntroGame] = useState<GameId | null>(null);
  useEffect(() => {
    if (settingsOpen || rulesFor === null) return;
    setIntroGame(rulesFor);
    setRulesFor(null);
    setWelcomeOpen(true);
  }, [settingsOpen, rulesFor]);
  useEffect(() => {
    if (!welcomeOpen) setIntroGame(null);
  }, [welcomeOpen]);

  const gameId: GameId = settings.gameId;
  const def = sizedDef(settings, gameId);
  // The pack the labels print (Rook's colours and numbers), set before any card is drawn.
  setPack(def);
  // A table of five or six: the settings name four seats, and bots of the
  // game's recommended level take the chairs beyond them.
  const tableSeats = useMemo<SettingsSnapshot['seats']>(() => {
    const chairs = chairCount(def);
    if (chairs === 4) return settings.seats;
    const extra = Array.from({ length: chairs - 4 }, () => recommendedBot(def));
    return [...settings.seats, ...extra] as unknown as SettingsSnapshot['seats'];
  }, [settings.seats, def]);
  const tableNames = useMemo(() => namesForTable(botNames, chairCount(def)), [botNames, def]);

  // Map seat strategy to a display name. A single human gets "You" whatever
  // seat they occupy; bots get their Pynchon name. With hot-seat, multiple
  // seats are human — name them P1 / P2 / etc. Downstream components key the
  // viewer-emphasis styling off the literal name 'You'.
  // The Claude seat (a novelty, off by default): at Hearts, with one person playing and a
  // Worker to ask, Claude picks the cards of the opponent on the player's left.
  const claudeSeated =
    settings.claudeSeat === true &&
    seatsClaude(gameId) &&
    tableSeats[1] !== 'human' &&
    tableSeats.filter((s) => s === 'human').length === 1 &&
    settings.guide?.game !== gameId &&
    seedFromUrl() === null &&
    effectiveLobbyUrl(settings.lobbyUrl) !== '';
  const playerNames = useMemo<readonly [string, string, string, string]>(() => {
    const humanCount = tableSeats.filter((s) => s === 'human').length;
    let humanIdx = 0;
    return tableSeats.map((strategy, seat) => {
      if (strategy !== 'human') return claudeSeated && seat === 1 ? CLAUDE_NAME : tableNames[seat]!;
      humanIdx++;
      if (humanCount === 1) return 'You';
      return `P${humanIdx}`;
    }) as unknown as readonly [string, string, string, string];
  }, [tableSeats, tableNames, claudeSeated]);

  const onMatchChange = useCallback(
    (snap: MatchSnapshot) => {
      // A `?seed=` match is a diagnostic replay (E5): it must not overwrite
      // the player's saved match (R21).
      if (seedFromUrl() !== null) return;
      persistGame(snap);
    },
    [persistGame],
  );

  const observationMode = tableSeats.every((s) => s !== 'human');

  const { tournament, cumulativeHistory, runTournament, stopTournament, closeTournamentSummary } =
    useTournament({ def, gameId, seats: tableSeats });

  // useMatch is built before the regulars' hook, which needs its hand: the second opinion reaches it through a ref.
  const secondOpinionRef = useRef<ReturnType<typeof useRegulars>['secondOpinion'] | null>(null);
  const secondOpinion = useCallback((seat: SeatIndex, state: HandState, move: Move) => secondOpinionRef.current?.(seat, state, move) ?? null, []);

  const { seatSpeech, onBotMove: onAnyBotMove, say } = useSpeechBus({
    enabled: settings.showBotSpeech,
    seats: tableSeats,
    gameId,
  });
  // The Claude seat does not say a bot's stock lines: they are not its words.
  const onBotMove = useCallback<typeof onAnyBotMove>((event) => (claudeSeated && event.seat === 1 ? undefined : onAnyBotMove(event)), [claudeSeated, onAnyBotMove]);

  // Pause is observation-only — never gate the bot when any seat is human or
  // a tournament is running (the tournament loop bypasses useMatch).
  const effectivePaused =
    settings.paused && observationMode && tournament?.active !== true;

  // A bot that failed its turn played a safe card instead (E7): say so briefly.
  const [botNotice, setBotNotice] = useState<string | null>(null);
  const onBotError = useCallback(
    (info: { seat: SeatIndex; kind: 'threw' | 'stalled' }) => {
      setBotNotice(
        `${botNames[info.seat]}'s bot ${info.kind === 'threw' ? 'hit a problem' : 'stopped responding'} and played a safe move instead.`,
      );
    },
    [botNames],
  );
  useEffect(() => {
    if (botNotice === null) return;
    const t = window.setTimeout(() => setBotNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [botNotice]);

  // `?seed=N` (dev / e2e, E5): a reproducible match — every deal comes from a
  // stream seeded by N, and a saved match is not revived over it.
  const urlSeed = useMemo(() => seedFromUrl(), []);

  // A player knocked out of an elimination game can skip to the result (the
  // bots play the rest out at once). The request lasts for this match only.
  const [skipToResult, setSkipToResult] = useState(false);

  // Bridge: South-North play the system chosen in Settings (the Forcing 1♣
  // until one is chosen); East-West play Standard American. The bots bid it and the auction explains it.
  const bridgeSystem = settings.bridgeSystem ?? DEFAULT_BRIDGE_SYSTEM;
  // A pair of bots bids in the styles its regulars' names draw (bots/tableStyles.ts):
  // the opponents, at a table of one player. Not at a seeded table or in a
  // guided hand, where the regulars play even (see `seatNames` below).
  const styledTable = urlSeed === null && settings.guide?.game !== gameId;
  const agreements = useMemo<BiddingAgreements>(() => {
    const styles = styledTable && usesBiddingSystems(def) ? tableStyles(tableNames, (seat) => tableSeats[seat] !== 'human', def.partnerships) : undefined;
    return { systems: [bridgeSystem, 'sa'], ...(styles ? { styles } : {}) };
  }, [bridgeSystem, styledTable, def, tableNames, tableSeats]);
  // A regular in one of its worst games plays a level down (bots/form.ts): not the
  // player's partner, not their Coach, not the Claude seat, and not where the regulars play even.
  const offSeats = useMemo(() => {
    if (!styledTable) return undefined;
    const coach = coachName();
    const isBot = (seat: SeatIndex): boolean => tableSeats[seat] !== 'human';
    return tableNames.map((name, seat) => name !== coach && !(claudeSeated && seat === 1) && playsDown(gameId, tableNames, isBot, def.partnerships, seat as SeatIndex));
  }, [styledTable, tableNames, tableSeats, claudeSeated, gameId, def]);
  // The seat whose bid card is open (Bridge), or null.
  const [cardSeat, setCardSeat] = useState<SeatIndex | null>(null);

  const {
    match,
    hand,
    log,
    submit: submitMove,
    advance,
    reset,
    stepOnce,
    resetStats,
    consult,
    trickHoldActive,
    dealSeed,
    otherTablePending,
    takeBackKind,
    takeBacksLeft,
    takeBack,
  } = useMatch({
    def,
    seats: tableSeats,
    // One human against bots: 4 take-backs a hand on top of the misclick
    // window. Hot-seat tables keep the window only (no undoing a friend's turn).
    takeBack: tableSeats.filter((s) => s === 'human').length === 1 ? 'solo' : true,
    // Expert density: a shorter misclick window, so the bots answer sooner.
    ...(density === 'expert' ? { takeBackWindowMs: 500 } : {}),
    agreements,
    ...(urlSeed !== null ? { seed: urlSeed } : {}),
    // The regulars play with the temperament their names draw. Not at a seeded
    // table (the seed must replay the same game) nor in a guided hand (its
    // deal was chosen for what the even-tempered bots do with it).
    seatNames: styledTable ? tableNames : undefined,
    offSeats,
    secondOpinion,
    botSpeed: settings.botSpeed,
    // A board count (Duplicate Bridge (IMPs)) only takes one of its own presets: a
    // points target carried over from another game (or the old IMP target)
    // would otherwise mean a 100-board match.
    ...(settings.targetScore !== undefined &&
    (def.matchLength !== 'hands' || def.targetScorePresets.includes(settings.targetScore))
      ? { targetScore: settings.targetScore }
      : {}),
    ...(settings.houseRules?.[def.id] !== undefined ? { houseRules: settings.houseRules[def.id] } : {}),
    // A staged co-operative game picks up at the table's stage; a guided hand is always the first.
    ...(def.coop?.stages && settings.guide?.game !== gameId ? { startStage: stagePlace(settings, gameId).at } : {}),
    pauseOnHandEnd: true,
    // Bots also wait while the welcome modal is up: otherwise they played the
    // opening cards behind it, and a first-time visitor who picked a game was
    // warned that "your current match will be discarded" (2026-12-04).
    paused: effectivePaused || welcomeOpen,
    fastForward: skipToResult,
    ...(initialGame && snapshotFits(def, initialGame) && urlSeed === null
      ? { snapshot: initialGame }
      : {}),
    onChange: onMatchChange,
    // No bot chatter or speech while the rest is played out at once.
    ...(skipToResult ? {} : { onBotMove }),
    onBotError: onBotError,
  });

  const humansOut = !observationMode && match.winners === null && humansAllOut(hand, tableSeats);
  useEffect(() => {
    if (!humansOut && skipToResult) setSkipToResult(false);
  }, [humansOut, skipToResult]);

  const togglePause = useCallback(() => {
    setSettings({ ...settings, paused: !settings.paused });
  }, [settings, setSettings]);

  // The score after each finished hand, for the column's score line.
  const history = useMemo(() => log.map((e) => e.cumulativeScores), [log]);

  // Reset cumulative stats when the seat-strategy combo changes — the panel
  // accumulates across hands of a single strategy lineup (V3 parity). Game
  // change is already handled by useMatch's def-change effect (resets log).
  const prevSeatsRef = useRef<readonly string[]>(settings.seats);
  useEffect(() => {
    const prev = prevSeatsRef.current;
    const next = settings.seats;
    if (prev.length === next.length && prev.every((v, i) => v === next[i])) return;
    prevSeatsRef.current = next;
    resetStats();
  }, [settings.seats, resetStats]);

  // ─── Hot-seat: viewerSeat + handoff overlay ─────────────────────────────
  // The decision logic lives in `data/handoff.ts` as a pure function so it
  // can be unit-tested. This component only owns the React state.
  const activeHumanSeat = useMemo<SeatIndex | null>(
    () => activeHumanSeatOf(hand, tableSeats),
    [hand, tableSeats],
  );

  // viewerSeat is the seat whose perspective the table renders from. Never
  // initialize it onto a bot's seat — that seat's hand renders face-up in the
  // HandFan and the table draws from its perspective. A single human views from
  // their OWN seat (which may not be seat 0, since any seat can be 'human'); in
  // hot-seat (2+ humans) start on the FIRST human seat so no bot hand is shown
  // before the handoff state machine (decideHandoff) rotates to the active
  // human. All-bot observation has nothing to hide, so it keeps seat 0. This
  // covers both fresh load and resume-from-localStorage, since it keys off the
  // seat layout, not the revived hand.
  const [viewerSeat, setViewerSeat] = useState<SeatIndex>(() =>
    initialViewerSeat(tableSeats),
  );
  const [handoffTarget, setHandoffTarget] = useState<SeatIndex | null>(null);

  useEffect(() => {
    // A pending handoff can go stale: Settings is reachable over the overlay
    // (the `,` shortcut), so the target seat may have been switched to a bot.
    // Following through would park the viewer on the bot's seat and render
    // its hand face-up — cancel the handoff instead.
    if (handoffTarget !== null && tableSeats[handoffTarget] !== 'human') {
      setHandoffTarget(null);
      return;
    }
    const decision = decideHandoff({
      activeHuman: activeHumanSeat,
      viewer: viewerSeat,
      handoffTarget,
      seats: tableSeats,
    });
    if (decision.viewer !== null) setViewerSeat(decision.viewer);
    if (decision.handoffTarget !== undefined && decision.handoffTarget !== null) {
      setHandoffTarget(decision.handoffTarget);
    }
  }, [activeHumanSeat, viewerSeat, handoffTarget, tableSeats]);

  // ─── Phase-action callbacks ─────────────────────────────────────────────
  // The guided hand says what each part of a hand is for until the player's
  // first move in it (`null`: no move yet in the lesson, so the game's aim too).
  // A phone has room for one thing at a time: the aim alone before the first
  // move ('aim' once it is made), then what this part of the hand is for.
  const [lessonMoved, setLessonMoved] = useState<string | null>(null);
  const lessonBrief = useMediaQuery('(max-width: 639.98px), (max-height: 519.98px)');
  const submit = (move: Move): boolean => {
    setLessonMoved(lessonBrief && lessonMoved === null ? 'aim' : `${hand.handNumber}:${hand.phase.kind}`);
    return submitMove(move);
  };
  const handleHumanPlay = (card: Card, named?: Suit) => {
    if (hand.phase.kind !== 'playing') return;
    const cp = hand.phase.currentPlayer;
    // Bridge: the declarer also plays the dummy's turns. The move is recorded
    // for the seat on turn (the card source); only its controller may submit it.
    // Ask the def (as useMatch and the server do), never `contract.dummy`:
    // Five Hundred's contract names the partner as dummy with `noDummy`, and
    // reading it here locked the human out whenever their partner declared.
    const controller = def.controllerForSeat ? def.controllerForSeat(hand, cp) : cp;
    if (controller !== viewerSeat) return;
    submit({ kind: 'play', seat: cp, card, ...(named ? { named } : {}) });
  };
  const handleHumanBid = (bid: number, blind?: 'declare' | 'look') => {
    if (hand.phase.kind !== 'bidding') return;
    if (hand.phase.bidder !== viewerSeat) return;
    submit({ kind: 'bid', seat: viewerSeat, bid, ...(blind ? { blind } : {}) } as Move);
  };
  const handleHumanCall = (call: Call) => {
    if (hand.phase.kind !== 'auction') return;
    if (hand.phase.toCall !== viewerSeat) return;
    submit({ kind: 'call', seat: viewerSeat, call });
  };
  const handleHumanTrumpCall = (call: TrumpCall) => {
    if (hand.phase.kind !== 'trumpSelection') return;
    if (hand.phase.toAct !== viewerSeat) return;
    submit({ kind: 'trumpCall', seat: viewerSeat, call });
  };
  const handleHumanClaim = (claim: Claim) => {
    if (hand.phase.kind !== 'briefing' || hand.phase.toAct !== viewerSeat) return;
    submit({ kind: 'claim', seat: viewerSeat, ...claim });
  };
  const handleHumanSignal = (card: Card | null) => {
    const onTurn = hand.phase.kind === 'briefing' ? hand.phase.toAct : hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null;
    if (onTurn !== viewerSeat) return;
    submit({ kind: 'signal', seat: viewerSeat, card });
  };
  // Under the Rose: name another seat's sealed bid before leading. The engine checks the rest.
  const handleHumanChallenge = (target: SeatIndex, bid: number) => {
    if (hand.phase.kind !== 'playing' || hand.phase.currentPlayer !== viewerSeat) return;
    submit({ kind: 'challenge', seat: viewerSeat, target, bid });
  };
  const handleHumanPass = (cards: readonly Card[], premium?: Premium) => {
    if (hand.phase.kind !== 'passing') return;
    if (hand.phase.pass.selections[viewerSeat] !== null) return;
    submit({ kind: 'passSelect', seat: viewerSeat, cards, ...(premium ? { premium } : {}) });
  };

  useKeyboardShortcuts({ settingsOpen, welcomeOpen, setSettingsOpen, setWelcomeOpen });

  // ─── Derived UI state ───────────────────────────────────────────────────
  const lastTrick: CompletedTrick | null =
    hand.completedTricks.length > 0 ? hand.completedTricks.at(-1)! : null;

  // ─── Replay recording ────────────────────────────────────────────────────
  const replay = useReplayRecorder(hand);
  const [replayOpen, setReplayOpen] = useState(false);

  // ─── ARIA live announcer ────────────────────────────────────────────────
  const announcement = useTrickAnnouncer(hand, playerNames);

  const tricksWon = tricksWonBySeat(hand);
  const handCounts = handCountsBySeat(hand);
  const bids = hand.bids;

  // useMatch.advance() (fired by the summary's Continue) is what finalizes the
  // hand into the match — committing the post-hand cumulative totals, the Spades
  // sandbag penalty, and any match winner. Until then `match` still reflects the
  // state BEFORE this hand. Project the finalized match now so the hand-summary
  // modal shows post-hand totals and the correct game-over state instead of a
  // stale pre-hand snapshot. finalizeHand is pure, so this never mutates `match`;
  // Continue still runs the real advance() against the hook's own state.
  const finalizedMatch = useMemo(
    () => (hand.phase.kind === 'scoring' ? finalizeHand(def, hand, match) : match),
    [def, hand, match],
  );
  const gameOver = finalizedMatch.winners !== null && finalizedMatch.winners.length > 0;
  // "New to this game?" is a first-run prompt, so it leaves by itself: a player who has
  // played a trick without answering keeps the table as it is (Settings → Visual changes it).
  const firstTrickDone = hand.completedTricks.length > 0;
  useEffect(() => {
    if (density === null && firstTrickDone && tableSeats.includes('human')) setSettings(withDensity(settings, gameId, 'play'));
  }, [density, firstTrickDone, tableSeats, settings, gameId, setSettings]);
  // The playtest thumbs on the summary: only with a Worker to send to, and
  // only when someone played (a bots-only table has no one to ask).
  const feedbackTo = observationMode ? null : feedbackEndpoint(effectiveLobbyUrl(settings.lobbyUrl));
  // Defer the hand summary until the trick-hold completes — otherwise the
  // last trick's 4 cards get covered by the modal before the player sees them.
  // While skipping to the result, only the final hand's summary is shown.
  // Fetch the hand-summary chunk while the hand is being played, so the first
  // summary of a session opens without waiting on the network.
  useEffect(() => {
    void loadHandSummary().catch(() => undefined);
  }, []);
  // A cleared stage opens the next one for good, the moment it is cleared (not at Continue:
  // the next match must already find it). Not in a guided hand or at a table of bots.
  const stageCleared = hand.phase.kind === 'scoring' && hand.coop?.result === 'won' && settings.guide?.game !== gameId && !observationMode ? (hand.coop.stage ?? null) : null;
  const stageCount = def.coop?.stages?.count;
  useEffect(() => {
    if (stageCleared === null || stageCount === undefined) return;
    const next = withStageCleared(settings, gameId, stageCleared, stageCount);
    if (next !== settings) setSettings(next);
  }, [stageCleared, stageCount, settings, gameId, setSettings]);
  const showSummary =
    hand.phase.kind === 'scoring' && !welcomeOpen && !settingsOpen && !trickHoldActive &&
    (!skipToResult || gameOver) &&
    // Duplicate Bridge (IMPs): the board's IMPs wait for the other table's result.
    !otherTablePending;
  const showHandoff = handoffTarget !== null;

  const humanIsActive =
    activeHumanSeat !== null && activeHumanSeat === viewerSeat && !showHandoff;
  const humanIsBidding =
    humanIsActive && hand.phase.kind === 'bidding' && hand.phase.bidder === viewerSeat;
  // The bid / call / trump pickers: the decision tray (3.1 redesign step 3), in the
  // middle of the felt on a wide screen, directly above the hand below lg.
  const phasePickersEl = (): ReactElement => (
    <PhasePickers
      def={def}
      confirm={confirm}
      hand={hand}
      viewerSeat={viewerSeat}
      playerNames={playerNames}
      bidding={humanIsBidding}
      calling={humanIsAuctioning}
      trumpCalling={humanIsTrumpCalling}
      onBid={handleHumanBid}
      onCall={handleHumanCall}
      onTrumpCall={handleHumanTrumpCall}
      agreements={agreements}
      {...(def.coop ? { briefing: { live: humanIsActive && hand.phase.kind === 'briefing' && hand.phase.toAct === viewerSeat, onClaim: handleHumanClaim, onSignal: handleHumanSignal } } : {})}
      {...(humanMayCall ? { challenge: { onChallenge: handleHumanChallenge } } : {})}
    />
  );
  // Start (or restart) a game from the home screen. `density` is set when
  // the player chose "Learn" on the game's tile.
  // Deal the match again after a settings change this render made (a match
  // length picked on the intro): `reset` reads the target it was rendered with.
  const [redeal, setRedeal] = useState(false);
  useEffect(() => {
    if (!redeal) return;
    setRedeal(false);
    reset();
  }, [redeal, reset]);

  // ─── The guided hand (4.0) ───────────────────────────────────────────────
  // (`submit`, above the handlers, notes the player's first move of a lesson.)
  // A lesson is for one player at their own table. It deals the game's
  // lesson hand (data/lessonDeals.ts) once the settings have landed.
  const guiding = settings.guide?.game === gameId && tableSeats.filter((s) => s === 'human').length === 1;
  // Claude-powered regulars (hooks/useRegulars.ts): off unless the player turned them on,
  // and only where one person plays an ordinary match (not a lesson, not a seeded replay).
  const finished = { gameId, def, playerNames, seats: tableSeats, scores: finalizedMatch.cumulativeScores, winners: finalizedMatch.winners };
  const regulars = useRegulars({
    enabled: settings.regulars === true && !guiding && urlSeed === null && !def.coop && tableSeats.filter((s) => s === 'human').length === 1,
    claudeSeat: claudeSeated ? 1 : null,
    lobby: effectiveLobbyUrl(settings.lobbyUrl),
    def,
    gameId,
    hand,
    log,
    dealSeed,
    gameOver,
    scores: finalizedMatch.cumulativeScores,
    winners: finalizedMatch.winners,
    target: finalizedMatch.targetScore,
    playerNames,
    seats: tableSeats,
    viewerSeat,
    recordWith: (name) => recordWith(finished, name),
    say,
  });
  secondOpinionRef.current = regulars.secondOpinion;
  // The seed of a lesson deal waiting to be dealt (0: any deal).
  const [lessonDeal, setLessonDeal] = useState<number | null>(null);
  useEffect(() => {
    if (lessonDeal === null) return;
    setLessonDeal(null);
    reset(lessonDeal !== 0 ? { dealSeed: lessonDeal } : undefined);
  }, [lessonDeal, reset]);
  const [coachCard, setCoachCard] = useState<string | null>(null);
  const startLesson = (id: GameId, base: SettingsSnapshot = settings, fresh = true): void => {
    void loadCoach().then((m) => {
      setSettings(m.withLesson(base, id));
      setLessonMoved(null);
      if (!fresh) return;
      clearGame();
      setLessonDeal(m.LESSON_DEALS[id].deal);
    });
  };
  const endLesson = (left = 0): void => {
    const { guide, ...rest } = settings;
    setSettings(guide && left > 0 ? { ...rest, guide: { game: guide.game, left } } : rest);
  };

  const beginGame = (id: GameId, density?: Density, length?: number, players?: number, stage?: number) => {
    // A table size picked on the intro: the game is dealt again at that size.
    const resized = players !== undefined && players !== (sizedDef(settings, id).seatCount ?? 4);
    const switchingGames = id !== gameId || resized;
    const inProgress = isMatchInProgress(match, hand);
    // A length picked on the intro (Oh Hell, Wizard) is the match's target.
    const settings0 = settings;
    const lengthDef = atSeats(GAME_CATALOG[id].def, players ?? settings0.tableSize?.[id]);
    const atSize0 = resized ? withTableSize(settings0, id, players) : settings0;
    // A stage picked on the intro (The Muted Horn's lot) starts the match there: dealt again, like a new length.
    const newStage = stage !== undefined && stage !== stagePlace(settings0, id).at;
    const atStage = newStage ? withStageAt(atSize0, id, stage) : atSize0;
    const newLength = (length !== undefined && length !== (atSize0.targetScore ?? lengthDef.defaultTargetScore)) || newStage;
    const atSize = atStage;
    const { targetScore: _oldTarget, ...unsized } = atSize;
    const sized = length === undefined || length === (atSize.targetScore ?? lengthDef.defaultTargetScore) ? atSize : length === lengthDef.defaultTargetScore ? unsized : { ...atSize, targetScore: length };
    const base = density ? withDensity(sized, id, density) : sized;
    if (density === 'learn') {
      // "Guided hand" on the intro: a fresh match on the lesson's deal.
      startLesson(id, switchingGames ? withGameSwitch(base, id) : base);
      setWelcomeOpen(false);
      return;
    }
    if (switchingGames) {
      // Different game: setSettings triggers useMatch's def-change
      // effect which deals a fresh match. Clear the persisted
      // snapshot for the old game so a refresh can't revive it.
      // withGameSwitch also upgrades bot seats to the new game's
      // recommended engine (Bridge → Strategist double-dummy play).
      setSettings(withGameSwitch(base, id));
      clearGame();
    } else {
      if (density || newLength) setSettings(base);
      // A new length on the game already loaded: deal the match again at that
      // length, once the setting has landed (reset reads it on the next render).
      if (newLength && !inProgress) {
        clearGame();
        setRedeal(true);
      }
      // "Learn" on the game already in progress switches the table to Learn
      // mode and keeps the match; only Begin/Restart discards it.
      if (inProgress && !density) {
        // Same game, explicit restart (the CTA was labeled "Restart …"
        // and the in-progress caution was shown). Discard + re-deal.
        clearGame();
        if (newLength) setRedeal(true);
        else reset();
      }
    }
    // Same game, no progress yet → splash dismissal only. Keep the
    // hand that was already dealt at mount.
    setWelcomeOpen(false);
  };

  const seatCardCtx = {
    viewerSeat,
    playerNames,
    isBot: (seat: SeatIndex) => tableSeats[seat] !== 'human',
    agreements,
    partnerships: def.partnerships,
  };
  const humanIsAuctioning =
    humanIsActive && hand.phase.kind === 'auction' && hand.phase.toCall === viewerSeat;
  const humanIsTrumpCalling =
    humanIsActive && hand.phase.kind === 'trumpSelection' && hand.phase.toAct === viewerSeat;
  const humanIsPassing =
    humanIsActive &&
    hand.phase.kind === 'passing' &&
    hand.phase.pass.selections[viewerSeat] === null;
  // Bridge: the viewer is "playing" when it's their own seat's turn OR (they are
  // the declarer and it is the dummy's turn). humanIsActive already encodes the
  // controller mapping (activeHumanSeatOf), so this holds for declarer-plays-dummy.
  const humanIsPlaying = humanIsActive && hand.phase.kind === 'playing';
  // The decision tray: on the felt at lg and above, above the hand below it.
  // A co-operative briefing is on the felt for everyone while it lasts: the lot, and the orders still open.
  // About to lead where a sealed bid may be called first (Under the Rose): the offer stands where the trick will be.
  const humanMayCall = humanIsPlaying && !showSummary && !trickHoldActive && challengeOpen(def, hand, viewerSeat) !== null;
  const deciding = humanIsAuctioning || humanIsBidding || humanIsTrumpCalling || humanMayCall || (hand.phase.kind === 'briefing' && !showHandoff);

  // The first-run question: a row over the table on a phone or an upright tablet, in the header's row on the wide table (Header).
  const newToGame =
    density === null && !welcomeOpen && tableSeats.includes('human') ? (
      <NewToGame
        gameName={def.name}
        onAnswer={(isNew) => {
          // New to it: the coach takes the first hand (dealt afresh unless one is already under way).
          if (isNew && tableSeats.filter((s) => s === 'human').length === 1) startLesson(gameId, settings, !isMatchInProgress(match, hand) && hand.completedTricks.length === 0);
          else setSettings(withDensity(settings, gameId, isNew ? 'learn' : 'play'));
        }}
      />
    ) : null;
  return (
    <AppShell
      announcement={announcement}
      header={
        <Header
          gameName={def.name}
          notice={newToGame}
          sheet={[
            ['Sheet', `${handNoun(def) === 'board' ? 'Board' : 'Hand'} ${hand.handNumber}${def.matchLength === 'hands' ? ` of ${match.targetScore}` : ''}`],
            ...(def.matchLength !== 'hands' && match.targetScore > 0 && !def.coop ? [['Target', `${match.targetScore}${def.lowScoreWins ? ', low wins' : ''}`] as const] : []),
            ['Dealt by', playerNames[hand.dealer]],
          ]}
        >
          <HeaderButton onClick={() => setWelcomeOpen(true)} short="Games" keys="?">Change game</HeaderButton>
          <HeaderButton onClick={() => setSettingsOpen(true)} keys=",">Settings</HeaderButton>
        </Header>
      }
      banners={
        <>
          {onDismissInvalidInvite && (
            // Fixed above the modal layer: the Welcome splash may be open under it.
            <div
              role="alert"
              className="fixed inset-x-4 top-4 z-[60] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-sm px-4 py-2 text-sm"
              style={{ background: 'var(--t-modal-bg)', border: '1px solid var(--t-gold)', color: 'var(--t-text)' }}
            >
              <span>That invite link is invalid or incomplete. Ask for a fresh link, or start a table here.</span>
              <button
                type="button"
                onClick={onDismissInvalidInvite}
                className="t-hover-text min-h-11 shrink-0 px-2 text-xs uppercase tracking-widest"
                style={{ color: 'var(--t-gold)' }}
              >
                dismiss
              </button>
            </div>
          )}
          {botNotice !== null && <Notice tone="gold">{botNotice}</Notice>}
          {newToGame}
          {guiding && !welcomeOpen && hand.phase.kind !== 'scoring' && lessonMoved !== `${hand.handNumber}:${hand.phase.kind}` && (
            <Suspense fallback={null}>
              <LessonBanner gameId={gameId} hand={hand} opening={lessonMoved === null} brief={lessonBrief} />
            </Suspense>
          )}
          {humansOut && !skipToResult && hand.phase.kind !== 'scoring' && (
            <Notice tone="gold">
              <span>
                {tableSeats.filter((s) => s === 'human').length > 1 ? 'Every human player is' : "You're"} out
                of this game. Watch the rest, or skip to the result.
              </span>
              <button
                type="button"
                onClick={() => setSkipToResult(true)}
                className="t-hover-text min-h-11 px-2 text-xs uppercase tracking-widest"
                style={{ color: 'var(--t-gold)' }}
              >
                skip to result
              </button>
            </Notice>
          )}
        </>
      }
    >
      {/*
        3.1 redesign layout (TableLayout): the felt, then the decision tray (bid / call /
        trump pickers, the pass picker) directly above the hand; the log column
        beside it on a wide screen, a bottom sheet below lg.
      */}
      <TableLayout
        table={
          <Table
            hand={hand}
            gameId={gameId}
            def={def}
            playerNames={playerNames}
            scores={match.cumulativeScores as readonly [number, number, number, number]}
            target={match.targetScore}
            rivalRecord={(seat) => (tableSeats[seat] !== 'human' ? rivalryWords(playerNames[seat] ?? '', recordAgainst(playerNames[seat] ?? '', gameId)) : null)}
            tricksWon={tricksWon}
            handCounts={handCounts}
            lastTrick={lastTrick}
            resolvedTrick={trickHoldActive ? lastTrick : null}
            trickHoldActive={trickHoldActive}
            dealer={hand.dealer}
            bids={bids}
            viewerSeat={viewerSeat}
            seats={tableSeats}
            showAllHands={settings.showAllHands}
            seatSpeech={seatSpeech}
            dummyPlay={{ def, enabled: !showSummary && !trickHoldActive, onPlay: handleHumanPlay, peek: true }}
            {...(deciding && wide ? { decision: phasePickersEl() } : {})}
            density={density ?? 'play'}
            aids={showsAids(density)}
            turnTick={settings.sound === true && tableSeats[viewerSeat] === 'human'}
            {...(usesBiddingSystems(def) ? { bidCards: { label: (s: SeatIndex) => seatCardLabel(seatCardCtx, s), open: setCardSeat } } : {})}
          />
        }
        dock={
          <>
            <ActionDock
              slip={<TakeBackButton kind={takeBackKind} left={takeBacksLeft} onTakeBack={takeBack} />}
              def={def}
              hand={hand}
              viewerSeat={viewerSeat}
              playerNames={playerNames}
              passing={humanIsPassing}
              onPass={handleHumanPass}
              canPlay={humanIsPlaying && !showSummary && !trickHoldActive}
              onPlay={handleHumanPlay}
              {...(def.coop ? { onSignal: handleHumanSignal } : {})}
              {...(deciding && !wide ? { controls: phasePickersEl() } : {})}
              handInTray={deciding && wide}
              confirm={confirm}
              hint={density === 'expert' ? null : dimReason(def, hand, viewerSeat)}
              {...(guiding
                ? {
                    suggest: coachCard,
                    coach: (
                      <Suspense fallback={null}>
                        <Coach
                          def={def}
                          gameId={gameId}
                          hand={hand}
                          viewerSeat={viewerSeat}
                          dealSeed={dealSeed}
                          playerNames={playerNames}
                          live={!showSummary && !trickHoldActive && !welcomeOpen && !settingsOpen && !showHandoff && hand.phase.kind !== 'scoring'}
                          agreements={agreements}
                          consult={consult}
                          onMove={submit}
                          onSuggest={setCoachCard}
                          onEnd={() => endLesson()}
                        />
                      </Suspense>
                    ),
                  }
                : {})}
            />
          </>
        }
        {...(log.length > 0
          ? {
              data: (
                <Suspense fallback={null}>
                  <DataPanels
                    def={def}
                    viewerSeat={viewerSeat}
                    playerNames={playerNames}
                    history={history}
                    stats={{ handHistory: log, strategies: tableSeats, lowScoreWins: def.lowScoreWins, onReset: resetStats, seats: playingSeats(def), sides: def.partnerships, viewerSeat }}
                  />
                </Suspense>
              ),
            }
          : {})}
        log={
          <>
          {observationMode && (
            <Suspense fallback={null}>
            <ObservationPanel
              paused={settings.paused}
              onTogglePause={togglePause}
              onStep={stepOnce}
              tournament={
                tournament?.active === true
                  ? {
                      active: true,
                      completed: tournament.completed,
                      target: tournament.target,
                      etaSeconds: estimateEta(
                        tournament.startedAt,
                        tournament.completed,
                        tournament.target,
                      ),
                    }
                  : { active: false }
              }
              onRun={runTournament}
              onStop={stopTournament}
            />
            </Suspense>
          )}
          <Sidebar
            def={def}
            gameId={gameId}
            hand={hand}
            match={match}
            playerNames={playerNames}
            viewerSeat={viewerSeat}
            className="space-y-3"
            agreements={agreements}
            aids={showsAids(density)}
          />
          {settings.showBotReasoning && (
            <Suspense fallback={null}>
              <StrategistReasoningPeek hand={hand} seats={tableSeats} playerNames={playerNames} />
            </Suspense>
          )}
          </>
        }
      />

      {welcomeOpen && (
        <WelcomeModal
          {...(introGame !== null ? { initialGameId: introGame } : {})}
          currentGameId={gameId}
          matchInProgress={isMatchInProgress(match, hand)}
          onBegin={(id, length, players, stage) => beginGame(id, undefined, length, players, stage)}
          {...(settings.stages ? { stages: settings.stages } : {})}
          {...(settings.tableSize ? { tableSize: settings.tableSize } : {})}
          {...(settings.houseRules ? { houseRules: settings.houseRules } : {})}
          onChangeHouseRules={(id, rules) => setSettings({ ...settings, houseRules: { ...settings.houseRules, [id]: rules } })}
          onLearn={(id) => beginGame(id, 'learn')}
          {...(isMatchInProgress(match, hand)
            ? {
                resume: {
                  title: `Continue ${def.name}`,
                  detail: resumeDetail(def, hand.handNumber, match.cumulativeScores, tableSeats),
                  onContinue: () => setWelcomeOpen(false),
                },
              }
            : {})}
          onOpenRules={(id) => {
            setRulesFor(id);
            setWelcomeOpen(false);
            setSettingsOpen(true);
          }}
          onClose={() => setWelcomeOpen(false)}
          {...(effectiveLobbyUrl(settings.lobbyUrl) !== ''
            ? {
                remoteName: settings.remoteName,
                onChangeRemoteName: (remoteName: string) => setSettings({ ...settings, remoteName }),
                onPlayOnline: async (id: GameId, friends: number, players?: number) => {
                  const tableDef = atSeats(GAME_CATALOG[id].def, players ?? settings.tableSize?.[id]);
                  const seats = tableDef.seatCount !== (GAME_CATALOG[id].def.seatCount ?? 4) ? tableDef.seatCount : undefined;
                  // lobby.ts stays in its lazy chunk: only this click needs it.
                  const { createRemoteMatch } = await import('./data/lobby.js');
                  const { wsUrl } = await createRemoteMatch(
                    effectiveLobbyUrl(settings.lobbyUrl),
                    id,
                    Math.max(0, playingSeats(tableDef).length - 1 - friends),
                    fetch,
                    seats,
                    // The table plays this player's house rules for the game (Settings → Game), and says so to every seat.
                    encodeHouseRules(tableDef, settings.houseRules?.[id]),
                  );
                  setSettings({ ...withGameSwitch(settings, id), mode: 'remote', remoteUrl: wsUrl, remoteRole: 'seated' });
                },
              }
            : {})}
        />
      )}

      {cardSeat !== null && usesBiddingSystems(def) && (
        <Suspense fallback={null}>
          <BidCardModal subject={seatCardSubject(seatCardCtx, cardSeat)} onClose={() => setCardSeat(null)} />
        </Suspense>
      )}

      {settingsOpen && (
        <ErrorBoundary
          surface={{ title: 'Settings', actionLabel: 'close', onAction: () => setSettingsOpen(false) }}
        >
        <Suspense fallback={null}>
          <SettingsModal
            settings={settings}
            onChange={setSettings}
            onClose={() => setSettingsOpen(false)}
            {...(rulesFor !== null ? { rulesFor } : {})}
            diagnostics={() =>
              formatDiagnostics({
                mode: 'local',
                game: gameId,
                seats: tableSeats.join(','),
                hand: match.handNumber,
                dealer: `seat ${hand.dealer + 1}`,
                phase: hand.phase.kind,
                'deal seed': dealSeed,
                'match seed': urlSeed,
                'bridge play': bridgeEngineSummary(),
                scores: match.cumulativeScores.join(','),
                target: match.targetScore,
              })
            }
          />
        </Suspense>
        </ErrorBoundary>
      )}

      {showHandoff && handoffTarget !== null && (
        // Until the screen arrives the table stays covered: the next player's cards are not for this one.
        <Suspense fallback={<div className="fixed inset-0 z-50" style={{ background: 'var(--t-bg)' }} />}>
        <HandoffOverlay
          toName={playerNames[handoffTarget]}
          {...(phaseSubtitle(hand) ? { subtitle: phaseSubtitle(hand)! } : {})}
          onContinue={() => {
            setViewerSeat(handoffTarget);
            setHandoffTarget(null);
          }}
        />
        </Suspense>
      )}

      {tournament?.active === false && (
        <Suspense fallback={null}>
          <TournamentSummary
            thisRun={tournament.thisRun}
            cumulative={cumulativeHistory[tournament.key] ?? []}
            playerNames={playerNames}
            lowScoreWins={def.lowScoreWins}
            seats={playingSeats(def)}
            onClose={closeTournamentSummary}
            onRunAgain={() => {
              const last = tournament.thisRun.length;
              closeTournamentSummary();
              runTournament(last);
            }}
          />
        </Suspense>
      )}

      {showSummary && hand.phase.kind === 'scoring' && !tournament && !replayOpen && (
        <Suspense fallback={null}>
        <HandSummaryModal
          gameId={gameId}
          def={def}
          result={hand.phase.result}
          match={finalizedMatch}
          playerNames={playerNames}
          gameOver={gameOver}
          winnerSeats={finalizedMatch.winners}
          hand={hand}
          viewerSeat={viewerSeat}
          boards={[...log, { ...hand, breakdown: hand.phase.result.breakdown }]}
          lesson={guiding}
          sound={settings.sound === true}
          record={gameOver && !observationMode && !def.coop && tableSeats.filter((s) => s === 'human').length === 1 ? recordWords(matchRecord(ownRecord(gameId), finalizedMatch.winners?.includes(viewerSeat) === true)) : null}
          rivalry={gameOver && !observationMode && !def.coop ? rivalryMoment({ gameId, def, playerNames, seats: tableSeats, scores: finalizedMatch.cumulativeScores, winners: finalizedMatch.winners }) : null}
          lastWord={gameOver ? regulars.lastWord : null}
          {...(feedbackTo !== null && hand.phase.kind === 'scoring'
            ? {
                feedback: {
                  endpoint: feedbackTo,
                  context: {
                    kind: gameOver ? 'match' : 'hand',
                    game: gameId,
                    mode: 'local',
                    seats: [...settings.seats],
                    options: {
                      target: finalizedMatch.targetScore,
                      ...(usesBiddingSystems(def) ? { system: bridgeSystem } : {}),
                    },
                    seat: viewerSeat,
                    hand: finalizedMatch.handNumber,
                    handScores: [...hand.phase.result.handScores],
                    scores: [...finalizedMatch.cumulativeScores],
                    ...(settings.remoteName.trim() !== '' ? { name: settings.remoteName } : {}),
                  },
                },
              }
            : {})}
          {...(replay.snapshots.length > 1 ? { onReplay: () => setReplayOpen(true) } : {})}
          onContinue={() => {
            if (guiding) endLesson((settings.guide?.left ?? 1) - 1);
            if (gameOver) {
              if (!observationMode && !def.coop) {
                recordMatch({
                  gameId,
                  def,
                  playerNames,
                  seats: tableSeats,
                  scores: finalizedMatch.cumulativeScores,
                  winners: finalizedMatch.winners,
                });
              }
              clearGame();
              reset();
            } else {
              advance();
            }
          }}
        />
        </Suspense>
      )}

      {replayOpen && (
        <Suspense fallback={null}>
          <ReplayViewer
            snapshots={replay.snapshots}
            playerNames={playerNames}
            onClose={() => setReplayOpen(false)}
            viewerSeat={viewerSeat}
            gameId={gameId}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** `?daily` in the page URL: open the daily Bridge board. */
/** Is `?<name>` on the page URL (`?daily`, `?feedback`)? */
function pageFlag(name: string): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).has(name);
}

const dailyFromUrl = (): boolean => pageFlag('daily');

/** Back to the ordinary table, with the page's `?…` taken off the address. */
function leavePage(setPage: (v: boolean) => void): void {
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  setPage(false);
}

const leaveDaily = leavePage;

/** `?seed=N` from the page URL: a non-negative 32-bit integer, else null. */
function seedFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n < 2 ** 32 ? n : null;
}

function estimateEta(startedAt: number, completed: number, target: number): number {
  if (completed === 0) return 0;
  const elapsed = (Date.now() - startedAt) / 1000;
  const rate = completed / elapsed;
  if (rate <= 0) return 0;
  return (target - completed) / rate;
}

/** The Continue card's second line: "Hand 3 · your score 12" (the first human seat's score). */
function resumeDetail(
  def: GameDef,
  handNumber: number,
  scores: readonly number[],
  seats: readonly string[],
): string {
  const me = seats.findIndex((s) => s === 'human');
  const hand = `${handNoun(def) === 'board' ? 'Board' : 'Hand'} ${handNumber}`;
  return me >= 0 ? `${hand} · your score ${formatScore(scores[me] ?? 0)}` : hand;
}

function isMatchInProgress(
  match: { handNumber: number; cumulativeScores: readonly number[] },
  hand: HandState,
): boolean {
  if (match.handNumber > 1) return true;
  if (match.cumulativeScores.some((s) => s !== 0)) return true;
  if (hand.completedTricks.length > 0) return true;
  if (hand.bids.some((b) => b !== null)) return true;
  // In-flight progress that wasn't covered by completedTricks/bids alone:
  // a card already played in the current trick, or Hearts pass selections
  // made. Without these, opening the splash mid-trick wrongly suppressed
  // the "current match will be discarded" caution.
  if (hand.phase.kind === 'playing' && hand.phase.trick.plays.length > 0) return true;
  if (
    hand.phase.kind === 'passing' &&
    hand.phase.pass.selections.some((s) => s !== null)
  ) {
    return true;
  }
  return false;
}

function phaseSubtitle(state: HandState): string | undefined {
  if (state.phase.kind === 'bidding') return 'your bid';
  if (state.phase.kind === 'auction') return 'your call';
  if (state.phase.kind === 'passing') {
    return 'choose your cards to pass';
  }
  if (state.phase.kind === 'playing') return 'your turn to play';
  return undefined;
}
