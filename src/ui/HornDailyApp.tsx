// The daily dispatch (`?daily=horn`): today's lot of The Muted Horn, the same
// deal for everyone, played from your chair with three Forecaster couriers.
// The table has three tries at it, and the day's result is the try that
// delivered. A lazy chunk of its own, off the main table's path. The lot, the
// deal and the words are pure (data/hornDaily.ts); this page plays it, keeps a
// hand in progress across a reload (so a peek and a reload is not a free try),
// counts a failed try the moment it fails, and stores the day's result.

import './styles/dispatch.css';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Card, Claim, SeatIndex } from '../core/types.js';
import { mutedHorn } from '../games/mutedHorn.js';
import { ActionDock, PhasePickers } from './components/ActionDock.js';
import { AppShell } from './components/AppShell.js';
import { OrdersBoard } from './components/CoopTable.js';
import { CopyButton } from './components/CopyButton.js';
import { HandRecap } from './components/HandSummaryModal/HandRecap.js';
import { Header, HeaderButton } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { Table } from './components/Table.js';
import { TableLayout } from './components/TableLayout.js';
import { TakeBackButton } from './components/TakeBackButton.js';
import { Modal } from './components/WelcomeModal/Modal.js';
import { setPack } from './data/cardLabels.js';
import { ordersMet } from './data/coop.js';
import { computeStreak, dailyKey, streakText, type Streak } from './data/dailyStreak.js';
import {
  DISPATCH_PROGRESS_KEY,
  DISPATCH_RESULTS_KEY,
  TRIES,
  dailyDispatch,
  dispatchDays,
  DISPATCH_LAUNCH,
  dispatchShareLine,
  resultWords,
  tryMarks,
  type Dispatch,
  type DispatchResult,
} from './data/hornDaily.js';
import { dailyNames } from './data/names.js';
import { dailyLink, dayWords, linkedDay } from './data/dailyLink.js';
import type { MatchSnapshot } from './data/persistence.js';
import { dimReason } from './data/playHints.js';
import { handCountsBySeat, tricksWonBySeat } from './data/tableCounts.js';
import { useMatch } from './hooks/useMatch.js';
import { useMediaQuery, WIDE_QUERY } from './hooks/useMediaQuery.js';
import { COARSE_POINTER_QUERY } from './hooks/useTableHelp.js';
import { useTrickAnnouncer } from './hooks/useTrickAnnouncer.js';

const SEATS = ['human', 'forecaster', 'forecaster', 'forecaster'] as const;
const VIEWER: SeatIndex = 0;
type Mode = 'scored' | 'done' | 'replay';
type Results = Record<string, DispatchResult>;
interface Progress {
  readonly key: string;
  /** Tries already failed today. */
  readonly failed: number;
  /** The try in progress, when one is. */
  readonly snap?: MatchSnapshot;
}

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

