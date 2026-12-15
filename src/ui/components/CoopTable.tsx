// The table's pieces for a co-operative game (The Muted Horn), in one lazy
// chunk: a seat's orders and postcard, the briefing in the middle of the felt
// (the lot, the orders still open, and the viewer's claim or postcard when it
// is their turn), the postcard a courier may still send during play, and the
// lot's board for the score column. All of it reads the public
// `HandState.coop` and asks the def's `CoopProtocol` what is legal, so it is
// the same at a local table and a remote one.

import { useState, type ReactNode } from 'react';
import type { Card, Claim, CoopState, GameDef, HandState, SeatIndex, Signal, Task } from '../../core/types.js';
import { maySignal } from '../../core/types.js';
import { sortHandForDisplay } from '../data/cardLabels.js';
import { cardWords, orderWords, ordersOf } from '../data/coop.js';
import { cardPlayed, orderMeaning, postcardWords } from '../data/coopWords.js';
import { MiniCard } from './MiniCard.js';
import { PlayingCard } from './PlayingCard.js';

type Names = readonly string[];

const OUTFIT = { fontFamily: 'Outfit, sans-serif' } as const;
const PANEL = { background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' } as const;
const BUTTON =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-1 text-lg leading-none font-semibold transition-colors hover:bg-(--t-gold) hover:text-[#0a0e1a]';
const BUTTON_STYLE = { background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)', ...OUTFIT } as const;

/** A small card with room on its left (MiniCard overlaps its neighbour by design). */
function Chip({ card, faded = false }: { readonly card: Card; readonly faded?: boolean }) {
  return (
    <span className="inline-flex" style={{ paddingLeft: '0.3rem' }}>
      <MiniCard card={card} faded={faded} />
    </span>
  );
}

const STATUS_MARK: Readonly<Record<Task['status'], string>> = { open: '', done: '✓', failed: '✗' };

/** An order's words beside its card chips: the card is drawn, so it is not also spelled out. */
function beside(task: Task): string {
  switch (task.kind) {
    case 'letter':
      return orderWords(task).split(' ').slice(1).join(' ');
    case 'handDelivery':
      return 'must win';
    case 'hornOne':
      return 'must win a letter';
    case 'bundle':
      return 'together';
    case 'deadDrop':
      return 'thrown away';
    case 'turnedUp':
      return task.card ? 'turned up' : orderWords(task);
    default:
      return orderWords(task);
  }
}

/** One order: its card, its words, and how it stands. */
function Order({ task, tricks }: { readonly task: Task; readonly tricks?: number }) {
  const words = task.kind === 'letter' ? (task.mark === undefined ? '' : beside(task)) : beside(task);
  const counting = task.kind === 'count' && task.status === 'open' && tricks !== undefined;
  return (
    <span
      className="t-order inline-flex items-center gap-1 whitespace-nowrap text-base font-semibold leading-none"
      data-status={task.status}
      title={`${orderWords(task)}: ${orderMeaning(task)}`}
      style={{ ...OUTFIT, color: task.status === 'failed' ? 'var(--t-red)' : task.status === 'done' ? 'var(--t-text-2)' : 'var(--t-gold-bright)' }}
    >
      {task.card && <Chip card={task.card} faded={task.status === 'done'} />}
      {task.also && <Chip card={task.also} faded={task.status === 'done'} />}
      {words && <span>{words}</span>}
      {counting && <span style={{ color: 'var(--t-text-2)' }}>· has {tricks}</span>}
      {task.status !== 'open' && (
        <span aria-label={task.status === 'done' ? 'met' : 'lost'} role="img">
          {STATUS_MARK[task.status]}
        </span>
      )}
    </span>
  );
}

/** A postcard still in its sender's hand: the card shown and what it said. */
function Postcard({ signal }: { readonly signal: Signal }) {
  const said = postcardWords(signal);
  return (
    <span
      className="t-postcard inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1 text-sm leading-none"
      title={`Postcard: holds ${cardWords(signal.card)}${said ? ` (${said})` : ''}`}
      style={{ ...OUTFIT, borderColor: 'var(--t-border-strong)', borderStyle: 'dashed', color: 'var(--t-text)' }}
    >
      <span style={{ color: 'var(--t-text-2)' }}>holds</span>
      <Chip card={signal.card} />
      {said && <span className="font-semibold">{said}</span>}
    </span>
  );
}

/** At a seat: the orders it took and the postcard it sent (until that card is played). */
export function SeatOrders({ hand, seat, tricks }: { readonly hand: HandState; readonly seat: SeatIndex; readonly tricks: number }) {
  const coop = hand.coop;
  if (!coop) return null;
  const orders = ordersOf(coop, seat);
  const cards = (coop.signals[seat] ?? []).filter((s) => !cardPlayed(hand, s.card));
  if (orders.length === 0 && cards.length === 0) return null;
  return (
    <span className="t-seat-orders flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {orders.map((t, i) => (
        <Order key={i} task={t} tricks={tricks} />
      ))}
      {cards.map((s) => (
        <Postcard key={s.card.id} signal={s} />
      ))}
    </span>
  );
}

