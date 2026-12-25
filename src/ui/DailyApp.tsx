// The daily Bridge board (`?daily`): today's deal, the same for everyone, played
// from South with three Strategist bots and scored in IMPs against a field of
// nine bot tables (played in the background on the other-table worker while
// you play), with par beside it. A lazy chunk of its own, off the main table's
// path. The deal, its scoring and the share line are pure (data/dailyBoard.ts);
// this page plays it, keeps a hand in progress across a reload (so a peek and a
// reload is not a second try), and stores the day's result.

import { setPack } from './data/cardLabels.js';
import './styles/daily.css';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BiddingAgreements, Call, Card, CompletedTrick, SeatIndex } from '../core/types.js';
import { bridge, bridgeImps } from '../games/bridge.js';
import { vulnerabilityForBoard } from '../modules/scoring.js';
import { AppShell } from './components/AppShell.js';
import { ActionDock, PhasePickers } from './components/ActionDock.js';
import { TableLayout } from './components/TableLayout.js';
import { useMediaQuery, WIDE_QUERY } from './hooks/useMediaQuery.js';
import { COARSE_POINTER_QUERY } from './hooks/useTableHelp.js';
import { dimReason } from './data/playHints.js';
import { TakeBackButton } from './components/TakeBackButton.js';
import { CopyButton } from './components/CopyButton.js';
import { Header, HeaderButton } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { Table } from './components/Table.js';
import { Modal } from './components/WelcomeModal/Modal.js';
import { HandRecap } from './components/HandSummaryModal/HandRecap.js';
import { FeedbackPrompt } from './components/FeedbackPrompt.js';
import { effectiveLobbyUrl } from './data/buildConfig.js';
import { feedbackEndpoint } from './data/feedback.js';
import {
  againstOf,
  contractText,
  dailyDeal,
  DAILY_LAUNCH,
  dailyKey,
  impsText,
  impsVsField,
  impsVsPar,
  parWords,
  playedText,
  nsScoreOf,
  parContractText,
  resultText,
  shareLine,
  signedScore,
  verdict,
  type DailyResult,
} from './data/dailyBoard.js';
import type { FieldRow } from './data/fieldResults.js';
import { FieldTable } from './components/FieldTable.js';
import { computeStreak, DAILY_RESULTS_KEY, DAYS_PER_REST, playedDays, streakText, type Streak } from './data/dailyStreak.js';
import { weekMarks, type DayMark } from './data/dailyWeek.js';
import { codeFromUrl, leagueBase } from './data/dailyLeague.js';
import { recordOf } from './data/handCompare.js';
import type { CompareSide } from './components/HandCompare.js';
import type { TodayRow } from '../wire/dailyLeague.js';
import { dailyNames } from './data/names.js';
import { dailyLink, dayWords, linkedDay, sideTricks } from './data/dailyLink.js';
import { ReferenceRunner } from './data/referenceRunner.js';
import { loadState, type MatchSnapshot } from './data/persistence.js';
import { handCountsBySeat, tricksWonBySeat } from './data/tableCounts.js';
import { useMatch } from './hooks/useMatch.js';
import { useTrickAnnouncer } from './hooks/useTrickAnnouncer.js';

const RESULTS_KEY = DAILY_RESULTS_KEY;
const PROGRESS_KEY = 'trystero:daily:progress';
const SEATS = ['human', 'strategist', 'strategist', 'strategist'] as const;
/** The field's tables are all Strategists, styled per table (bots/fieldStyles.ts). */
const FIELD_BOTS = ['strategist', 'strategist', 'strategist', 'strategist'] as const;
const AGREEMENTS: BiddingAgreements = { systems: ['sa', 'sa'] };
const VIEWER: SeatIndex = 0;
type Mode = 'scored' | 'done' | 'replay';
/** The streak with its seven-day strip, for the result card. */
type StreakView = Streak & { readonly week: readonly DayMark[] };

// Friends boards: a chunk of their own, loaded only when the build has a Worker to keep them.
const FriendsBoard = lazy(() => import('./components/FriendsBoard.js').then((m) => ({ default: m.FriendsBoard })));
// The post-mortem (a friend's play beside yours): fetched when a friend's row is first opened.
const HandCompare = lazy(() => import('./components/HandCompare.js').then((m) => ({ default: m.HandCompare })));