const MUTED = { color: 'var(--t-text-muted)' } as const;
const QUIET_BUTTON = 'min-h-11 rounded-sm border px-3 text-xs uppercase tracking-widest';
const QUIET_STYLE = { borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' } as const;
const GOLD_BUTTON = 'min-h-11 rounded-sm border px-4 text-xs font-semibold uppercase tracking-widest';
const GOLD_STYLE = { borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', background: 'var(--t-border-soft)' } as const;

/** The page's own address: where the share line points. */
const dispatchUrl = (): string => `${window.location.origin}${window.location.pathname}?daily=horn`;

export function HornDailyApp({ onLeave }: { readonly onLeave: () => void }) {
  setPack(mutedHorn);
  // The day: today's, or the earlier one a friend's link names (dailyLink.ts), which plays unscored.
  const today = useMemo(() => dailyKey(new Date()), []);
  const deal = useMemo(() => dailyDispatch(linkedDay(window.location.search, today, DISPATCH_LAUNCH)), [today]);
  const past = deal.key !== today;
  // Partners, all three: the dailies' villain (names.ts) has no chair at a co-operative table.
  const names = useMemo(() => dailyNames(deal.seed, false), [deal.seed]);

  const [saved, setSaved] = useState<DispatchResult | null>(() => (past ? null : (readJson<Results>(DISPATCH_RESULTS_KEY)?.[deal.key] ?? null)));
  // 'scored': today's tries, stored. 'done': already settled today (the result
  // shows over the deal). 'replay': for fun, not stored.
  const [mode, setMode] = useState<Mode>(() => (past ? 'replay' : saved !== null ? 'done' : 'scored'));
  const [failed, setFailed] = useState(() => {
    const p = readJson<Progress>(DISPATCH_PROGRESS_KEY);
    return p && p.key === deal.key && Number.isInteger(p.failed) ? Math.min(TRIES - 1, Math.max(0, p.failed)) : 0;
  });
  const [replays, setReplays] = useState(0);
  const snapshot = useMemo<MatchSnapshot>(() => {
    const p = readJson<Progress>(DISPATCH_PROGRESS_KEY);
    if (mode === 'scored' && p && p.key === deal.key && p.failed === failed && p.snap) return p.snap;
    // The try's number rides in the match, so the orders board can say it.
    const match = mode === 'scored' ? { ...deal.match, aux: { ...deal.match.aux, attempts: failed } } : deal.match;
    return { match, hand: deal.hand, dealSeed: deal.seed };
  }, [deal, mode, failed]);

  const streak = useMemo<Streak>(
    () => computeStreak(dispatchDays(readJson<Results>(DISPATCH_RESULTS_KEY)), today),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `saved` changing means the stored results did
    [today, saved],
  );

  return (
    <DispatchTable
      key={`${mode}:${failed}:${replays}`}
      deal={deal}
      names={names}
      snapshot={snapshot}
      mode={mode}
      past={past}
      failed={failed}
      saved={saved}
      streak={streak}
      onLeave={onLeave}
      onReplay={() => {
        setMode('replay');
        setReplays((n) => n + 1);
      }}
      onProgress={(snap) => writeJson(DISPATCH_PROGRESS_KEY, { key: deal.key, failed, snap } satisfies Progress)}
      onEnd={(won, met, orders) => {
        if (!won && failed + 1 < TRIES) {
          // Counted now, not at "deal it again": a reload here is not the try back.
          writeJson(DISPATCH_PROGRESS_KEY, { key: deal.key, failed: failed + 1 } satisfies Progress);
          return;
        }
        const r: DispatchResult = {
          key: deal.key,
          number: deal.number,
          lot: deal.lot.lot,
          lotName: deal.lot.name,
          delivered: won ? failed + 1 : null,
          ordersMet: met,
          orders,
        };
        writeJson(DISPATCH_RESULTS_KEY, { ...(readJson<Results>(DISPATCH_RESULTS_KEY) ?? {}), [r.key]: r });
        store()?.removeItem(DISPATCH_PROGRESS_KEY);
        setSaved(r);
      }}
      onRetry={() => setFailed((n) => n + 1)}
    />
  );
}

interface DispatchTableProps {
  readonly deal: Dispatch;
  readonly names: readonly [string, string, string, string];
  readonly snapshot: MatchSnapshot;
  readonly mode: Mode;
  /** An earlier day's deal, opened from a friend's link. */
  readonly past: boolean;
  readonly failed: number;
  readonly saved: DispatchResult | null;
  readonly streak: Streak;
  readonly onLeave: () => void;
  readonly onReplay: () => void;
  readonly onProgress: (snap: MatchSnapshot) => void;
  /** A scored try is over: cleared or not, and the orders met of the orders in all. */
  readonly onEnd: (won: boolean, met: number, orders: number) => void;
  readonly onRetry: () => void;
}

function DispatchTable({ deal, names, snapshot, mode, past, failed, saved, streak, onLeave, onReplay, onProgress, onEnd, onRetry }: DispatchTableProps) {
  const def = mutedHorn;
  const wide = useMediaQuery(WIDE_QUERY);
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const scored = mode === 'scored';
  const onChange = useCallback(
    (snap: MatchSnapshot) => {
      if (scored && snap.hand.phase.kind !== 'scoring') onProgress(snap);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onProgress is rebuilt every render and reads only the table's own key
    [scored],
  );
  const { match, hand, submit, trickHoldActive, takeBackKind, takeBack } = useMatch({
    def,
    seats: SEATS,
    // The couriers' streams come from the day's seed: the same deal plays out
    // the same way for everyone who makes the same moves.
    seed: deal.seed,
    snapshot,
    pauseOnHandEnd: true,
    // Already settled today: the deal sits still under the result until a replay.
    paused: mode === 'done',
    onChange,
  });

  // The hand is over once the last trick's beat has been held. The hold starts
  // an effect after the scoring state lands, so "scoring and not held" is true
  // for a moment before it: wait that moment out.
  const quiet = hand.phase.kind === 'scoring' && !trickHoldActive;
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!quiet) return;
    const t = setTimeout(() => setOver(true), 60);
    return () => clearTimeout(t);
  }, [quiet]);
  const won = hand.coop?.result === 'won';
  const met = hand.coop ? ordersMet(hand.coop) : { done: 0, total: 0 };
  useEffect(() => {
    if (scored && over) onEnd(won, met.done, met.total);
    // Once per finished try.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `over` turning true is the trigger
  }, [over]);

  const turn = hand.phase.kind === 'briefing' ? hand.phase.toAct : hand.phase.kind === 'playing' ? hand.phase.currentPlayer : null;
  const mine = turn === VIEWER && mode !== 'done';
  const play = (card: Card) => {
    if (mine && hand.phase.kind === 'playing') submit({ kind: 'play', seat: VIEWER, card });
  };
  const claim = (c: Claim) => {
    if (mine && hand.phase.kind === 'briefing') submit({ kind: 'claim', seat: VIEWER, ...c });
  };
  const signal = (card: Card | null) => {
    if (mine) submit({ kind: 'signal', seat: VIEWER, card });
  };
  const briefing = hand.phase.kind === 'briefing';
  const lastTrick = hand.completedTricks.at(-1) ?? null;
  const announcement = useTrickAnnouncer(hand, names);
  const [dismissed, setDismissed] = useState(false);

  // What stands over the table once a hand is over: the day's result (stored,
  // or just made), a failed try with tries left, or a replay's outcome.
  const result = mode === 'replay' ? null : saved;
  const retry = scored && over && !won && saved === null && failed + 1 < TRIES;
  const replayOver = mode === 'replay' && over;
  const recap = over ? <HandRecap hand={hand} playerNames={names} viewerSeat={VIEWER} /> : null;
  const orders = <OrdersBoard def={def} hand={hand} playerNames={names} viewerSeat={VIEWER} bare />;

  const pickers = (
    <PhasePickers
      def={def}
      hand={hand}
      viewerSeat={VIEWER}
      playerNames={names}
      bidding={false}
      calling={false}
      onBid={() => {}}
      onCall={() => {}}
      onTrumpCall={() => {}}
      briefing={{ live: mine && briefing, onClaim: claim, onSignal: signal }}
    />
  );
  const status =
    mode === 'done' ? 'Settled today' : past ? <>{dayWords(deal.key)}’s lot, not scored · <a href={dispatchUrl()} className="underline" style={{ color: 'var(--t-gold)' }}>today’s lot</a></> : mode === 'replay' ? 'Replay, not scored' : `The same deal for everyone today · try ${failed + 1} of ${TRIES}`;
  return (
    <AppShell
      announcement={announcement}
      header={
        <Header gameName={`Daily dispatch #${deal.number}`}>
          <HeaderButton onClick={onLeave}>Leave</HeaderButton>
        </Header>
      }
      banners={
        <p className="mb-3 text-center text-xs uppercase tracking-widest" style={MUTED}>
          {status}
          {dismissed && (result !== null || replayOver) && (
            <button type="button" onClick={() => setDismissed(false)} className="t-hover-text ml-2 min-h-11 px-2 uppercase tracking-widest" style={{ color: 'var(--t-gold)' }}>
              your result
            </button>
          )}
        </p>
      }
    >
      <TableLayout
        table={
          <Table
            hand={hand}
            gameId="mutedHorn"
            def={def}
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
            {...(briefing && wide ? { decision: pickers } : {})}
          />
        }
        dock={
          <ActionDock
            slip={<TakeBackButton kind={takeBackKind} left={null} onTakeBack={takeBack} />}
            def={def}
            hand={hand}
            viewerSeat={VIEWER}
            playerNames={names}
            passing={false}
            onPass={() => {}}
            canPlay={mine && hand.phase.kind === 'playing' && !trickHoldActive}
            onPlay={play}
            onSignal={signal}
            {...(briefing && !wide ? { controls: pickers } : {})}
            handInTray={briefing && wide}
            confirm={coarse}
            hint={dimReason(def, hand, VIEWER)}
          />
        }
        log={<Sidebar def={def} gameId="mutedHorn" hand={hand} match={match} playerNames={names} viewerSeat={VIEWER} className="space-y-3" oneBoard />}
      />
      {retry && (
        <Sheet label={`Daily dispatch #${deal.number}: try ${failed + 1} failed`}>
          <Headline top={`Daily dispatch #${deal.number}`} main="Not this time" sub={`${met.done} of ${met.total} orders met · try ${failed + 1} of ${TRIES}`} />
          <div className="mt-4">{orders}</div>
          <p className="mt-3 text-center text-sm" style={MUTED}>
            The same cards are dealt again, and the others hold what they held.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={onRetry} className={GOLD_BUTTON} style={GOLD_STYLE}>
              deal it again
            </button>
            <button type="button" onClick={onLeave} className={QUIET_BUTTON} style={QUIET_STYLE}>
              leave
            </button>
          </div>
        </Sheet>
      )}
      {replayOver && !dismissed && (
        <Sheet label={`Daily dispatch #${deal.number} replay`} onClose={() => setDismissed(true)}>
          <div className="t-dispatch-cols">
            <div>
              <Headline top={`Daily dispatch #${deal.number} · replay`} main={won ? 'Delivered' : 'Not this time'} sub={`${met.done} of ${met.total} orders met`} good={won} />
              <Buttons onReplay={onReplay} onLeave={onLeave} />
            </div>
            <div className="mt-4">
              {orders}
              {recap}
            </div>
          </div>
        </Sheet>
      )}
      {result !== null && !dismissed && (
        <Sheet label={`Daily dispatch #${result.number} result`} onClose={() => setDismissed(true)}>
          <div className={over ? 't-dispatch-cols' : undefined}>
            <div>
            <Headline
              top={`Daily dispatch #${result.number}`}
              lot={`Lot ${result.lot}: ${result.lotName}`}
              main={resultWords(result)}
              sub={result.delivered === null ? `${result.ordersMet} of ${result.orders} orders met on the last try` : ''}
              good={result.delivered !== null}
              marks={tryMarks(result)}
            />
            {streak.total > 0 && (
              <p className="mt-3 text-center text-sm" style={MUTED}>
                {[streakText(streak) || 'A new streak starts today', streak.best > streak.current ? `best ${streak.best}` : ''].filter(Boolean).join(' · ')}
              </p>
            )}
            <pre className="mt-3 hidden whitespace-pre-wrap rounded-sm p-2 text-xs sm:block" style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-soft)', fontFamily: 'Outfit, sans-serif' }}>
              {dispatchShareLine(result, dailyLink(dispatchUrl(), result.number), streak)}
            </pre>
            <Buttons share={dispatchShareLine(result, dailyLink(dispatchUrl(), result.number), streak)} onReplay={onReplay} onLeave={onLeave} />
            <p className="mt-3 text-center text-xs" style={MUTED}>
              A new lot every day at midnight. Monday's is the gentlest and Sunday's the hardest.
            </p>
            </div>
            {over && (
              <div className="mt-4">
                {orders}
                {recap}
              </div>
            )}
          </div>
        </Sheet>
      )}
    </AppShell>
  );
}