interface BriefingProps {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: Names;
  /** The viewer is the one to act, and the table is free for a move. */
  readonly live: boolean;
  readonly onClaim: (claim: Claim) => void;
  readonly onSignal: (card: Card | null) => void;
}

/** Three couriers: the card dealt to nobody lies face up, out of play. */
function DeadLetter({ coop }: { readonly coop: CoopState }) {
  if (!coop.aside?.length) return null;
  return (
    <div className="t-dead-letter inline-flex items-center gap-1.5 text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
      Dead letter, out of play
      {coop.aside.map((c) => <Chip key={c.id} card={c} />)}
    </div>
  );
}

/**
 * The briefing, where the trick will be: the lot and what it changes, the
 * orders nobody has taken yet, and the viewer's own choice when it is theirs.
 */
export function Briefing({ def, hand, viewerSeat, playerNames, live, onClaim, onSignal }: BriefingProps) {
  const coop = hand.coop;
  if (!coop || hand.phase.kind !== 'briefing') return null;
  const [title, story, rule] = def.coop?.brief?.(hand) ?? [];
  const actor = hand.phase.toAct;
  const who = playerNames[actor] ?? '';
  return (
    <div className="t-briefing flex flex-col items-center gap-2 overflow-y-auto rounded-xl border px-4 py-3 text-center" data-step={hand.phase.step} style={{ ...PANEL, maxWidth: '48rem', maxHeight: '100%' }}>
      {title && (
        <div className="text-sm font-semibold uppercase" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em', ...OUTFIT }}>
          {title}
        </div>
      )}
      {story && (
        <div className="t-briefing-story text-xl italic leading-snug" style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}>
          {story}
        </div>
      )}
      {rule && (
        <div className="text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {rule}
        </div>
      )}
      <DeadLetter coop={coop} />
      {/* What nobody takes because everybody carries it: a hand delivery, the small change, a rule for the night. */}
      {coop.tasks.some((t) => t.owner === null && !t.claimable) && (
        <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1" aria-label="For the whole table">
          <li className="text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>For the whole table</li>
          {coop.tasks.filter((t) => t.owner === null && !t.claimable).map((t, i) => (
            <li key={i}><Order task={t} /></li>
          ))}
        </ul>
      )}
      {/* On a narrow screen this panel stands where the seats were: it says who holds which order (play.css hides it on the felt). */}
      {coop.tasks.some((t) => t.owner !== null) && (
        <ul className="t-briefing-taken flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {coop.tasks.filter((t) => t.owner !== null).map((t, i) => (
            <li key={i} className="inline-flex items-center gap-1.5 text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
              <Order task={t} />
              {t.owner === viewerSeat ? 'you' : playerNames[t.owner!]}
            </li>
          ))}
        </ul>
      )}
      {hand.phase.step === 'claim' ? (
        <ClaimStep def={def} hand={hand} seat={actor} mine={live && actor === viewerSeat} who={who} onClaim={onClaim} />
      ) : live && actor === viewerSeat ? (
        <PostcardChoice def={def} hand={hand} seat={viewerSeat} onSignal={onSignal} hold="Keep it for later" />
      ) : (
        <div className="text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {actor === viewerSeat ? 'Your postcard' : `${who} may send a postcard`}
        </div>
      )}
    </div>
  );
}

