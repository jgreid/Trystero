// The table's pieces for a co-operative game (The Muted Horn), in one lazy
// chunk: a seat's orders and postcard, the briefing in the middle of the felt
// (the lot, the orders still open, and the viewer's claim or postcard when it
// is their turn), the postcard a courier may still send during play, and the
// lot's board for the score column. All of it reads the public
// `HandState.coop` and asks the def's `CoopProtocol` what is legal, so it is
// the same at a local table and a remote one.

import { useEffect, useState, type ReactNode } from 'react';
import type { Card, Claim, CoopState, GameDef, HandState, SeatIndex, Signal, Task } from '../../core/types.js';
import { maySignal } from '../../core/types.js';
import { SUIT_SYM, sortHandForDisplay } from '../data/cardLabels.js';
import { cardWords, orderWords, ordersOf } from '../data/coop.js';
import { cardPlayed, markTurn, orderAsk, orderKey, orderMeaning, postcardWords } from '../data/coopWords.js';
import { MiniCard } from './MiniCard.js';
import { PlayingCard } from './PlayingCard.js';
import { PostHorn } from './PostHorn.js';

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

const cap = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

const STATUS_MARK: Readonly<Record<Task['status'], string>> = { open: '', done: '✓', failed: '✗' };

/** An order's words beside its card chips: the card is drawn, so it is not also spelled out. */
function beside(task: Task, all?: readonly Task[]): string {
  switch (task.kind) {
    case 'letter':
      return markTurn(task, all);
    case 'handDelivery':
      return 'must win';
    case 'hornOne':
      return 'must win a letter';
    case 'bundle':
      return 'together';
    case 'deadDrop':
      return 'thrown away';
    case 'turnedUp':
      return task.card ? 'turned up' : `the first ${task.suit ? SUIT_SYM[task.suit as keyof typeof SUIT_SYM] : ''} led`;
    default:
      return orderWords(task);
  }
}

