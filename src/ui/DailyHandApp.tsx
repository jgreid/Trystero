// The daily hand (`?daily=hearts`, `?daily=spades`): today's deal, the same
// for everyone, played from South with three Expert bots and scored against a
// field of eight bot tables that play the same cards with a bot in your chair
// (data/dailyHand.ts has the design and every pure part). One page for both
// games, a lazy chunk of its own. It plays the hand, keeps one in progress
// across a reload (so a look and a reload is not a second go), has the field
// played on the other-table worker while you play, and stores the day's
// result: the first play only.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Card, SeatIndex } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import { ActionDock, PhasePickers } from './components/ActionDock.js';
import { AppShell } from './components/AppShell.js';
import { CopyButton } from './components/CopyButton.js';
import { HandRecap } from './components/HandSummaryModal/HandRecap.js';
import { Header, HeaderButton } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { Table } from './components/Table.js';
import { TableLayout } from './components/TableLayout.js';
import { TakeBackButton } from './components/TakeBackButton.js';
import { Modal } from './components/WelcomeModal/Modal.js';
import { setPack } from './data/cardLabels.js';
import {
  DAILY_HANDS,
  FIELD_CHAIRS,
  HOUSE,
  dailyHandDeal,
  dailyHandFromSearch,
  fieldRow,
  handDays,
  handShareLine,
  playedWords,
  resultOf,
  markText,
  standingWords,
  type DailyHandDeal,
  type DailyHandResult,
  type DailyHandSpec,
} from './data/dailyHand.js';
import { computeStreak, dailyKey, streakText, type Streak } from './data/dailyStreak.js';
import { pickRandomBotNames } from './data/names.js';
import type { MatchSnapshot } from './data/persistence.js';
import { dimReason } from './data/playHints.js';
import { ReferenceRunner } from './data/referenceRunner.js';
import { handCountsBySeat, tricksWonBySeat } from './data/tableCounts.js';
import { useMatch } from './hooks/useMatch.js';
import { useMediaQuery, WIDE_QUERY } from './hooks/useMediaQuery.js';
import { COARSE_POINTER_QUERY } from './hooks/useTableHelp.js';
import { useTrickAnnouncer } from './hooks/useTrickAnnouncer.js';

const SEATS = ['human', HOUSE, HOUSE, HOUSE] as const;
const LINEUP = [HOUSE, HOUSE, HOUSE, HOUSE] as const;
const VIEWER: SeatIndex = 0;
type Mode = 'scored' | 'done' | 'replay';
type Results = Record<string, DailyHandResult>;
type Names = readonly [string, string, string, string];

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

export function DailyHandApp({ onLeave }: { readonly onLeave: () => void }) {
  const spec = DAILY_HANDS[dailyHandFromSearch(window.location.search) ?? 'hearts'];
  setPack(null);
  const deal = useMemo(() => dailyHandDeal(spec, dailyKey(new Date())), [spec]);
  const names = useMemo<Names>(() => {
    const rng = mulberry32(deal.seed);
    const bots = pickRandomBotNames(() => rng.next());
    return ['You', bots[1], bots[2], bots[3]];
  }, [deal.seed]);

  const [saved, setSaved] = useState<DailyHandResult | null>(() => readJson<Results>(spec.resultsKey)?.[deal.key] ?? null);
  // 'scored': today's first play, stored. 'done': already played today (the
  // result shows over the deal). 'replay': for fun, not stored.
  const [mode, setMode] = useState<Mode>(() => (saved !== null ? 'done' : 'scored'));
  const [replays, setReplays] = useState(0);
  const snapshot = useMemo<MatchSnapshot>(() => {
    const p = readJson<{ key: string; snap: MatchSnapshot }>(spec.progressKey);
    if (mode === 'scored' && p && p.key === deal.key) return p.snap;
    return { match: deal.match, hand: deal.hand, dealSeed: deal.seed };
  }, [deal, mode, spec]);

  // The field: eight bot tables play the deal on the other-table worker while
  // you play. Their random streams come from the deal, so everyone's field is
  // the same. undefined: still playing; null: it failed (the hand is then not
  // scored). A stored result carries its own.
  const needField = mode !== 'done';
  const [field, setField] = useState<readonly number[] | null | undefined>(undefined);
  useEffect(() => {
    if (!needField) return;
    let live = true;
    const runner = new ReferenceRunner();
    void runner.play(spec.def.id, deal.hand, LINEUP, FIELD_CHAIRS).then((ref) => {
      if (live) setField(ref?.field?.map((t) => t.handScores[0]) ?? null);
    });
    return () => {
      live = false;
      runner.dispose();
    };
  }, [deal, needField, spec]);

  const streak = useMemo<Streak>(
    () => computeStreak(handDays(readJson<Results>(spec.resultsKey)), deal.key),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `saved` changing means the stored results did
    [deal.key, saved, spec],
  );

  return (
    <HandTable
      key={`${mode}:${replays}`}
      spec={spec}
      deal={deal}
      names={names}
      snapshot={snapshot}
      mode={mode}
      saved={saved}
      field={field}
      streak={streak}
      onLeave={onLeave}
      onReplay={() => {
        setMode('replay');
        setReplays((n) => n + 1);
      }}
      onResult={(r) => {
        writeJson(spec.resultsKey, { ...(readJson<Results>(spec.resultsKey) ?? {}), [r.key]: r });
        store()?.removeItem(spec.progressKey);
        setSaved(r);
      }}
    />
  );
}

