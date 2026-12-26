// The Muted Horn at the table: the briefing panel (the lot, the orders still
// open as buttons, the postcard choice with what each card would say and the
// way out above the cards), the orders by each seat and in the score column,
// the viewer's own orders written out at their seat and a postcard drawn as one,
// what the whole table carries said once (sentences in the column, a short line at the seat),
// the goal bar's words through a lot, the hand summary for a lot cleared and
// a lot lost (no seat columns, the right way on), the stage a table has
// reached in the saved settings, and the lot's postcard sentence under the
// house rules; the words of a numbered letter beside a free one, and the key
// that says what a kind of order asks the first time it is dealt. Hands are real deals played by the legal fallback, so every
// assertion holds for whatever that deal turns out to be.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Briefing, OrdersBoard, SeatOrders } from '../../src/ui/components/CoopTable.js';
import { GoalBar } from '../../src/ui/components/GoalBar.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { goalLine, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { orderWords } from '../../src/ui/data/coop.js';
import { failureWords, markTurn, orderAsk, orderKey } from '../../src/ui/data/coopWords.js';
import { packMap } from '../../src/ui/data/packMap.js';
import { DEFAULT_SETTINGS, stagePlace, withStageAt, withStageCleared } from '../../src/ui/data/persistence.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { fallbackMove } from '../../src/core/botMove.js';
import { atSeats } from '../../src/core/types.js';
import { mutedHorn } from '../../src/games/index.js';
import { MH_EASY, MH_HARD } from '../../src/games/mutedHorn.js';
import { LOTS } from '../../src/games/mutedHornLots.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { GameDef, HandState, MatchState, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

const actor = (s: HandState): SeatIndex | null =>
  s.phase.kind === 'briefing' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : null;

function deal(seed: number, options: Parameters<typeof makeMatch>[1] = {}, def: GameDef = mutedHorn): { match: MatchState; hand: HandState } {
  const match = makeMatch(def, options);
  return { match, hand: dealHand(def, match, mulberry32(seed)) };
}

/** Play the legal fallback until `stop` says so (or the hand is scored). */
function run(hand: HandState, stop: (s: HandState) => boolean = () => false, def: GameDef = mutedHorn): HandState {
  let s = hand;
  for (let i = 0; i < 200 && s.phase.kind !== 'scoring' && !stop(s); i++) {
    const seat = actor(s)!;
    s = applyMove(def, s, fallbackMove(def, s, seat)!);
  }
  return s;
}

const input = (hand: HandState, viewerSeat: SeatIndex = 0): GoalInput => ({
  gameId: 'mutedHorn',
  def: mutedHorn,
  hand,
  viewerSeat,
  playerNames: NAMES,
  tricksWon: [0, 1, 2, 3].map((s) => hand.completedTricks.filter((t) => t.winner === s).length) as [number, number, number, number],
  match: { scores: [0, 0, 0, 0], target: 7 },
});

/** A scored hand with the wanted result, searched over seeds (the fallback clears some lots and loses others). */
function scored(result: 'won' | 'lost', lot = 1): { match: MatchState; hand: HandState } {
  for (let seed = 1; seed < 200; seed++) {
    const { match, hand } = deal(seed, { aux: mutedHorn.coop!.stages!.startAt(lot) });
    const end = run(hand);
    if (end.coop?.result === result) return { match, hand: end };
  }
  throw new Error(`no ${result} hand found`);
}