/** One order: its card, its words, and how it stands. */
function Order({ task, tricks, all }: { readonly task: Task; readonly tricks?: number; /** The lot's orders: a numbered letter is said against the letter it is tied to. */ readonly all?: readonly Task[] }) {
  const words = beside(task, all);
  // A letter (a turned-up one and a bundle too) is won: the verb comes before the card, "wins 7♥ first", "wins the first ♣ led".
  const wins = task.owner !== null && (task.kind === 'letter' || task.kind === 'turnedUp' || task.kind === 'bundle');
  const counting = task.kind === 'count' && task.status === 'open' && tricks !== undefined;
  return (
    <span
      // An order that is words alone ("wins the first ♥ led") may break across two lines in a narrow seat; one with a card keeps to its line.
      className={`t-order inline-flex items-center gap-1 text-base font-semibold ${task.card ? 'whitespace-nowrap leading-none' : 'flex-wrap justify-center leading-tight'}`}
      data-status={task.status}
      title={`${orderWords(task)}: ${orderMeaning(task)}`}
      style={{ ...OUTFIT, color: task.status === 'failed' ? 'var(--t-red)' : task.status === 'done' ? 'var(--t-text-2)' : 'var(--t-gold-bright)' }}
    >
      {wins && <span>wins</span>}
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

/**
 * A postcard still in its sender's hand: the card shown and what it said. It
 * is drawn as a postcard (cream paper, ink, handwriting, a stamp in the
 * corner, a slight tilt) so that what a courier has told the table is never
 * mistaken for an order, which is gold type on the felt.
 */
function Postcard({ signal }: { readonly signal: Signal }) {
  const said = postcardWords(signal);
  // In the sender's voice: "I hold 9♠, my highest", "I hold 9♠, 3 in the suit".
  // A phone's row keeps the one word that matters ("lowest"); wider, it is a sentence ("my lowest").
  const [lead, word, tail] = signal.count !== undefined ? ['', `${signal.count}`, ' in the suit'] : signal.tag === 'only' ? ['my ', 'only', ' one'] : signal.tag === 'middle' ? ['a ', 'middle', ' one'] : signal.tag ? ['my ', signal.tag, ''] : ['', '', ''];
  return (
    <span
      className="t-postcard inline-flex items-center gap-1 whitespace-nowrap leading-none"
      role="img"
      aria-label={`Postcard: holds ${cardWords(signal.card)}${said ? ` (${said})` : ''}`}
      title={`Postcard: holds ${cardWords(signal.card)}${said ? ` (${said})` : ''}`}
      style={{ padding: '2px 4px 2px 8px', background: '#f1e6c8', color: '#2b2118', border: '1px solid #b9a36c', borderRadius: 2, boxShadow: '1px 2px 0 rgba(0,0,0,0.45)', transform: 'rotate(-1.5deg)' }}
    >
      <span aria-hidden="true" className="t-pc-lead t-hide-phone text-lg font-bold italic" style={{ fontFamily: 'Cormorant Garamond, serif' }}>
        I hold
      </span>
      <span aria-hidden="true" className="inline-flex"><MiniCard card={signal.card} /></span>
      {word && (
        <span aria-hidden="true" className="text-lg font-bold italic" style={{ fontFamily: 'Cormorant Garamond, serif' }}>
          {lead && <span className="t-hide-phone">{lead}</span>}
          {word}
          {tail && <span className={signal.count !== undefined ? undefined : 't-hide-phone'}>{tail}</span>}
        </span>
      )}
      {/* The stamp is the postcard's flourish: a phone's row has no room for it (the cream paper says postcard by itself). */}
      <span aria-hidden="true" className="t-hide-phone inline-flex items-center justify-center" style={{ alignSelf: 'flex-start', marginLeft: 2, border: '1px dashed #8a6f3a', color: '#8a2a2a', width: '1.1rem', height: '1.3rem' }}>
        <PostHorn size={12} />
      </span>
    </span>
  );
}

/** At a seat: the orders it took and the postcard it sent (until that card is played). */
export function SeatOrders({ hand, seat, tricks, own = false }: { readonly hand: HandState; readonly seat: SeatIndex; readonly tricks: number; /** The viewer's own seat: in play their orders are written out in sentences (`MyOrders`). */ readonly own?: boolean }) {
  const coop = hand.coop;
  if (!coop) return null;
  const cards = (coop.signals[seat] ?? []).filter((s) => !cardPlayed(hand, s.card));
  // The viewer's own seat, in play: their orders written out, and the table's (see MyOrders).
  if (own && hand.phase.kind === 'playing') {
    return (
      <span className="t-seat-orders flex flex-col items-center gap-1" style={{ flexBasis: '100%' }}>
        <MyOrders hand={hand} seat={seat} />
        {cards.map((s) => (
          <Postcard key={s.card.id} signal={s} />
        ))}
      </span>
    );
  }
  const orders = ordersOf(coop, seat);
  if (orders.length === 0 && cards.length === 0) return null;
  return (
    <span className="t-seat-orders flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {orders.map((t, i) => (
        <Order key={i} task={t} tricks={tricks} all={coop.tasks} />
      ))}
      {cards.map((s) => (
        <Postcard key={s.card.id} signal={s} />
      ))}
    </span>
  );
}

/** One order written out to the courier who must meet it: mark, words, the cards it names, words. */
function Ask({ task, tricks, all }: { readonly task: Task; readonly tricks?: number; readonly all?: readonly Task[] }) {
  const [before, after] = orderAsk(task, tricks, all);
  const colour = task.status === 'failed' ? 'var(--t-red)' : task.status === 'done' ? 'var(--t-text-2)' : 'var(--t-gold-bright)';
  return (
    <li className="flex flex-wrap items-center justify-center gap-x-1 font-semibold leading-tight" data-status={task.status} style={{ ...OUTFIT, color: colour }}>
      {before && <span>{before}</span>}
      {task.card && <Chip card={task.card} faded={task.status === 'done'} />}
      {task.also && <Chip card={task.also} faded={task.status === 'done'} />}
      {after && <span>{after}</span>}
      {task.status !== 'open' && <span style={{ whiteSpace: 'nowrap' }}>{task.status === 'done' ? '✓ met' : '✗ lost'}</span>}
    </li>
  );
}

/**
 * At the viewer's own seat during play: what they must do this lot, in whole
 * sentences. The one place a courier reads their own orders, so it is on the
 * felt at every width (a phone draws the viewer's seat for this and nothing
 * else). Where there is no score column (a phone, an upright tablet) it says
 * what the whole table carries too; beside the column, the board there does.
 */