/** A board row as one side of the post-mortem. */
const sideOf = (r: Pick<TodayRow, 'contract' | 'result' | 'nsScore' | 'imps'>, name: string, play: string | undefined): CompareSide => ({
  name,
  played: playedText(r),
  nsScore: r.nsScore,
  figure: impsText(r.imps),
  play: play ?? null,
});

/** The display name the tester set (Settings → Network), or ''. */
const remoteName = (): string => loadState()?.settings.remoteName.trim() ?? '';

function store(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}
function readJson<T>(key: string): T | null {
  try {
    const raw = store()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    store()?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the day still plays */
  }
}

/** The banner of a board from an earlier day (a friend's link): which day, and the way to today's. */
function EarlierDay({ day }: { readonly day: string }) {
  return (
    <>
      {dayWords(day)}’s deal, not scored ·{' '}
      <a href={dailyUrl()} className="underline" style={{ color: 'var(--t-gold)' }}>
        today’s board
      </a>
    </>
  );
}

/** The page's own address without the query: where the share line points. */
const dailyUrl = (): string => `${window.location.origin}${window.location.pathname}?daily`;

export function DailyApp({ onLeave }: { readonly onLeave: () => void }) {
  // The daily board is Bridge: the French pack, whatever table was open before.
  setPack(null);
  // The day: today's, or the earlier one a friend's link names (dailyLink.ts), which plays unscored.
  const today = useMemo(() => dailyKey(new Date()), []);
  const deal = useMemo(() => dailyDeal(linkedDay(window.location.search, today, DAILY_LAUNCH)), [today]);
  const past = deal.key !== today;
  const names = useMemo(() => dailyNames(deal.seed), [deal.seed]);

  const [saved, setSaved] = useState<DailyResult | null>(
    () => (past ? null : (readJson<Record<string, DailyResult>>(RESULTS_KEY)?.[deal.key] ?? null)),
  );
  // 'scored': today's first play, stored. 'done': already played today (the
  // result shows over the deal). 'replay': for fun, not stored. Fixed per
  // table, so finishing the scored play does not remount it.
  const [mode, setMode] = useState<Mode>(() => (past ? 'replay' : saved !== null ? 'done' : 'scored'));
  const snapshot = useMemo<MatchSnapshot>(() => {
    const progress = readJson<{ key: string; snap: MatchSnapshot }>(PROGRESS_KEY);
    if (mode === 'scored' && progress && progress.key === deal.key) return progress.snap;
    return { match: deal.match, hand: deal.hand, dealSeed: deal.seed };
  }, [deal, mode]);

  // Par: DDS loads in the background and is shown only once the hand is over.
  const [par, setPar] = useState<{ nsScore: number; contracts: readonly string[] } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([import('../modules/ddsSolver.js'), import('../modules/doubleDummy.js')]).then(
      async ([dds, dd]) => {
        if (!(await dds.loadDdsSolver()) || !live) return;
        const hands = deal.hand.hands.map((h) => h.map(dd.encodeCard));
        const p = dds.ddsPar(hands, deal.hand.dealer, vulnerabilityForBoard(deal.board));
        if (live) setPar(p);
      },
    );
    return () => {
      live = false;
    };
  }, [deal]);

  // The field: nine bot tables play the deal on the other-table worker while
  // you play (~30 s). Their random streams come from the deal, so everyone's
  // field is the same. undefined: still playing; null: it failed, and the day
  // is scored against par as before. Not needed to show a stored result.
  const needField = mode !== 'done';
  const [field, setField] = useState<readonly FieldRow[] | null | undefined>(undefined);
  useEffect(() => {
    if (!needField) return;
    let live = true;
    const runner = new ReferenceRunner();
    void runner.play(bridgeImps.id, deal.hand, FIELD_BOTS).then((ref) => {
      if (!live) return;
      const tables = ref === null ? null : (ref.field ?? [ref]);
      setField(tables === null ? null : tables.map((t) => ({ label: t.label, result: t.handScores[0] - t.handScores[1] })));
    });
    return () => {
      live = false;
      runner.dispose();
    };
  }, [deal, needField]);

  // The streak, from the stored results (dailyStreak.ts); recomputed when a result lands.
  const streak = useMemo<StreakView>(() => {
    const played = playedDays(store());
    const s = computeStreak(played, today);
    return { ...s, week: weekMarks(played, today, s) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `saved` changing means the stored results did
  }, [today, saved]);
  // Friends boards live on the lobby Worker; a build without one doesn't offer them.
  const base = useMemo(() => leagueBase(effectiveLobbyUrl(loadState()?.settings.lobbyUrl ?? '')), []);
  const [invite, setInvite] = useState(() => codeFromUrl(window.location.search));
  const [version, setVersion] = useState(0);
  const allResults = useCallback(() => readJson<Record<string, DailyResult>>(RESULTS_KEY) ?? {}, []);
  // A friend's row opened from a board: their play and the reader's, side by side.
  const [comparing, setComparing] = useState<{ readonly theirs: CompareSide; readonly mine: CompareSide | null } | null>(null);
  const onCompare = useCallback(
    (theirs: TodayRow, you: TodayRow | undefined) => {
      // The reader's own line: what the board holds, else what this browser stored.
      const own = you ?? saved;
      setComparing({ theirs: sideOf(theirs, theirs.name, theirs.play), mine: own === null || own === undefined ? null : sideOf(own, 'You', own.play ?? saved?.play) });
    },
    [saved],
  );
  const friends = (view: 'peek' | 'full') =>
    base === null || past ? null : (
      <Suspense fallback={null}>
        <FriendsBoard
          base={base}
          today={deal.key}
          results={allResults}
          streak={streak.current}
          invite={invite}
          version={version}
          mode={view}
          defaultName={remoteName()}
          onCompare={onCompare}
          onInviteDone={() => {
            setInvite(null);
            window.history.replaceState(null, '', `${window.location.pathname}?daily${window.location.hash}`);
          }}
        />
      </Suspense>
    );

  return (
    <>
    <DailyTable
      key={mode}
      streak={streak}
      friendsPeek={friends('peek')}
      friendsFull={friends('full')}
      deal={deal}
      names={names}
      snapshot={snapshot}
      mode={mode}
      past={past}
      saved={saved}
      par={par}
      field={field}
      onLeave={onLeave}
      onReplay={() => setMode('replay')}
      onResult={(r) => {
        const all = readJson<Record<string, DailyResult>>(RESULTS_KEY) ?? {};
        writeJson(RESULTS_KEY, { ...all, [r.key]: r });
        store()?.removeItem(PROGRESS_KEY);
        setSaved(r);
        setVersion((v) => v + 1);
      }}
    />
    {comparing !== null && (
      <Suspense fallback={null}>
        <HandCompare
          def={bridge}
          dealt={deal.hand}
          title={`Daily board #${deal.number}`}
          viewer={VIEWER}
          names={names}
          mine={comparing.mine}
          theirs={comparing.theirs}
          onClose={() => setComparing(null)}
        />
      </Suspense>
    )}
    </>
  );
}