/** The orders still open: buttons for the viewer on turn, a plain list while another courier chooses. */
function ClaimStep({ def, hand, seat, mine, who, onClaim }: { readonly def: GameDef; readonly hand: HandState; readonly seat: SeatIndex; readonly mine: boolean; readonly who: string; readonly onClaim: (claim: Claim) => void }) {
  const coop = hand.coop!;
  const open = coop.tasks.map((task, index) => ({ task, index })).filter(({ task }) => task.claimable && task.owner === null);
  const legal = def.coop?.claims(hand, seat) ?? [];
  const held = new Set(mine ? hand.hands[seat].map((c) => c.id) : []);
  const [counting, setCounting] = useState<number | null>(null);
  const face = (task: Task): ReactNode => (
    <>
      {task.card && <Chip card={task.card} />}
      {task.also && <Chip card={task.also} />}
      <span>{beside(task) || 'Letter'}</span>
      {[task.card, task.also].some((c) => c !== undefined && held.has(c.id)) && <span className="text-sm font-normal" style={{ color: 'var(--t-text-2)' }}>in your hand</span>}
    </>
  );
  const values = counting === null ? [] : legal.filter((c) => c.task === counting && c.value !== undefined).map((c) => c.value!);
  return (
    <>
      <div className="text-base font-semibold" style={{ color: mine ? 'var(--t-gold-bright)' : 'var(--t-text-2)', ...OUTFIT }}>
        {mine ? 'Take an order' : `${who} is choosing from`}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {open.map(({ task, index }) => {
          const claims = legal.filter((c) => c.task === index);
          if (!mine) {
            return (
              <span key={index} className="inline-flex min-h-11 items-center gap-2 rounded-md border px-3 py-1 text-lg font-semibold leading-none" style={{ borderColor: 'var(--t-border-soft)', color: 'var(--t-text)', ...OUTFIT }}>
                {face(task)}
              </span>
            );
          }
          const needsNumber = claims.some((c) => c.value !== undefined);
          return (
            <button
              key={index}
              type="button"
              disabled={claims.length === 0}
              aria-pressed={needsNumber ? counting === index : undefined}
              aria-label={`Take ${orderWords(task)}${claims.length === 0 ? ' (not open to you)' : ''}`}
              title={claims.length === 0 ? 'A courier is still needed to lie low, and it has to be you' : orderMeaning(task)}
              onClick={() => (needsNumber ? setCounting(counting === index ? null : index) : onClaim(claims[0]!))}
              className={claims.length === 0 ? 'inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md border px-3 py-1 text-lg font-semibold leading-none opacity-50' : BUTTON}
              style={claims.length === 0 ? { borderColor: 'var(--t-border-soft)', color: 'var(--t-text-muted)', ...OUTFIT } : BUTTON_STYLE}
            >
              {face(task)}
            </button>
          );
        })}
      </div>
      {mine && counting !== null && (
        <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Tricks to win exactly">
          <span className="text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
            Win exactly
          </span>
          {values.map((v) => (
            <button key={v} type="button" aria-label={`Exactly ${v}`} onClick={() => onClaim({ task: counting, value: v })} className={BUTTON} style={{ ...BUTTON_STYLE, fontVariantNumeric: 'tabular-nums', minWidth: '2.75rem' }}>
              {v}
            </button>
          ))}
        </div>
      )}
      {mine && (
        <div className="text-sm" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          A letter is delivered when its courier wins the trick the card is played to, whoever holds it.
        </div>
      )}
    </>
  );
}