export function MyOrders({ hand, seat }: { readonly hand: HandState; readonly seat: SeatIndex }) {
  const coop = hand.coop;
  if (!coop || hand.phase.kind !== 'playing') return null;
  const mine = ordersOf(coop, seat);
  const table = coop.tasks.filter((t) => t.owner === null && !t.claimable);
  const tricks = hand.completedTricks.filter((t) => t.winner === seat).length;
  return (
    <ul className="t-my-orders m-0 flex list-none flex-col p-0" aria-label="Your orders" style={{ maxWidth: 'min(100%, 21rem)', gap: 2, fontSize: 'clamp(1rem, 4.4vw, 1.125rem)' }}>
      {mine.length === 0 ? (
        <li className="text-center font-semibold leading-tight" style={{ ...OUTFIT, color: 'var(--t-text)' }}>
          No order of your own
        </li>
      ) : (
        mine.map((t, i) => <Ask key={i} task={t} tricks={tricks} all={coop.tasks} />)
      )}
      {/* What the whole table carries, in one line of few words ("An Ace or a 2 must win · 7♣ thrown away"): a
          sentence each stood four lines tall over a phone's hand and pushed the trick under it. Beside the score
          column the board there says these, in sentences, and this line is not drawn (play.css). */}
      {table.length > 0 && (
        <li className="t-everyone flex flex-wrap items-center justify-center gap-x-2 font-semibold leading-tight" style={{ ...OUTFIT, color: 'var(--t-text)' }}>
          <span className="text-sm uppercase" style={{ color: 'var(--t-text-2)', letterSpacing: '0.08em' }}>Everyone</span>
          {table.map((t, i) => (
            <span key={i} className="inline-flex items-center gap-1 whitespace-nowrap" data-status={t.status} title={orderMeaning(t)} style={{ color: t.status === 'failed' ? 'var(--t-red)' : t.status === 'done' ? 'var(--t-text-2)' : undefined }}>
              {i > 0 && <span aria-hidden="true">·</span>}
              {t.card && <Chip card={t.card} faded={t.status === 'done'} />}
              {t.also && <Chip card={t.also} faded={t.status === 'done'} />}
              {beside(t)}
              {t.status !== 'open' && <span aria-label={t.status === 'done' ? 'met' : 'lost'} role="img">{STATUS_MARK[t.status]}</span>}
            </span>
          ))}
        </li>
      )}
    </ul>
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
            <li key={i}><Order task={t} all={coop.tasks} /></li>
          ))}
        </ul>
      )}
      {/* On a narrow screen this panel stands where the seats were: it says who holds which order (play.css hides it on the felt). */}
      {coop.tasks.some((t) => t.owner !== null) && (
        <ul className="t-briefing-taken flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {coop.tasks.filter((t) => t.owner !== null).map((t, i) => (
            <li key={i} className="inline-flex items-center gap-1.5 text-base" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
              <Order task={t} all={coop.tasks} />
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
      {/* Read where the orders are taken; a lot that deals every order (nothing to take) has no such step, so there it is read with the postcards. */}
      {(hand.phase.step === 'claim' || !coop.tasks.some((t) => t.claimable)) && <OrderKey tasks={coop.tasks} stage={coop.stage ?? 0} />}
    </div>
  );
}

/** Where the kinds of order this player has met are kept: kind → the first stage it was dealt at. */
const MET_KEY = 'trystero:orders-met';

function kindsMet(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(MET_KEY) ?? '{}');
    return raw !== null && typeof raw === 'object' ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * What the kinds of order in this lot ask. A kind this player has not met is
 * said outright, a line each (and again each time that lot is dealt, until it
 * is cleared and the kind turns up in another); the kinds they know wait
 * behind one quiet line. So a new order is explained where it is first dealt,
 * on a touch screen too (it has no hover to ask an order what it means), and
 * a table that knows its orders is not read the rules again.
 */