interface DailyTableProps {
  readonly deal: ReturnType<typeof dailyDeal>;
  readonly names: readonly [string, string, string, string];
  readonly snapshot: MatchSnapshot;
  readonly mode: Mode;
  /** An earlier day's board, opened from a friend's link. */
  readonly past: boolean;
  readonly saved: DailyResult | null;
  readonly par: { nsScore: number; contracts: readonly string[] } | null;
  readonly field: readonly FieldRow[] | null | undefined;
  readonly onLeave: () => void;
  readonly onReplay: () => void;
  readonly onResult: (r: DailyResult) => void;
  readonly streak: StreakView;
  /** Above the table: an invite to join, or who on your boards has played today. */
  readonly friendsPeek: ReactNode;
  /** On the result card: the friends boards in full. */
  readonly friendsFull: ReactNode;
}

function DailyTable(props: DailyTableProps) {
  const { deal, names, snapshot, mode, past, saved, par, field, onLeave, onReplay, onResult, streak, friendsPeek, friendsFull } = props;
  const wide = useMediaQuery(WIDE_QUERY);
  // Tap-then-confirm on a touch screen (the daily board has no settings of its own).
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const scored = mode === 'scored';
  const onChange = useCallback(
    (snap: MatchSnapshot) => {
      if (scored && snap.hand.phase.kind !== 'scoring') writeJson(PROGRESS_KEY, { key: deal.key, snap });
    },
    [scored, deal.key],
  );
  const { match, hand, submit, trickHoldActive, takeBackKind, takeBack } = useMatch({
    def: bridge,
    seats: SEATS,
    agreements: AGREEMENTS,
    // The bots' streams come from the day's seed: the same deal plays out the
    // same way for everyone who makes the same calls and cards.
    seed: deal.seed,
    snapshot,
    pauseOnHandEnd: true,
    // Already played today: the deal sits still under the result until a replay.
    paused: mode === 'done',
    onChange,
  });

  const over = hand.phase.kind === 'scoring' && !trickHoldActive;
  const contract = hand.contract ?? null;
  const result = useMemo<DailyResult | null>(() => {
    if (!over || par === null || field === undefined || hand.phase.kind !== 'scoring') return null;
    const ns = nsScoreOf(hand);
    const tricks = contract ? Number(hand.phase.result.breakdown[contract.declarer]?.declarerTricks ?? 0) : 0;
    const parImps = impsVsPar(ns, par.nsScore);
    const play = recordOf(hand);
    return {
      key: deal.key,
      number: deal.number,
      contract: contract ? contractText(contract) : null,
      result: contract ? resultText(contract, tricks) : null,
      nsScore: ns,
      parNs: par.nsScore,
      parContracts: par.contracts,
      ...(field === null
        ? { imps: parImps }
        : { imps: impsVsField(ns, field), scoredAgainst: 'field' as const, parImps, field }),
      ...(play !== null ? { play } : {}),
      ...(contract ? { tricks: sideTricks(hand, [0, 2]) } : {}),
    };
  }, [over, par, field, hand, contract, deal]);
  useEffect(() => {
    if (scored && result !== null) onResult(result);
    // Once per finished hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- result identity is the trigger
  }, [result]);

  const play = (card: Card) => {
    if (hand.phase.kind !== 'playing') return;
    const cp = hand.phase.currentPlayer;
    const controller = contract && cp === contract.dummy ? contract.declarer : cp;
    if (controller !== VIEWER) return;
    submit({ kind: 'play', seat: cp, card });
  };
  const call = (c: Call) => {
    if (hand.phase.kind === 'auction' && hand.phase.toCall === VIEWER) submit({ kind: 'call', seat: VIEWER, call: c });
  };
  const humanTurn =
    hand.phase.kind === 'playing' &&
    (contract && hand.phase.currentPlayer === contract.dummy ? contract.declarer : hand.phase.currentPlayer) === VIEWER;
  const calling = hand.phase.kind === 'auction' && hand.phase.toCall === VIEWER;
  const lastTrick: CompletedTrick | null = hand.completedTricks.at(-1) ?? null;
  const announcement = useTrickAnnouncer(hand, names);
  // The card: the stored result over the deal when already played; else this
  // play's result once it is over (stored when scored, shown either way).
  const shown = mode === 'done' ? saved : over ? result : null;
  const [dismissed, setDismissed] = useState(false);

  // The decision tray (3.1 redesign): on the felt at lg and above, above the hand below it.
  const pickers = (
    <PhasePickers
      confirm={coarse}
      def={bridge}
      hand={hand}
      viewerSeat={VIEWER}
      playerNames={names}
      bidding={false}
      calling={calling}
      trumpCalling={false}
      onBid={() => {}}
      onCall={call}
      onTrumpCall={() => {}}
      agreements={AGREEMENTS}
    />
  );
  return (
    <AppShell
      announcement={announcement}
      header={
        <Header gameName={`Daily board #${deal.number}`}>
          <HeaderButton onClick={onLeave}>Leave</HeaderButton>
        </Header>
      }
      banners={
        <>
        <p className="mb-3 text-center text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
          {mode === 'scored' ? "Today's deal, the same for everyone" : mode === 'done' ? 'Played today' : past ? <EarlierDay day={deal.key} /> : 'Replay, not scored'}
          {/* The dealer is marked at their seat and the goal bar says who is vulnerable: neither is said again here. */}
          {!past && ' · scored against a field of bot tables'}
          {dismissed && (shown !== null) && (
            <button type="button" onClick={() => setDismissed(false)} className="t-hover-text ml-2 min-h-11 px-2 uppercase tracking-widest" style={{ color: 'var(--t-gold)' }}>
              your result
            </button>
          )}
        </p>
        {friendsPeek}
        </>
      }
    >
      <TableLayout
        table={
          <Table
            hand={hand}
            gameId="bridge"
            playerNames={names}
            scores={[0, 0, 0, 0]}
            tricksWon={tricksWonBySeat(hand)}
            handCounts={handCountsBySeat(hand)}
            lastTrick={lastTrick}
            resolvedTrick={trickHoldActive ? lastTrick : null}
            trickHoldActive={trickHoldActive}
            dealer={hand.dealer}
            bids={hand.bids}
            viewerSeat={VIEWER}
            seats={SEATS}
            showAllHands={false}
            seatSpeech={[null, null, null, null]}
            dummyPlay={{ def: bridge, enabled: !trickHoldActive && !over, onPlay: play }}
            {...(calling && wide ? { decision: pickers } : {})}
          />
        }
        dock={
          <>
            <ActionDock
              slip={<TakeBackButton kind={takeBackKind} left={null} onTakeBack={takeBack} />}
              def={bridge}
              hand={hand}
              viewerSeat={VIEWER}
              playerNames={names}
              passing={false}
              onPass={() => {}}
              canPlay={humanTurn && !trickHoldActive && !over}
              onPlay={play}
              confirm={coarse}
              hint={dimReason(bridge, hand, VIEWER)}
              {...(calling && !wide ? { controls: pickers } : {})}
            />
          </>
        }
        log={
          <Sidebar
            def={bridge}
            gameId="bridge"
            hand={hand}
            match={match}
            playerNames={names}
            viewerSeat={VIEWER}
            className="space-y-3"
            agreements={AGREEMENTS}
            oneBoard
          />
        }
      />
      {over && shown === null && (
        <p className="mt-3 text-center text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
          {par === null ? 'working out par…' : 'the other tables are still playing…'}
        </p>
      )}
      {shown !== null && !dismissed && (
        <ResultCard
          r={shown}
          streak={streak}
          friends={friendsFull}
          {...(over ? { recap: <HandRecap hand={hand} playerNames={names} viewerSeat={VIEWER} /> } : {})}
          replay={mode === 'replay'}
          // Asked once, right after playing it (a reload's stored result isn't re-asked).
          ask={over}
          onClose={() => setDismissed(true)}
          onLeave={onLeave}
          onReplay={onReplay}
        />
      )}
    </AppShell>
  );
}