describe('the briefing', () => {
  it('names the lot and offers each open order to the courier whose turn it is', () => {
    const { hand } = deal(5);
    if (hand.phase.kind !== 'briefing') throw new Error('not briefing');
    const me = hand.phase.toAct;
    const onClaim = vi.fn();
    render(<Briefing def={mutedHorn} hand={hand} viewerSeat={me} playerNames={NAMES} live onClaim={onClaim} onSignal={vi.fn()} />);
    expect(screen.getByText('Lot 1: The short walk')).toBeTruthy();
    expect(screen.getByText('Take an order')).toBeTruthy();
    const take = screen.getAllByRole('button', { name: /^Take / });
    expect(take).toHaveLength(hand.coop!.tasks.filter((t) => t.claimable && t.owner === null).length);
    fireEvent.click(take[0]!);
    expect(onClaim).toHaveBeenCalledWith(expect.objectContaining({ task: 0 }));
  });

  it('says what a kind of order asks the first time it is dealt, and keeps it behind one line once the player has met it', () => {
    window.localStorage.clear();
    const { hand } = deal(11);
    if (hand.phase.kind !== 'briefing') throw new Error('expected the briefing');
    const props = { def: mutedHorn, hand, viewerSeat: hand.phase.toAct, playerNames: NAMES, live: true, onClaim: () => {}, onSignal: () => {} };
    const first = render(<Briefing {...props} />);
    const fresh = screen.getByRole('list', { name: 'New this lot' });
    expect(within(fresh).getByText('A letter.')).toBeTruthy();
    expect(first.container.querySelector('details')).toBeNull();
    first.unmount();
    // The same lot dealt again (it was lost): still said outright.
    const again = render(<Briefing {...props} />);
    expect(screen.getByRole('list', { name: 'New this lot' })).toBeTruthy();
    again.unmount();
    // Another lot with the same kind: one quiet line to open.
    const later = { ...hand, coop: { ...hand.coop!, stage: 2 } };
    const { container } = render(<Briefing {...props} hand={later} />);
    expect(screen.queryByRole('list', { name: 'New this lot' })).toBeNull();
    const details = container.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toBe('What the orders ask');
    window.localStorage.clear();
  });

  it('shows another courier the open orders without buttons', () => {
    const { hand } = deal(5);
    if (hand.phase.kind !== 'briefing') throw new Error('not briefing');
    const other = ((hand.phase.toAct + 1) % 4) as SeatIndex;
    render(<Briefing def={mutedHorn} hand={hand} viewerSeat={other} playerNames={NAMES} live={false} onClaim={vi.fn()} onSignal={vi.fn()} />);
    expect(screen.getByText(/is choosing from$/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('the postcard choice says what each card would say, bars the Horns, and keeps the way out above the cards', () => {
    const start = run(deal(5).hand, (s) => s.phase.kind === 'briefing' && s.phase.step === 'signal');
    if (start.phase.kind !== 'briefing') throw new Error('no postcard step');
    const me = start.phase.toAct;
    const onSignal = vi.fn();
    const { container } = render(<Briefing def={mutedHorn} hand={start} viewerSeat={me} playerNames={NAMES} live onClaim={vi.fn()} onSignal={onSignal} />);
    const shown = screen.getAllByRole('button', { name: /^Show / });
    expect(shown).toHaveLength(start.hands[me].filter((c) => c.suit !== 'horn').length);
    for (const b of shown) expect(b.getAttribute('aria-label')).toMatch(/as (highest|lowest|only|middle)/);
    const keep = screen.getByRole('button', { name: 'Keep it for later' });
    expect(keep.compareDocumentPosition(shown[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(keep);
    expect(onSignal).toHaveBeenCalledWith(null);
    // The panel says who holds which order (hidden on the felt by the stylesheet, where the seats say it).
    expect(container.querySelector('.t-briefing-taken')).not.toBeNull();
  });

  it('a table of three shows the dead letter', () => {
    const three = atSeats(mutedHorn, 3);
    const { hand } = deal(5, {}, three);
    expect(hand.coop?.aside).toHaveLength(1);
    render(<Briefing def={three} hand={hand} viewerSeat={0} playerNames={NAMES} live={false} onClaim={vi.fn()} onSignal={vi.fn()} />);
    expect(screen.getByText(/Dead letter, out of play/)).toBeTruthy();
    // And the pack map counts it as seen, once play has begun.
    const playing = run(hand, (s) => s.phase.kind === 'playing', three);
    const aside = playing.coop!.aside![0]!;
    const cell = packMap(three, playing, 0)!.find((r) => r.suit === aside.suit)!.cells.find((c) => c.rank === aside.rank)!;
    expect(cell.unseen).toBe(0);
  });
});

describe('orders at the table', () => {
  const playing = run(deal(5).hand, (s) => s.phase.kind === 'playing');
  const owner = playing.coop!.tasks[0]!.owner!;

  it('a seat shows the orders it holds, and the goal bar counts them', () => {
    const { container } = render(<SeatOrders hand={playing} seat={owner} tricks={0} />);
    expect(container.querySelectorAll('.t-order')).toHaveLength(playing.coop!.tasks.filter((t) => t.owner === owner).length);
    const line = goalLine(input(playing, owner));
    expect(line.title).toBe('Lot 1: The short walk · 0 of 1 order met');
    expect(line.progress).toEqual({ have: 0, need: 1 });
    // In play the viewer's orders are written out at their own seat, so the facts line does not repeat them.
    expect(line.details.join(' ')).not.toContain('Yours:');
    expect(seatStat(input(playing), owner)).toBe(orderWords(playing.coop!.tasks[0]!));
  });

  it("the viewer's own seat writes their orders out in sentences, and says so when they hold none", () => {
    render(<SeatOrders hand={playing} seat={owner} tricks={0} own />);
    const mine = screen.getByRole('list', { name: 'Your orders' });
    const [before] = orderAsk(playing.coop!.tasks[0]!);
    expect(before).toBe('Win the trick with');
    expect(within(mine).getByText(before)).toBeTruthy();
    expect(mine.querySelectorAll('.t-order')).toHaveLength(0);
    const idle = ([0, 1, 2, 3] as const).find((s) => playing.coop!.tasks.every((t) => t.owner !== s))!;
    render(<SeatOrders hand={playing} seat={idle} tricks={0} own />);
    expect(screen.getByText('No order of your own')).toBeTruthy();
  });

  it('says an order to its courier in a sentence, whatever its kind', () => {
    const base = { owner: 0 as SeatIndex, claimable: true, status: 'open' as const };
    const card = playing.coop!.tasks[0]!.card!;
    expect(orderAsk({ ...base, kind: 'letter', card, mark: 'first' })).toEqual(['Win the trick with', 'before any other letter']);
    expect(orderAsk({ ...base, kind: 'letter', card, mark: 'last' })).toEqual(['Win the trick with', 'after every other letter']);
    expect(orderAsk({ ...base, kind: 'letter', card, mark: 2 })).toEqual(['Win the trick with', 'second of the letters']);
    expect(orderAsk({ ...base, kind: 'count', value: 1 }, 0)).toEqual(['Win exactly 1 trick', '(you have 0)']);
    expect(orderAsk({ ...base, kind: 'lieLow' })[0]).toBe('Win no trick at all');
    expect(orderAsk({ ...base, kind: 'handDelivery', card, owner: null })).toEqual(['', 'must itself win a trick']);
  });

  it('a numbered letter beside a free one names the letter it is tied to, not a place in the whole night', () => {
    // No. 1 need only come before No. 2: with a third letter free, "first" would say it must come before that one too.
    const [a, b, c] = playing.hands.flat().filter((x) => x.suit !== 'horn');
    const letter = (card: typeof a, mark?: number) => ({ kind: 'letter', card: card!, owner: 0 as SeatIndex, claimable: true, status: 'open' as const, ...(mark !== undefined ? { mark } : {}) });
    const loose = [letter(a, 1), letter(b, 2), letter(c)];
    expect(markTurn(loose[0]!, loose)).toMatch(/^before \S+$/);
    expect(markTurn(loose[1]!, loose)).toMatch(/^after \S+$/);
    expect(markTurn(loose[2]!, loose)).toBe('');
    expect(orderAsk(loose[1]!, 0, loose)[1]).toBe(markTurn(loose[1]!, loose));
    // Every letter numbered: the numbers are places, and the words say so.
    const chain = [letter(a, 1), letter(b, 2), letter(c, 3)];
    expect(chain.map((t) => markTurn(t, chain))).toEqual(['first', 'second', 'third']);
    expect(orderAsk(chain[2]!, 0, chain)[1]).toBe('third of the letters');
  });

  it('the key names each kind of order in a lot once, and a postmark as a kind of its own', () => {
    const base = { owner: null, claimable: true, status: 'open' as const };
    const card = playing.coop!.tasks[0]!.card!;
    const key = orderKey([{ ...base, kind: 'letter', card }, { ...base, kind: 'letter', card, mark: 'first' }, { ...base, kind: 'lieLow' }, { ...base, kind: 'count', value: 2 }]);
    expect(key.map((k) => k.kind)).toEqual(['letter', 'mark', 'lieLow', 'count']);
    expect(key.every((k) => k.name.length > 0 && k.asks.endsWith('.'))).toBe(true);
  });

  it('a seat that must win a turned-up letter says so with its verb', () => {
    const coop = { ...playing.coop!, tasks: [{ kind: 'turnedUp', suit: 'clubs' as const, owner, claimable: true, status: 'open' as const }] };
    const { container } = render(<SeatOrders hand={{ ...playing, coop }} seat={owner} tricks={0} />);
    expect(container.querySelector('.t-order')!.textContent).toBe('winsthe first ♣ led');
  });

  it('a postcard is drawn as a postcard, in the sender\'s voice, apart from the orders', () => {
    const card = playing.hands[owner]![0]!;
    const sent: HandState = { ...playing, coop: { ...playing.coop!, signals: { ...playing.coop!.signals, [owner]: [{ card, tag: 'highest', played: 0 }] } } };
    const { container } = render(<SeatOrders hand={sent} seat={owner} tricks={0} />);
    const post = container.querySelector('.t-postcard')!;
    expect(post.getAttribute('aria-label')).toMatch(/^Postcard: holds .+ \(highest\)$/);
    expect(post.textContent).toContain('I hold');
    expect(post.textContent).toContain('my highest');
    expect(post.classList.contains('t-order')).toBe(false);
  });

  it('the score column lists every order with its courier and the sitting so far', () => {
    render(<OrdersBoard def={mutedHorn} hand={playing} playerNames={NAMES} viewerSeat={owner} sitting={{ cleared: 2, target: 7, attempt: 3 }} />);
    const board = screen.getByRole('region', { name: 'Orders' });
    expect(within(board).getByText('you')).toBeTruthy();
    // The count of lots is the list's own (the goal bar says it beside the felt, play.css): one line, in two parts.
    expect(board.querySelector('p:last-child')!.textContent).toBe('2 of 7 lots cleared this sitting · attempt 3');
  });

  it('the goal bar says the count of orders in words and pips, not in a figure as well', () => {
    const { container } = render(<GoalBar line={goalLine(input(playing, owner))} trick="trick 1 / 10" />);
    expect(container.textContent).toContain('0 of 1 order met');
    expect(container.textContent).not.toContain('0/1');
  });

  it("what the whole table carries is said once: sentences in the score column, a short line at the player's seat", () => {
    // A lot that deals an order to the whole table (hand delivery, small change, dead drop: found by name of kind, not by number).
    const lot = LOTS.findIndex((l, i) => i > 0 && run(deal(5, { aux: mutedHorn.coop!.stages!.startAt(i + 1) }).hand, (h) => h.phase.kind === 'playing').coop!.tasks.some((t) => t.owner === null && !t.claimable)) + 1;
    expect(lot).toBeGreaterThan(0);
    const hand = run(deal(5, { aux: mutedHorn.coop!.stages!.startAt(lot) }).hand, (h) => h.phase.kind === 'playing');
    const shared = hand.coop!.tasks.filter((t) => t.owner === null && !t.claimable);
    const { container } = render(<OrdersBoard def={mutedHorn} hand={hand} playerNames={NAMES} viewerSeat={0} sitting={{ cleared: 0, target: 7, attempt: 1 }} />);
    // The column: one heading, a sentence an order; the list of couriers and the count of lots carry the class the column hides.
    const everyone = within(container.querySelector('.t-ob-everyone') as HTMLElement).getByRole('list', { name: 'For the whole table' });
    expect(everyone.children).toHaveLength(shared.length);
    expect(everyone.textContent).toContain(orderAsk(shared[0]!)[1] || orderAsk(shared[0]!)[0]);
    expect(container.querySelector('ul.t-ob-list')).not.toBeNull();
    expect(container.querySelector('.t-orders-board')!.hasAttribute('data-own')).toBe(true);
    // The seat: the player's own orders, then one line for the table, marked for the column to hide.
    const seat = render(<SeatOrders hand={hand} seat={0} tricks={0} own />).container;
    expect(seat.querySelectorAll('.t-everyone')).toHaveLength(1);
    expect(seat.querySelectorAll('.t-everyone [data-status]')).toHaveLength(shared.length);
  });

  it('a lot with nothing for the whole table and no rule of its own gives the column nothing to say', () => {
    const { container } = render(<OrdersBoard def={mutedHorn} hand={playing} playerNames={NAMES} viewerSeat={owner} sitting={{ cleared: 0, target: 7, attempt: 1 }} />);
    expect(container.querySelector('.t-ob-everyone')).toBeNull();
    expect(container.querySelector('.t-orders-board')!.hasAttribute('data-own')).toBe(Boolean(mutedHorn.coop!.brief!(playing)[2]));
  });
});

describe('the summary of a lot', () => {
  it('a cleared lot: says so and at which attempt, lists the orders, and goes on to the next lot', () => {
    const { match, hand } = scored('won');
    if (hand.phase.kind !== 'scoring') throw new Error('not scored');
    const after = finalizeHand(mutedHorn, hand, match);
    expect(handStory({ gameId: 'mutedHorn', def: mutedHorn, hand, viewerSeat: 0, playerNames: NAMES, match: after })).toBe('Lot 1 cleared at the first attempt');
    expect(goalLine(input(hand)).moment).toEqual({ text: 'Lot cleared', good: true });
    render(<HandSummaryModal gameId="mutedHorn" def={mutedHorn} result={hand.phase.result} match={after} playerNames={NAMES} gameOver={false} winnerSeats={null} hand={hand} onContinue={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Next lot' })).toBeTruthy();
    expect(screen.queryByText('match')).toBeNull();
  });

  it('a lost lot: names the order that lost it and deals the same lot again', () => {
    const { match, hand } = scored('lost', 3);
    if (hand.phase.kind !== 'scoring') throw new Error('not scored');
    const after = finalizeHand(mutedHorn, hand, match);
    expect(after.cumulativeScores.every((n) => n === 0)).toBe(true);
    const why = failureWords(hand, NAMES)!;
    expect(why.length).toBeGreaterThan(0);
    expect(handStory({ gameId: 'mutedHorn', def: mutedHorn, hand, viewerSeat: 0, playerNames: NAMES, match: after })).toBe(`${why}. The same lot is dealt again.`);
    // The third failure running: the summary says the next deal has more postcards.
    const third = { ...after, aux: { ...after.aux, attempts: 3 } };
    expect(handStory({ gameId: 'mutedHorn', def: mutedHorn, hand, viewerSeat: 0, playerNames: NAMES, match: third })).toBe(`${why}. The same lot is dealt again, with more postcards.`);
    render(<HandSummaryModal gameId="mutedHorn" def={mutedHorn} result={hand.phase.result} match={after} playerNames={NAMES} gameOver={false} winnerSeats={null} hand={hand} onContinue={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Deal it again' })).toBeTruthy();
  });

  it('a lost lot says who and by how much, where the order is a count, a split shift or a roll call', () => {
    // The first lost hand of each lot whose failed order is of the kind wanted (the fallback loses most of them).
    const lostBy = (lot: number, kind: string): HandState => {
      for (let seed = 1; seed < 400; seed++) {
        const end = run(deal(seed, { aux: mutedHorn.coop!.stages!.startAt(lot) }).hand);
        if (end.coop?.tasks.find((t) => t.status === 'failed')?.kind === kind) return end;
      }
      throw new Error(`no hand of lot ${lot} lost by ${kind}`);
    };
    const tricks = (hand: HandState, seat: number): number => hand.completedTricks.filter((t) => t.winner === seat).length;
    const count = lostBy(12, 'count');
    const called = count.coop!.tasks.find((t) => t.kind === 'count')!;
    expect(failureWords(count, NAMES)).toMatch(tricks(count, called.owner!) > called.value! ? new RegExp(`called exactly ${called.value} and took ${tricks(count, called.owner!)}$`) : /could no longer reach it$/);
    const split = lostBy(21, 'splitShift');
    const pair = split.coop!.tasks.filter((t) => t.kind === 'splitShift').map((t) => t.owner!);
    const words = failureWords(split, NAMES)!;
    expect(pair.every((seat) => words.toLowerCase().includes(NAMES[seat]!.toLowerCase()))).toBe(true);
    expect(failureWords(lostBy(5, 'rollCall'), NAMES)).toMatch(/left without a trick$|for every courier to win one$/);
  });

  it('the end of a sitting says how many lots, not who won', () => {
    const { hand } = scored('won');
    if (hand.phase.kind !== 'scoring') throw new Error('not scored');
    const after = finalizeHand(mutedHorn, hand, makeMatch(mutedHorn, { targetScore: 1 }));
    expect(after.winners).not.toBeNull();
    render(<HandSummaryModal gameId="mutedHorn" def={mutedHorn} result={hand.phase.result} match={after} playerNames={NAMES} gameOver winnerSeats={after.winners} hand={hand} onContinue={vi.fn()} />);
    expect(screen.getByText('One lot cleared')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New sitting' })).toBeTruthy();
    expect(screen.queryByText(/tie$/)).toBeNull();
  });
});

describe('where a table has got to', () => {
  it('a cleared lot opens the next for good; a replay from the start keeps what was reached', () => {
    let s = DEFAULT_SETTINGS;
    expect(stagePlace(s, 'mutedHorn')).toEqual({ at: 1, reached: 1 });
    s = withStageCleared(s, 'mutedHorn', 1, 21);
    s = withStageCleared(s, 'mutedHorn', 2, 21);
    expect(stagePlace(s, 'mutedHorn')).toEqual({ at: 3, reached: 3 });
    expect(withStageCleared(s, 'mutedHorn', 2, 21)).toBe(s);
    s = withStageAt(s, 'mutedHorn', 1);
    expect(stagePlace(s, 'mutedHorn')).toEqual({ at: 1, reached: 3 });
    s = withStageCleared(s, 'mutedHorn', 1, 21);
    expect(stagePlace(s, 'mutedHorn')).toEqual({ at: 2, reached: 3 });
    // No further than the table has reached, and after the last lot the round starts over.
    expect(stagePlace(withStageAt(s, 'mutedHorn', 9), 'mutedHorn').at).toBe(3);
    expect(stagePlace(withStageCleared(s, 'mutedHorn', 21, 21), 'mutedHorn')).toEqual({ at: 1, reached: 22 });
  });

  it('a match started at a stage deals that lot', () => {
    const { hand } = deal(5, { aux: mutedHorn.coop!.stages!.startAt(9) });
    expect(hand.coop?.stage).toBe(9);
    expect(mutedHorn.coop!.brief!(hand)[0]).toMatch(/^Lot 9: /);
    expect(deal(5, { aux: mutedHorn.coop!.stages!.startAt(99) }).hand.coop?.stage).toBe(mutedHorn.coop!.stages!.count);
  });
});

describe("the lot's postcard sentence", () => {
  const rule = (hand: HandState): string | undefined => mutedHorn.coop!.brief!(hand)[2];
  it('is silent when postcards are as usual, and says what a house rule or a lot changes', () => {
    expect(rule(deal(5).hand)).toBeUndefined();
    expect(rule(deal(5, { houseRules: { [MH_EASY]: true } }).hand)).toBe('This lot, each player may send two postcards.');
    expect(rule(deal(5, { houseRules: { [MH_HARD]: true } }).hand)).toBe('This lot, the whole table shares 2 postcards: once they are sent, nobody may send another.');
    const silent = LOTS.find((l) => l.postcards?.none)!.lot;
    expect(rule(deal(5, { aux: mutedHorn.coop!.stages!.startAt(silent) }).hand)).toBe('No postcards this lot: nobody may show a card.');
  });

  it('offers the postcard from the whole hand: every card once, the Horns shown but not for showing', () => {
    // The choice stands in for the hand (play.css hides the fan under it), so it must hold every card of it.
    const start = run(deal(5).hand, (s) => s.phase.kind === 'briefing' && s.phase.step === 'signal');
    if (start.phase.kind !== 'briefing') throw new Error('no postcard step');
    const seat = start.phase.toAct;
    const onSignal = vi.fn();
    const { container } = render(<Briefing def={mutedHorn} hand={start} viewerSeat={seat} playerNames={['You', 'West', 'North', 'East']} live onClaim={vi.fn()} onSignal={onSignal} />);
    const row = container.querySelector('.t-postcard-pick')!;
    const open = mutedHorn.coop!.signalable(start, seat).length;
    expect(row.children).toHaveLength(start.hands[seat].length);
    expect(within(row as HTMLElement).getAllByRole('button', { name: /^Show/ }).filter((b) => b.getAttribute('aria-disabled') !== 'true')).toHaveLength(open);
  });

  it('does not change as postcards are sent', () => {
    const start = run(deal(5, { houseRules: { [MH_HARD]: true } }).hand, (s) => s.phase.kind === 'briefing' && s.phase.step === 'signal');
    if (start.phase.kind !== 'briefing') throw new Error('no postcard step');
    const seat = start.phase.toAct;
    const sent = applyMove(mutedHorn, start, { kind: 'signal', seat, card: mutedHorn.coop!.signalable(start, seat)[0]! });
    expect(rule(sent)).toBe(rule(start));
  });
});