/** The viewer's cards that may go on a postcard, each with what it would say. */
function PostcardChoice({ def, hand, seat, onSignal, hold, onHold }: { readonly def: GameDef; readonly hand: HandState; readonly seat: SeatIndex; readonly onSignal: (card: Card | null) => void; readonly hold: string; readonly onHold?: () => void }) {
  const cards = sortHandForDisplay(def.coop?.signalable(hand, seat) ?? []);
  // A phone's dock, or a long hand (thirteen cards at a table of three), takes small cards; otherwise reading size.
  const roomy = cards.length <= 9 && (typeof window === 'undefined' || window.innerWidth >= 480);
  return (
    <>
      {/* The way out sits beside the question, above the cards: a long hand can never push it out of reach. */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span className="text-base font-semibold" style={{ color: 'var(--t-gold-bright)', ...OUTFIT }}>
          Show one card to the table?
        </span>
        <button type="button" onClick={() => (onHold ? onHold() : onSignal(null))} className={BUTTON} style={BUTTON_STYLE}>
          {hold}
        </button>
      </div>
      <div className="flex flex-wrap items-end justify-center gap-x-2 gap-y-2">
        {cards.map((card) => {
          const says = def.coop?.signalSays?.(hand, seat, card) ?? {};
          const word = says.tag ?? (says.count !== undefined ? `${says.count} held` : '');
          return (
            <span key={card.id} className="flex min-w-11 flex-col items-center gap-1">
              <PlayingCard card={card} size={roomy ? 'md' : 'sm'} verb={`Show${word ? ` as ${word}` : ''}`} onClick={(c) => onSignal(c)} />
              <span className="text-sm font-semibold leading-none" style={{ color: 'var(--t-text)', ...OUTFIT }}>
                {word || ' '}
              </span>
            </span>
          );
        })}
      </div>
    </>
  );
}

/**
 * During play: a courier who still holds a postcard may send it on their own
 * turn, before they play. One quiet button above the hand; it opens the choice.
 */
export function PostcardInPlay({ def, hand, viewerSeat, live, onSignal }: { readonly def: GameDef; readonly hand: HandState; readonly viewerSeat: SeatIndex; readonly live: boolean; readonly onSignal: (card: Card) => void }) {
  const [open, setOpen] = useState(false);
  const coop = hand.coop;
  const can = live && coop !== undefined && hand.phase.kind === 'playing' && hand.phase.currentPlayer === viewerSeat && maySignal(coop, viewerSeat) && (def.coop?.signalable(hand, viewerSeat).length ?? 0) > 0;
  if (!can) return null;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="t-postcard-offer inline-flex min-h-9 cursor-pointer items-center rounded-md border px-3 text-base font-semibold hover:bg-(--t-gold) hover:text-[#0a0e1a]" style={{ ...BUTTON_STYLE, borderColor: 'var(--t-border-strong)', borderStyle: 'dashed' }}>
        <span>Send <span className="t-wide-word">your </span>postcard</span>
      </button>
    );
  }
  return (
    <div className="flex max-w-2xl flex-col items-center gap-2 rounded-xl border px-4 py-3 text-center" style={PANEL}>
      <PostcardChoice
        def={def}
        hand={hand}
        seat={viewerSeat}
        hold="Not now"
        onHold={() => setOpen(false)}
        onSignal={(card) => {
          setOpen(false);
          if (card) onSignal(card);
        }}
      />
    </div>
  );
}

/** The score column's board: the lot, every order with its courier, and the sitting so far. */
export function OrdersBoard({ def, hand, playerNames, viewerSeat, sitting, bare = false }: { readonly bare?: boolean; readonly def: GameDef; readonly hand: HandState; readonly playerNames: Names; readonly viewerSeat: SeatIndex; readonly sitting?: { readonly cleared: number; readonly target: number; readonly attempt: number } }) {
  const coop = hand.coop;
  if (!coop) return null;
  const [title, , rule] = def.coop?.brief?.(hand) ?? [];
  const owner = (t: Task): string => (t.owner === null ? (t.claimable ? 'open' : 'the table') : t.owner === viewerSeat ? 'you' : (playerNames[t.owner] ?? ''));
  return (
    <section className="t-orders-board rounded-lg border p-3" aria-label="Orders" style={{ background: 'var(--t-panel-soft)', borderColor: 'var(--t-border-soft)' }}>
      <h3 className="text-sm font-semibold uppercase" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em', ...OUTFIT }}>
        {title ?? 'Orders'}
      </h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {coop.tasks.map((t, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <Order task={t} />
            <span className="text-base" style={{ color: t.owner === viewerSeat ? 'var(--t-gold-bright)' : 'var(--t-text-2)', ...OUTFIT }}>
              {owner(t)}
            </span>
          </li>
        ))}
      </ul>
      {!bare && coop.aside && <div className="mt-2"><DeadLetter coop={coop} /></div>}
      {rule && !bare && (
        <p className="mt-2 text-sm" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {rule}
        </p>
      )}
      {sitting && (
        <p className="mt-2 text-sm" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {sitting.target > 1 ? `${sitting.cleared} of ${sitting.target} lots cleared this sitting` : 'One lot'}
          {sitting.attempt > 1 ? ` · attempt ${sitting.attempt}` : ''}
        </p>
      )}
    </section>
  );
}