function OrderKey({ tasks, stage }: { readonly tasks: readonly Task[]; readonly stage: number }) {
  const key = orderKey(tasks);
  const [met] = useState(kindsMet);
  useEffect(() => {
    const now = kindsMet();
    const unmet = key.filter((k) => now[k.kind] === undefined);
    if (unmet.length === 0) return;
    try {
      window.localStorage.setItem(MET_KEY, JSON.stringify({ ...now, ...Object.fromEntries(unmet.map((k) => [k.kind, stage])) }));
    } catch {
      // No storage: every kind is said outright every time.
    }
    // Once a briefing: the lot's kinds do not change while it is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  const fresh = key.filter((k) => met[k.kind] === undefined || met[k.kind] === stage);
  const known = key.filter((k) => !fresh.includes(k));
  const line = (k: (typeof key)[number]): ReactNode => (
    <li key={k.kind} className="text-sm leading-snug" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
      <span className="font-semibold" style={{ color: 'var(--t-text)' }}>{k.name}.</span> {k.asks}
    </li>
  );
  return (
    <>
      {fresh.length > 0 && (
        <ul className="t-order-key m-0 flex w-full list-none flex-col gap-1 p-0 text-left" aria-label="New this lot">
          {fresh.map(line)}
        </ul>
      )}
      {known.length > 0 && (
        <details className="t-order-key w-full text-left">
          <summary className="cursor-pointer text-center text-sm font-semibold" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
            {fresh.length > 0 ? 'The other orders' : 'What the orders ask'}
          </summary>
          <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">{known.map(line)}</ul>
        </details>
      )}
    </>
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
      <span>{cap(beside(task, coop.tasks)) || 'Letter'}</span>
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
    </>
  );
}

/** The viewer's cards that may go on a postcard, each with what it would say. */
function PostcardChoice({ def, hand, seat, onSignal, hold, onHold }: { readonly def: GameDef; readonly hand: HandState; readonly seat: SeatIndex; readonly onSignal: (card: Card | null) => void; readonly hold: string; readonly onHold?: () => void }) {
  // The whole hand, in its own order: the cards that may be shown carry what the postcard would say of them, and
  // the rest (the Horns) lie among them dimmed. So this row stands in for the hand while the choice is open
  // (play.css hides the fan under it): the hand is not drawn twice, and nothing is pushed off a phone's screen.
  const open = new Set((def.coop?.signalable(hand, seat) ?? []).map((c) => c.id));
  const cards = sortHandForDisplay(hand.hands[seat] ?? []);
  // A phone's dock, or a long hand (thirteen cards at a table of three), takes small cards; otherwise reading size.
  const roomy = cards.length <= 10 && (typeof window === 'undefined' || window.innerWidth >= 480);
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
      <div className="t-postcard-pick flex flex-wrap items-start justify-center gap-x-2 gap-y-2">
        {cards.map((card) => {
          const can = open.has(card.id);
          const says = can ? (def.coop?.signalSays?.(hand, seat, card) ?? {}) : {};
          const word = says.tag ?? (says.count !== undefined ? `${says.count} held` : '');
          return (
            <span key={card.id} className="flex min-w-11 flex-col items-center gap-1" style={can ? undefined : { opacity: 0.55 }}>
              <PlayingCard card={card} size={roomy ? 'md' : 'sm'} verb={`Show${word ? ` as ${word}` : ''}`} {...(can ? { onClick: (c: Card) => onSignal(c) } : { disabled: true })} />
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
        {/* One already on the table (two each: Beginner, or a lot dealt with more): say this is another. */}
        <span>Send <span className="t-wide-word">{(coop.signals[viewerSeat]?.length ?? 0) > 0 ? 'another ' : 'your '}</span>postcard</span>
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

/**
 * The score column's board. Beside the felt it says what the felt does not:
 * what the whole table carries, in sentences, and the lot's rule. The
 * couriers' own orders are at their seats, so the column does not list them
 * again (play.css; 2026-12-26, "each thing once"). A sheet with no felt
 * beside it (a phone's Scores, the hand summary, the daily page) is the whole
 * list: every order with its courier, and the sitting so far.
 */
export function OrdersBoard({ def, hand, playerNames, viewerSeat, sitting, bare = false }: { readonly bare?: boolean; readonly def: GameDef; readonly hand: HandState; readonly playerNames: Names; readonly viewerSeat: SeatIndex; readonly sitting?: { readonly cleared: number; readonly target: number; readonly attempt: number } }) {
  const coop = hand.coop;
  if (!coop) return null;
  const [title, , rule] = def.coop?.brief?.(hand) ?? [];
  const owner = (t: Task): string => (t.owner === null ? (t.claimable ? 'open' : 'the table') : t.owner === viewerSeat ? 'you' : (playerNames[t.owner] ?? ''));
  const shared = coop.tasks.filter((t) => t.owner === null && !t.claimable);
  const says = !bare && hand.phase.kind !== 'briefing';
  return (
    <section className="t-orders-board rounded-lg border p-3" aria-label="Orders" data-own={shared.length > 0 || (rule !== undefined && rule !== '') || (sitting?.attempt ?? 1) > 1 ? '' : undefined} style={{ background: 'var(--t-panel-soft)', borderColor: 'var(--t-border-soft)' }}>
      <h3 className="t-ob-list text-sm font-semibold uppercase" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em', ...OUTFIT }}>
        {title ?? 'Orders'}
      </h3>
      {/* An order a line, read from its card: the card, whose it is beside it, what was asked of it, and how it
          stands. The card is the order, so it leads and is never faded; the courier's name is next to it, not
          across the box; "wins" is not said on every line (the key on the briefing says what a letter asks). */}
      <ul className="t-orders t-ob-list mt-2 grid items-center" style={{ gridTemplateColumns: 'auto auto auto auto', justifyContent: 'start', columnGap: '0.6rem', rowGap: '0.3rem' }}>
        {coop.tasks.map((t, i) => {
          const words = beside(t, coop.tasks);
          const cards = [t.card, t.also].filter((c): c is Card => c !== undefined);
          const tone = t.status === 'failed' ? 'var(--t-red)' : 'var(--t-text)';
          return (
            <li key={i} className="contents" data-status={t.status} title={`${orderWords(t)}: ${orderMeaning(t)}`}>
              <span className="inline-flex">{cards.map((c) => <Chip key={c.id} card={c} />)}</span>
              <span className="text-base font-semibold" style={{ color: t.owner === viewerSeat ? 'var(--t-gold-bright)' : tone, ...OUTFIT }}>
                {owner(t)}
              </span>
              <span className="min-w-0 text-base" style={{ color: t.status === 'failed' ? 'var(--t-red)' : 'var(--t-text-2)', ...OUTFIT }}>
                {words}
              </span>
              <span className="text-base font-semibold" style={{ color: tone, ...OUTFIT }}>
                {t.status !== 'open' && <span aria-label={t.status === 'done' ? 'met' : 'lost'} role="img">{STATUS_MARK[t.status]}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Beside the felt: what everyone carries, a sentence each, under one heading. */}
      {says && shared.length > 0 && (
        <div className="t-ob-everyone">
          <h3 className="text-sm font-semibold uppercase" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.08em', ...OUTFIT }}>
            Everyone
          </h3>
          <ul className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0 text-base" aria-label="For the whole table">
            {shared.map((t, i) => {
              // One running sentence, its card in the line ("6♣ must be thrown away on a trick led in another suit"):
              // the column is narrow, and a card on a line of its own read as a second order.
              const [before, after] = orderAsk(t);
              return (
                <li key={i} className="font-semibold leading-snug" data-status={t.status} style={{ ...OUTFIT, color: t.status === 'failed' ? 'var(--t-red)' : t.status === 'done' ? 'var(--t-text-2)' : 'var(--t-text)' }}>
                  {before} {[t.card, t.also].map((c) => c && <span key={c.id} className="inline-flex align-middle"><MiniCard card={c} faded={t.status === 'done'} /></span>)} {after}
                  {t.status !== 'open' && <span className="whitespace-nowrap"> {t.status === 'done' ? '✓ met' : '✗ lost'}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!bare && coop.aside && <div className="mt-2"><DeadLetter coop={coop} /></div>}
      {/* While the briefing is on the felt it says the lot's rule; the board says it once the briefing has gone. */}
      {rule && says && (
        <p className="t-ob-rule mt-2 text-base leading-snug" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {rule}
        </p>
      )}
      {sitting && (
        <p className="mt-2 text-sm" style={{ color: 'var(--t-text-2)', ...OUTFIT }}>
          {/* The goal bar counts the lots still to go: the column leaves the count to it and says only a second attempt. */}
          <span className="t-ob-list">{sitting.target > 1 ? `${sitting.cleared} of ${sitting.target} lots cleared this sitting` : 'One lot'}{sitting.attempt > 1 ? ' · ' : ''}</span>
          {sitting.attempt > 1 ? `attempt ${sitting.attempt}` : ''}
        </p>
      )}
    </section>
  );
}