function ResultCard({
  r,
  streak,
  friends,
  onClose,
  onLeave,
  onReplay,
  replay,
  recap,
  ask,
}: {
  readonly r: DailyResult;
  readonly streak: StreakView;
  readonly friends: ReactNode;
  /** The whole hand as dealt, once it has been played here. */
  readonly recap?: ReactNode;
  /** This result is from a replay: shown, not stored. */
  readonly replay: boolean;
  /** Show the playtest thumbs. */
  readonly ask: boolean;
  readonly onClose: () => void;
  readonly onLeave: () => void;
  readonly onReplay: () => void;
}) {
  const line = shareLine(r, dailyLink(dailyUrl(), r.number), replay ? undefined : streak);
  const feedbackTo = ask ? feedbackEndpoint(effectiveLobbyUrl(loadState()?.settings.lobbyUrl ?? '')) : null;
  const good = r.imps > 0;
  const against = againstOf(r);
  return (
    <Modal ariaLabel={`Daily board #${r.number} result`} onClose={onClose} maxWidth={460}>
      {/* One page (theme.css): the result, the friends board and the whole hand stand side by side on a wide window. */}
      <div className="t-daily-cols">
      <div>
      <div className="text-center">
        <div className="text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
          Daily board #{r.number}
          {replay ? ' · replay, not scored' : ''}
        </div>
        <div
          className="mt-2 text-4xl"
          style={{ color: good ? 'var(--t-gold-bright)' : 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          {impsText(r.imps)}
        </div>
        <div className="text-sm uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
          {verdict(r.imps, against)}
        </div>
      </div>
      {!replay && <StreakLine s={streak} />}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {!(against === 'field' && r.field !== undefined) && (
          <>
            <dt style={{ color: 'var(--t-text-muted)' }}>Played</dt>
            <dd>
              {playedText(r)} · {signedScore(r.nsScore)} for you
            </dd>
          </>
        )}
        <dt style={{ color: 'var(--t-text-muted)' }} title="Par: the result when all four seats bid and play perfectly">Par</dt>
        <dd>
          {r.parContracts.map(parContractText).join(' or ')} · {signedScore(r.parNs)} for you
          {r.parImps !== undefined ? ` · ${parWords(r.parImps)}` : ''}
        </dd>
      </dl>
      {/* Against the field: your line among the other tables', each with the IMPs it made, and their average (the headline). */}
      {against === 'field' && r.field !== undefined && (
        <div className="mt-3">
          <FieldTable played={playedText(r)} score={r.nsScore} field={r.field} how={false} />
        </div>
      )}
      {feedbackTo !== null && (
        <FeedbackPrompt
          endpoint={feedbackTo}
          question="How was today's board?"
          context={{
            kind: 'daily',
            game: bridge.id,
            mode: 'daily',
            seats: [...SEATS],
            options: { board: r.number, against: againstOf(r), imps: r.imps, replay },
            seat: VIEWER,
            scores: [r.nsScore],
            ...(remoteName() !== '' ? { name: remoteName() } : {}),
          }}
        />
      )}
      </div>
      <div>
        {friends}
      {/* Folded on a phone, where the result and the buttons come first. */}
      <details open={typeof window === 'undefined' || window.innerWidth >= 640} className="mt-3 text-xs" style={{ color: 'var(--t-text-muted)' }}>
        <summary className="min-h-9 cursor-pointer uppercase tracking-widest sm:hidden">How the score works</summary>
        <p className="m-0">
        {against === 'field'
          ? `${r.field?.length ?? 0} bot tables played this deal with the same cards, some pairs bidding boldly and some soundly. Your score less each table’s becomes IMPs on the standard scale (50 points is 2 IMPs, 500 is 11), and the board is their average. Par is what perfect bidding and play by all four seats would score, with every card in view.`
          : 'Par is what perfect bidding and play by all four seats would score, with every card in view. Beating it means the bots, or you, did better than perfect for your side.'}
        </p>
      </details>
      </div>
      <div className="t-daily-hand">
        {recap}
      {!replay && (
      <pre
        className="mt-3 hidden whitespace-pre-wrap rounded-sm p-2 text-xs sm:block"
        style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-soft)', fontFamily: 'Outfit, sans-serif' }}
      >
        {line}
      </pre>
      )}
      </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {!replay && (
          <CopyButton
            text={line}
            label="share"
            shareTitle="Trystero daily bridge"
            className="min-h-11 rounded-sm border px-4 text-xs font-semibold uppercase tracking-widest"
            style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', background: 'var(--t-border-soft)' }}
          />
        )}
        <button type="button" onClick={onReplay} className="min-h-11 rounded-sm border px-3 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}>
          play it again (not scored)
        </button>
        <button type="button" onClick={onLeave} className="min-h-11 rounded-sm border px-3 text-xs uppercase tracking-widest" style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}>
          leave
        </button>
      </div>
      <p className="mt-3 text-center text-xs" style={{ color: 'var(--t-text-muted)' }}>
        A new board every day at midnight.
      </p>
    </Modal>
  );
}