function Sheet({ label, onClose, children }: { readonly label: string; readonly onClose?: () => void; readonly children: ReactNode }) {
  return (
    <Modal ariaLabel={label} maxWidth={520} {...(onClose ? { onClose } : {})}>
      {children}
    </Modal>
  );
}

function Headline({ top, lot, main, sub, good = false, marks }: { readonly top: string; readonly lot?: string; readonly main: string; readonly sub: string; readonly good?: boolean; readonly marks?: string }) {
  return (
    <div className="text-center">
      <div className="text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
        {top}
      </div>
      {lot !== undefined && (
        <div className="text-sm" style={MUTED}>
          {lot}
        </div>
      )}
      <div className="mt-2 text-3xl" style={{ color: good ? 'var(--t-gold-bright)' : 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}>
        {main}
      </div>
      {marks !== undefined && (
        <div className="mt-1 text-2xl tracking-[0.3em]" aria-hidden="true" style={{ color: 'var(--t-gold)' }}>
          {marks}
        </div>
      )}
      {sub !== '' && (
        <div className="mt-1 text-sm uppercase tracking-widest" style={MUTED}>
          {sub}
        </div>
      )}
    </div>
  );
}

function Buttons({ share, onReplay, onLeave }: { readonly share?: string; readonly onReplay: () => void; readonly onLeave: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-2">
      {share !== undefined && <CopyButton text={share} label="share" shareTitle="Trystero daily dispatch" className={GOLD_BUTTON} style={GOLD_STYLE} />}
      <button type="button" onClick={onReplay} className={QUIET_BUTTON} style={QUIET_STYLE}>
        play it again (not scored)
      </button>
      <button type="button" onClick={onLeave} className={QUIET_BUTTON} style={QUIET_STYLE}>
        leave
      </button>
    </div>
  );
}