interface HandTableProps {
  readonly spec: DailyHandSpec;
  readonly deal: DailyHandDeal;
  readonly names: Names;
  readonly snapshot: MatchSnapshot;
  readonly mode: Mode;
  readonly saved: DailyHandResult | null;
  readonly field: readonly number[] | null | undefined;
  readonly streak: Streak;
  readonly onLeave: () => void;
  readonly onReplay: () => void;
  readonly onResult: (r: DailyHandResult) => void;
}

function HandTable({ spec, deal, names, snapshot, mode, saved, field, streak, onLeave, onReplay, onResult }: HandTableProps) {
  const def = spec.def;
  const wide = useMediaQuery(WIDE_QUERY);
  // Tap-then-confirm on a touch screen (the daily pages have no settings of their own).
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const scored = mode === 'scored';
  const onChange = useCallback(
    (snap: MatchSnapshot) => {
      if (scored && snap.hand.phase.kind !== 'scoring') writeJson(spec.progressKey, { key: deal.key, snap });
    },
    [scored, deal.key, spec],
  );
  const { match, hand, submit, trickHoldActive, takeBackKind, takeBack } = useMatch({
    def,
    seats: SEATS,
    // The bots' streams come from the day's seed: the same deal plays out the
    // same way for everyone who makes the same moves.
    seed: deal.seed,
    snapshot,
    pauseOnHandEnd: true,
    // Already played today: the deal sits still under the result until a replay.
    paused: mode === 'done',
    onChange,
  });

  // Over once the last trick's beat has been held. The hold starts an effect
  // after the scoring state lands, so wait that moment out (as the dispatch does).
  const quiet = hand.phase.kind === 'scoring' && !trickHoldActive;
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!quiet) return;
    const t = setTimeout(() => setOver(true), 60);
    return () => clearTimeout(t);
  }, [quiet]);
  const result = useMemo(() => (over && field ? resultOf(spec, deal, hand, field) : null), [over, field, spec, deal, hand]);
  useEffect(() => {
    if (scored && result !== null) onResult(result);
    // Once per finished hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- result identity is the trigger
  }, [result]);

  const live = mode !== 'done';
  const bidding = live && hand.phase.kind === 'bidding' && hand.phase.bidder === VIEWER;
  const passing = live && hand.phase.kind === 'passing' && hand.phase.pass.selections[VIEWER] === null;
  const playing = live && hand.phase.kind === 'playing' && hand.phase.currentPlayer === VIEWER;
  const play = (card: Card) => {
    if (playing) submit({ kind: 'play', seat: VIEWER, card });
  };
  const lastTrick = hand.completedTricks.at(-1) ?? null;
  const announcement = useTrickAnnouncer(hand, names);
  const shown = mode === 'done' ? saved : over ? result : null;
  const [dismissed, setDismissed] = useState(false);
  const title = `Daily ${spec.title} #${deal.number}`;

  const pickers = (
    <PhasePickers
      confirm={coarse}
      def={def}
      hand={hand}
      viewerSeat={VIEWER}
      playerNames={names}
      bidding={bidding}
      calling={false}
      onBid={(bid) => {
        if (bidding) submit({ kind: 'bid', seat: VIEWER, bid });
      }}
      onCall={() => {}}
      onTrumpCall={() => {}}
    />
  );
  return (
    <AppShell
      announcement={announcement}
      header={
        <Header gameName={title}>
          <HeaderButton onClick={onLeave}>Leave</HeaderButton>
        </Header>
      }
      banners={
        <p className="mb-3 text-center text-xs uppercase tracking-widest" style={MUTED}>
          {mode === 'scored' ? "Today's deal, the same for everyone · one hand, scored against eight bot tables" : mode === 'done' ? 'Played today' : 'Replay, not scored'}
          {dismissed && shown !== null && (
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
            gameId={spec.id}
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
            {...(bidding && wide ? { decision: pickers } : {})}
          />
        }
        dock={
          <ActionDock
            slip={<TakeBackButton kind={takeBackKind} left={null} onTakeBack={takeBack} />}
            def={def}
            hand={hand}
            viewerSeat={VIEWER}
            playerNames={names}
            passing={passing}
            onPass={(cards) => {
              if (passing) submit({ kind: 'passSelect', seat: VIEWER, cards });
            }}
            canPlay={playing && !trickHoldActive && !over}
            onPlay={play}
            confirm={coarse}
            hint={dimReason(def, hand, VIEWER)}
            {...(bidding && !wide ? { controls: pickers } : {})}
            handInTray={bidding && wide}
          />
        }
        log={<Sidebar def={def} gameId={spec.id} hand={hand} match={match} playerNames={names} viewerSeat={VIEWER} className="space-y-3" oneBoard />}
      />
      {over && shown === null && (
        <p className="mt-3 text-center text-xs uppercase tracking-widest" style={MUTED}>
          {field === null ? 'The other tables could not be played, so this hand is not scored. Reload to try again.' : 'the other tables are still playing…'}
        </p>
      )}
      {shown !== null && !dismissed && (
        <Modal ariaLabel={`Daily ${spec.title} #${shown.number} result`} maxWidth={over ? 920 : 460} onClose={() => setDismissed(true)}>
          <div style={over && wide ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)', gap: '0 28px', alignItems: 'center' } : undefined}>
            <div>
              <ResultCard spec={spec} r={shown} title={`Daily ${spec.title} #${shown.number}${mode === 'replay' ? ' · replay' : ''}`} />
              {mode !== 'replay' && streak.total > 0 && (
                <p className="mt-3 text-center text-sm" style={MUTED}>
                  {[streakText(streak) || 'A new streak starts today', streak.best > streak.current ? `best ${streak.best}` : ''].filter(Boolean).join(' · ')}
                </p>
              )}
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {mode !== 'replay' && (
                  <CopyButton text={handShareLine(spec, shown, pageUrl(spec), streak)} label="share" shareTitle={`Trystero daily ${spec.title}`} className={GOLD_BUTTON} style={GOLD_STYLE} />
                )}
                <button type="button" onClick={onReplay} className={QUIET_BUTTON} style={QUIET_STYLE}>
                  play again (not scored)
                </button>
                <button type="button" onClick={onLeave} className={QUIET_BUTTON} style={QUIET_STYLE}>
                  leave
                </button>
              </div>
              <p className="mt-3 text-center text-xs" style={MUTED}>
                A new deal at midnight. The other tables held the same cards, with a bot in your chair.
              </p>
            </div>
            {over && (
              <div className="mt-4">
                <HandRecap hand={hand} playerNames={names} viewerSeat={VIEWER} />
              </div>
            )}
          </div>
        </Modal>
      )}
    </AppShell>
  );
}

/** The page's own address: where the share line points. */
const pageUrl = (spec: DailyHandSpec): string => `${window.location.origin}${window.location.pathname}?daily=${spec.id}`;

/** The headline (tables beaten), what you did, and the field's scores with your own line in its place. */
function ResultCard({ spec, r, title }: { readonly spec: DailyHandSpec; readonly r: DailyHandResult; readonly title: string }) {
  const marks = fieldRow(spec, r);
  const good = r.beaten * 2 + r.tied > r.field.length;
  return (
    <div className="text-center">
      <div className="text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
        {title}
      </div>
      <div className="mt-2 text-3xl" style={{ color: good ? 'var(--t-gold-bright)' : 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}>
        {standingWords(r)}
      </div>
      <div className="mt-1 text-sm uppercase tracking-widest" style={MUTED}>
        {playedWords(spec, r)}
      </div>
      {/* Every table's score in one row, best first, yours boxed in its place: where the headline came from. */}
      <div className="mt-3 text-xs uppercase tracking-widest" style={MUTED}>
        {spec.lowWins ? 'Points taken at each table, fewest first' : 'Each table’s score, best first'}
      </div>
      <ol className="mt-1 flex flex-wrap items-end justify-center gap-1 text-base" style={{ fontVariantNumeric: 'tabular-nums', listStyle: 'none', padding: 0 }}>
        {marks.map((m, i) => (
          <li
            key={i}
            className="rounded-sm px-2"
            style={m.you ? { border: '2px solid var(--t-gold-bright)', color: 'var(--t-gold-bright)', fontWeight: 700 } : { border: '1px solid var(--t-border-soft)' }}
          >
            {m.you && <span className="block text-xs font-semibold uppercase">you</span>}
            {markText(spec, m.score)}
          </li>
        ))}
      </ol>
    </div>
  );
}