const MARK_STYLE: Record<DayMark, { readonly bg: string; readonly label: string }> = {
  good: { bg: 'var(--t-gold-bright)', label: 'beat the field' },
  close: { bg: 'var(--t-gold)', label: 'close' },
  under: { bg: 'var(--t-border-mid)', label: 'under' },
  rest: { bg: 'transparent', label: 'rest day' },
  missed: { bg: 'transparent', label: 'not played' },
  today: { bg: 'transparent', label: 'today, not played yet' },
};

/**
 * The streak under the headline: days in a row, the best, rest days saved,
 * and the last seven days as small squares (bright: beat the field; gold:
 * close; grey: under; outlined: rest day; empty: not played).
 */
function StreakLine({ s }: { readonly s: StreakView }) {
  if (s.total === 0) return null;
  const bits = [
    streakText(s) || 'A new streak starts today',
    s.best > s.current ? `best ${s.best}` : '',
    s.rests > 0 ? `${s.rests} rest day${s.rests === 1 ? '' : 's'} saved` : '',
  ].filter((b) => b !== '');
  return (
    <div className="mt-3 text-center">
      <div className="text-sm" style={{ color: 'var(--t-text-muted)' }}>
        {bits.join(' · ')}
      </div>
      <div className="mt-1 flex justify-center gap-1" role="img" aria-label={`Last seven days: ${s.week.map((m) => MARK_STYLE[m].label).join(', ')}`}>
        {s.week.map((m, i) => (
          <span
            key={i}
            className="inline-block h-3 w-3 rounded-sm"
            style={{
              background: MARK_STYLE[m].bg,
              border: m === 'rest' ? '1px dashed var(--t-gold)' : '1px solid var(--t-border-mid)',
            }}
          />
        ))}
      </div>
      {s.current > 0 && s.current < DAYS_PER_REST && s.rests === 0 && (
      <div className="mt-1 text-xs" style={{ color: 'var(--t-text-muted)' }}>
        Every {DAYS_PER_REST} days in a row saves a rest day, so one missed day won't end it.
      </div>
      )}
    </div>
  );
}
