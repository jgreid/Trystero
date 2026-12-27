// Claude-powered regulars in the browser (src/ui/data/regularsTalk.ts), on
// hands and matches really played by the bots: a finished hand in a line (the
// queen of spades, a moon, a Spades bid and its tricks, and the avoidable plays
// the Coach may speak of, counted from the cards); who gets the last word (the
// Coach after a loss); the request for a match passing the Worker's own validation; the
// notebook kept in localStorage, shown, forgotten a line or whole; a greeting
// said once, "soon" or "later" by the days away; one ask a match; and the
// Claude seat's view, which never holds a card from another hand, with an
// answer that is always one of the legal cards or nothing.

import { beforeEach, describe, expect, it } from 'vitest';
import { applyMove } from '../../src/core/engine.js';
import { BOTS } from '../../src/bots/index.js';
import { PYNCHON_NAMES } from '../../src/bots/regulars.js';
import { GAMES } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { botMove, playMatch, standardRngPool } from '../../src/sim/runner.js';
import type { Card, GameDef, HandState, SeatIndex } from '../../src/core/types.js';
import {
  SOON_DAYS,
  askRegular,
  askSeat,
  cardCode,
  daysBetween,
  firstAsk,
  forget,
  handLine,
  keepReply,
  goodPlays,
  matchRequest,
  matchSummary,
  misplays,
  notebookOf,
  regularsEndpoint,
  scoreLine,
  seatRequest,
  speakerOf,
  takeGreeting,
} from '../../src/ui/data/regularsTalk.js';
import { CARD_RE, CLAUDE_SEAT_NAME, MAX_HAND_LINE_LENGTH, parseMatchRequest, parseSeatRequest } from '../../src/wire/regulars.js';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
});

const [A, B, C] = PYNCHON_NAMES as unknown as [string, string, string];
const NAMES = ['You', A, B, C];
const SEATS = ['human', 'tactician', 'tactician', 'tactician'];
const four = [BOTS.tactician!, BOTS.tactician!, BOTS.tactician!, BOTS.tactician!];
const REPLY = { closing: 'A fair night.', notes: ['2026-12-22, Hearts: you finished second.', 'You hold the queen back.'], soon: 'Back so soon?', later: 'Look who it is.' };

describe('a hand in a line', () => {
  it('tells every Hearts hand of a match: scores for all, and one queen of spades or a moon', () => {
    const run = playMatch(GAMES.hearts, four, 11, { keepHands: true });
    expect(run.handStates.length).toBeGreaterThan(2);
    for (const hand of run.handStates) {
      const line = handLine(GAMES.hearts, hand, NAMES, 0)!;
      expect(line).toMatch(/^Hand \d+\. You: /);
      for (const name of NAMES) expect(line).toContain(`${name}:`);
      expect((line.match(/took the queen of spades|shot the moon/g) ?? []).length).toBe(1);
    }
  });

  it('tells a Spades hand with each bid and the tricks taken', () => {
    const run = playMatch(GAMES.spades, four, 5, { keepHands: true });
    const line = handLine(GAMES.spades, run.handStates[0]!, NAMES, 0)!;
    expect(line).toMatch(/You: bid (nil|\d+), took \d+, [+-]?\d+/);
    const took = [...line.matchAll(/took (\d+)/g)].reduce((a, m) => a + Number(m[1]), 0);
    expect(took).toBe(13);
  });

  it('is nothing for a hand still in play, and falls back to scores for a hand it did not see', () => {
    const hand = dealHand(GAMES.hearts, makeMatch(GAMES.hearts), mulberry32(3));
    expect(handLine(GAMES.hearts, hand, NAMES, 0)).toBeNull();
    expect(scoreLine(2, [4, 0, 22, 0], NAMES, 0)).toBe(`Hand 2. You: +4. ${A}: 0. ${B}: +22. ${C}: 0.`);
  });
});

describe('what the Coach may speak of', () => {
  const c = (suit: string, rank: number) => ({ suit, rank, id: `${suit}-${rank}` }) as Card;
  const trick = (leader: number, cards: Card[], winner: number) => ({ plays: cards.map((card, i) => ({ seat: ((leader + i) % 4) as SeatIndex, card })), winner: winner as SeatIndex, leadSuit: cards[0]!.suit });
  const withTricks = (def: GameDef, tricks: unknown[]) => ({ ...dealHand(def, makeMatch(def), mulberry32(3)), completedTricks: tricks }) as unknown as HandState;

  it('counts a Hearts point trick taken with a duck in hand, and only that', () => {
    const took = trick(1, [c('clubs', 9), c('hearts', 5), c('clubs', 3), c('clubs', 12)], 0); // You (last) beat the 9 with the queen
    const later = trick(0, [c('clubs', 4), c('clubs', 10), c('clubs', 11), c('clubs', 13)], 3); // and held the 4
    expect(misplays(GAMES.hearts, withTricks(GAMES.hearts, [took, later]), 0)).toBe('You took a trick with points while holding a lower card that ducks.');
    // No lower club afterwards: forced, so nothing to say.
    const forced = trick(0, [c('clubs', 14), c('clubs', 10), c('clubs', 11), c('clubs', 13)], 0);
    expect(misplays(GAMES.hearts, withTricks(GAMES.hearts, [took, forced]), 0)).toBe('');
    // No points in the trick: taking it cost nothing.
    const clean = trick(1, [c('clubs', 9), c('diamonds', 5), c('clubs', 3), c('clubs', 12)], 0);
    expect(misplays(GAMES.hearts, withTricks(GAMES.hearts, [clean, later]), 0)).toBe('');
    // Leading is never counted.
    expect(misplays(GAMES.hearts, withTricks(GAMES.hearts, [trick(0, [c('hearts', 14), c('hearts', 2), c('hearts', 3), c('hearts', 4)], 0), trick(0, [c('hearts', 5), c('hearts', 6), c('hearts', 7), c('hearts', 8)], 3)]), 0)).toBe('');
  });

  it('counts a Spades trick trumped from a partner who was winning it, with another card to throw', () => {
    const trumped = trick(1, [c('clubs', 9), c('clubs', 14), c('clubs', 3), c('spades', 2)], 0); // partner (seat 2) had the ace
    const later = trick(0, [c('diamonds', 4), c('diamonds', 10), c('diamonds', 11), c('diamonds', 13)], 3);
    expect(misplays(GAMES.spades, withTricks(GAMES.spades, [trumped, later]), 0)).toBe('You trumped a trick your partner was winning, with a side card in hand.');
    // An opponent was winning: a good ruff.
    const ruff = trick(1, [c('clubs', 14), c('clubs', 9), c('clubs', 3), c('spades', 2)], 0);
    expect(misplays(GAMES.spades, withTricks(GAMES.spades, [ruff, later]), 0)).toBe('');
    // Only spades left: nothing else to play.
    expect(misplays(GAMES.spades, withTricks(GAMES.spades, [trumped, trick(0, [c('spades', 4), c('spades', 10), c('spades', 11), c('spades', 13)], 3)]), 0)).toBe('');
  });

  it('counts what may be praised: a Hearts duck, the queen given away, a Spades ruff of an opponent', () => {
    const duck = trick(1, [c('clubs', 9), c('hearts', 5), c('clubs', 12), c('clubs', 3)], 3); // You (last) stayed under with the 3
    const held = trick(3, [c('clubs', 4), c('clubs', 14), c('clubs', 10), c('clubs', 11)], 0); // holding the ace
    expect(goodPlays(GAMES.hearts, withTricks(GAMES.hearts, [duck, held]), 0)).toBe('You ducked a point trick you could have won.');
    const queen = trick(1, [c('clubs', 9), c('clubs', 5), c('clubs', 12), c('spades', 12)], 3);
    expect(goodPlays(GAMES.hearts, withTricks(GAMES.hearts, [queen]), 0)).toBe('You put the queen of spades on another player.');
    const ruff = trick(1, [c('clubs', 14), c('clubs', 9), c('clubs', 3), c('spades', 2)], 0);
    expect(goodPlays(GAMES.spades, withTricks(GAMES.spades, [ruff]), 0)).toBe('You trumped a trick an opponent was winning.');
    // Trumping a partner's winner is not praised.
    expect(goodPlays(GAMES.spades, withTricks(GAMES.spades, [trick(1, [c('clubs', 9), c('clubs', 14), c('clubs', 3), c('spades', 2)], 0)]), 0)).toBe('');
  });

  it('adds the match up for the Coach, from the hand lines', () => {
    expect(matchSummary('hearts', ['Hand 1. You: took the queen of spades, +19. A: 0. You took 2 tricks with points while holding a lower card that ducks.', 'Hand 2. You: +3. A: took the queen of spades, +16. You ducked a point trick you could have won.']))
      .toBe('Over the match: the queen of spades cost you points in 1 of 2 hands, you took 2 point tricks you could have ducked, and ducked 1 you could have won.');
    // The count is of hands where the queen cost points: a moon shot took her at no cost, and is told apart.
    expect(matchSummary('hearts', ['Hand 1. You: shot the moon, 0. A: +26.', 'Hand 2. You: +3. A: took the queen of spades, +16.']))
      .toBe('Over the match: the queen of spades cost you points in 0 of 2 hands, you took 0 point tricks you could have ducked, and ducked 0 you could have won. You shot the moon in 1, taking the queen at no cost.');
    expect(matchSummary('spades', ['Hand 1. You: bid 3, took 5, +32. A: bid 4, took 4.', 'Hand 2. You: bid 4, took 3, -40.', 'Hand 3. You: bid nil, took 0, +100.']))
      .toBe('Over the match: you made your own bid in 2 of 3 hands and missed it in 1; in 1 you took two or more tricks over it.');
    expect(matchSummary('spades', ['Hand 1. You: +4.'])).toBeNull();
    const run = playMatch(GAMES.spades, four, 5, { keepHands: true });
    const hands = run.handStates.map((h) => handLine(GAMES.spades, h, NAMES, 0)!);
    const asked = matchRequest({ def: GAMES.spades, gameId: 'spades', playerNames: NAMES, seats: SEATS, scores: run.scores, winners: run.winners, hands, record: () => ({ wins: 0, losses: 0, ties: 0 }) })!;
    expect(asked.request.hands.at(-1)).toMatch(/^Over the match: you made your own bid in \d+ of \d+ hands/);
    expect(parseMatchRequest(asked.request).ok).toBe(true);
  });

  it('keeps every line of real matches inside what the Worker accepts', () => {
    for (const def of [GAMES.hearts, GAMES.spades]) {
      const run = playMatch(def, four, 23, { keepHands: true });
      for (const hand of run.handStates) expect(handLine(def, hand, NAMES, 0)!.length).toBeLessThanOrEqual(MAX_HAND_LINE_LENGTH);
    }
  });
});

describe('who has the last word', () => {
  const table = (scores: number[], winners: number[], def = GAMES.hearts) => ({ def, playerNames: NAMES, seats: SEATS, scores, winners });

  it('is the Coach when the player lost: the regular across the table, or the partner', () => {
    const hearts = speakerOf(table([60, 30, 70, 100], [1]))!;
    expect([hearts.seat, hearts.coach]).toEqual([2, true]);
    const spades = speakerOf(table([300, 500, 300, 500], [1, 3], GAMES.spades))!;
    expect([spades.seat, spades.coach]).toEqual([2, true]);
    const asked = matchRequest({ ...table([300, 500, 300, 500], [1, 3], GAMES.spades), gameId: 'spades', hands: ['Hand 1. You: bid 3, took 2, -30.'], record: () => ({ wins: 0, losses: 1, ties: 0 }) })!;
    expect(asked.request.coach).toBe(true);
    expect(parseMatchRequest(asked.request)).toMatchObject({ ok: true, value: { regular: B, coach: true } });
    // A partner speaks only as the Coach.
    expect(parseMatchRequest({ ...asked.request, coach: undefined }).ok).toBe(false);
  });

  it('is the Coach or the best of the beaten when the player won, by the final scores', () => {
    const coached = speakerOf(table([20, 40, 90, 100], [0]))!; // the scores add up even: the Coach's turn
    expect([coached.seat, coached.coach]).toEqual([2, true]);
    const beaten = speakerOf(table([21, 40, 90, 100], [0]))!; // odd: the best of the beaten (low score is better at Hearts)
    expect([beaten.seat, beaten.coach]).toEqual([1, false]);
    const across = speakerOf(table([21, 90, 44, 100], [0]))!; // 21 + 44 is odd // the Coach's chair finished best
    expect([across.seat, across.coach]).toEqual([2, true]);
  });

  it('is one regular for good: the first Coach is kept and followed to whatever chair it has', () => {
    const ask = (names: string[]) => matchRequest({ def: GAMES.hearts, gameId: 'hearts', playerNames: names, seats: SEATS, scores: [60, 30, 70, 100], winners: [1], hands: ['Hand 1. You: +4.'], record: () => ({ wins: 0, losses: 1, ties: 0 }) })!;
    expect(ask(NAMES).request).toMatchObject({ regular: B, coach: true });
    // The same three in other chairs: B is still the Coach.
    expect(ask(['You', B, C, A]).request).toMatchObject({ regular: B, coach: true });
    // B is not here tonight: the chair's regular coaches, and is the Coach from now on.
    const D = PYNCHON_NAMES[3]!;
    expect(ask(['You', A, C, D]).request).toMatchObject({ regular: C, coach: true });
    expect(ask(['You', C, A, D]).request).toMatchObject({ regular: C, coach: true });
    expect(speakerOf({ ...table([60, 30, 70, 100], [1]), coachName: C })!.seat).toBe(3);
  });

  it('is never the player\'s partner on an opponent\'s turn, nor the Claude seat, and needs one person at the table', () => {
    const spades = speakerOf(table([501, 300, 501, 300], [0, 2], GAMES.spades))!;
    expect([1, 3]).toContain(spades.seat);
    expect(spades.standing.find((s) => s.name === B)!.role).toBe('partner');
    const withClaude = speakerOf({ def: GAMES.hearts, playerNames: ['You', CLAUDE_SEAT_NAME, B, C], seats: SEATS, scores: [60, 10, 70, 100], winners: [1] })!;
    expect(withClaude.seat).toBe(2);
    expect(withClaude.standing.some((s) => s.name === CLAUDE_SEAT_NAME)).toBe(false);
    expect(speakerOf({ ...table([1, 2, 3, 4], [0]), seats: ['human', 'human', 'tactician', 'tactician'] })).toBeNull();
    expect(speakerOf({ ...table([1, 2, 3, 4], [0]), seats: ['tactician', 'tactician', 'tactician', 'tactician'] })).toBeNull();
  });
});

describe('the request for a finished match', () => {
  it('is one the Worker accepts, for real matches of both games', () => {
    for (const gameId of ['hearts', 'spades'] as const) {
      const def = GAMES[gameId];
      const run = playMatch(def, four, 21, { keepHands: true });
      const hands = run.handStates.map((h) => handLine(def, h, NAMES, 0)!);
      const asked = matchRequest({ def, gameId, playerNames: NAMES, seats: SEATS, scores: run.scores, winners: run.winners, hands, record: () => ({ wins: 1, losses: 0, ties: 0 }), today: '2026-12-22' })!;
      const parsed = parseMatchRequest(JSON.parse(JSON.stringify(asked.request)));
      expect(parsed.ok ? 'ok' : parsed.error).toBe('ok');
      expect(asked.request.daysSince).toBeNull();
    }
  });

  it('carries the notebook and the days since the last visit, and is nothing for another game', () => {
    keepReply(A, REPLY, '2026-12-19');
    const asked = matchRequest({ def: GAMES.hearts, gameId: 'hearts', playerNames: NAMES, seats: SEATS, scores: [21, 30, 70, 100], winners: [0], hands: ['Hand 1. You: +4.'], record: () => ({ wins: 0, losses: 1, ties: 0 }), today: '2026-12-22' })!;
    expect(asked.request.regular).toBe(A);
    expect(asked.request.notes).toEqual(REPLY.notes);
    expect(asked.request.daysSince).toBe(3);
    // The line said last time goes back with the request, so the next is not the same line.
    expect(asked.request.said).toBe(REPLY.closing);
    expect(parseMatchRequest(asked.request).ok).toBe(true);
    expect(matchRequest({ def: GAMES.euchre, gameId: 'euchre', playerNames: NAMES, seats: SEATS, scores: [10, 4, 10, 4], winners: [0, 2], hands: ['Hand 1.'], record: () => ({ wins: 1, losses: 0, ties: 0 }) })).toBeNull();
  });
});

describe('the notebook is the player\'s', () => {
  it('is kept, read, and forgotten a line at a time or whole', () => {
    expect(notebookOf(A)).toEqual([]);
    keepReply(A, REPLY, '2026-12-22');
    expect(notebookOf(A)).toEqual(REPLY.notes);
    expect(notebookOf(B)).toEqual([]);
    forget(A, 0);
    expect(notebookOf(A)).toEqual([REPLY.notes[1]]);
    // A greeting may have leaned on the forgotten line: it goes too.
    expect(takeGreeting([null, A, B, C], '2026-12-23')).toBeNull();
    forget(A, null);
    expect(notebookOf(A)).toEqual([]);
    expect(store.get('trystero:regulars:v1')).not.toContain(REPLY.notes[1]);
  });

  it('lives under a trystero: key, so Settings → Save carries it', () => {
    keepReply(A, REPLY, '2026-12-22');
    expect([...store.keys()]).toEqual(['trystero:regulars:v1']);
  });

  it('survives a store that holds nonsense', () => {
    store.set('trystero:regulars:v1', '{"regulars":{"x":7,"y":{"notes":"no"}}}');
    expect(notebookOf('x')).toEqual([]);
    expect(notebookOf('y')).toEqual([]);
    store.set('trystero:regulars:v1', 'not json');
    expect(notebookOf(A)).toEqual([]);
  });
});

describe('the greeting', () => {
  it('is said once, by the regular who spoke last, soon or later by the days away', () => {
    keepReply(A, REPLY, '2026-12-10');
    keepReply(B, { ...REPLY, soon: 'You again.', later: 'A stranger!' }, '2026-12-20');
    expect(daysBetween('2026-12-20', '2026-12-22')).toBe(2);
    expect(takeGreeting([null, A, B, C], '2026-12-22')).toEqual({ seat: 2, text: 'You again.' });
    // B has said its piece; A is next, and has not seen the player for longer than "soon".
    expect(takeGreeting([null, A, B, C], `2026-12-${10 + SOON_DAYS + 1}`)).toEqual({ seat: 1, text: 'Look who it is.' });
    expect(takeGreeting([null, A, B, C], '2026-12-22')).toBeNull();
    // The notebook is untouched by greeting.
    expect(notebookOf(A)).toEqual(REPLY.notes);
  });

  it('is nobody\'s when no regular at the table has one', () => {
    keepReply(A, REPLY, '2026-12-22');
    expect(takeGreeting([null, B, C, null])).toBeNull();
  });
});

describe('asking', () => {
  it('asks about a match once', () => {
    expect(firstAsk('hearts:7:9')).toBe(true);
    expect(firstAsk('hearts:7:9')).toBe(false);
    expect(firstAsk('hearts:8:9')).toBe(true);
  });

  it('finds the routes beside the feedback route', () => {
    expect(regularsEndpoint('https://w.example/api/feedback', 'match')).toBe('https://w.example/api/regulars/match');
    expect(regularsEndpoint('https://w.example/api/feedback', 'move')).toBe('https://w.example/api/regulars/move');
    expect(regularsEndpoint(null, 'match')).toBeNull();
  });

  it('takes a 200 for a reply and anything else, or a failure, for silence', async () => {
    const request = matchRequest({ def: GAMES.hearts, gameId: 'hearts', playerNames: NAMES, seats: SEATS, scores: [60, 30, 70, 100], winners: [1], hands: ['Hand 1. You: +4.'], record: () => ({ wins: 0, losses: 1, ties: 0 }) })!.request;
    const ok: typeof fetch = async () => new Response(JSON.stringify(REPLY), { status: 200 });
    expect(await askRegular('https://w.example/api/regulars/match', request, ok)).toEqual(REPLY);
    expect(await askRegular('x', request, async () => new Response(null, { status: 204 }))).toBeNull();
    expect(await askRegular('x', request, async () => new Response('rate limited', { status: 429 }))).toBeNull();
    expect(await askRegular('x', request, async () => Promise.reject(new Error('offline')))).toBeNull();
    expect(await askRegular('x', request, async () => new Response('{"closing":"<b>x</b>"}', { status: 200 }))).toBeNull();
  });
});

describe('the Claude seat sees its own hand and the table, nothing more', () => {
  /** Every state of one Hearts hand at which `seat` is about to play a card. */
  function turnsOf(seat: SeatIndex, seed: number): HandState[] {
    const def = GAMES.hearts;
    const rng = standardRngPool(seed);
    let state = dealHand(def, makeMatch(def), mulberry32(seed));
    const turns: HandState[] = [];
    for (let guard = 0; guard < 400 && state.phase.kind !== 'scoring'; guard++) {
      if (state.phase.kind === 'playing' && state.phase.currentPlayer === seat) turns.push(state);
      const move = botMove(def, four, state, rng);
      if (!move) break;
      state = applyMove(def, state, move);
    }
    return turns;
  }

  it('at every turn of several hands', () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      for (const state of turnsOf(1, seed)) {
        const asked = seatRequest(GAMES.hearts, state, 1, [10, 20, 30, 40], 100)!;
        seen++;
        const mine = new Set((state.hands[1] ?? []).map((c) => cardCode(c)));
        const others = new Set([0, 2, 3].flatMap((s) => (state.hands[s] ?? []).map((c) => cardCode(c))));
        expect(new Set(asked.request.hand)).toEqual(mine);
        // Nothing in the request is a card still in another hand.
        const everything = [...asked.request.hand, ...asked.request.legal, ...asked.request.tricks.flatMap((t) => t.cards)];
        for (const code of everything) {
          expect(code).toMatch(CARD_RE);
          expect(others.has(code)).toBe(false);
        }
        expect(asked.request.legal.length).toBe(asked.legal.length);
        expect(asked.request.scores).toEqual([20, 30, 40, 10]); // from the seat round the table
        const parsed = parseSeatRequest(JSON.parse(JSON.stringify(asked.request)));
        expect(parsed.ok ? 'ok' : parsed.error).toBe('ok');
      }
    }
    expect(seen).toBe(39);
  });

  it('is asked only at its own turn to play a card, at a game that seats it', () => {
    const [first] = turnsOf(1, 4);
    expect(seatRequest(GAMES.hearts, first!, 2, [0, 0, 0, 0], 100)).toBeNull();
    const dealt = dealHand(GAMES.hearts, makeMatch(GAMES.hearts), mulberry32(4));
    expect(dealt.phase.kind).not.toBe('playing');
    expect(seatRequest(GAMES.hearts, dealt, 1, [0, 0, 0, 0], 100)).toBeNull();
    const spades = playMatch(GAMES.spades, four, 1, { keepHands: true }).handStates[0]!;
    expect(seatRequest(GAMES.spades, spades, 1, [0, 0, 0, 0], 500)).toBeNull();
  });

  it('plays a legal card Claude names, and nothing otherwise', async () => {
    const state = turnsOf(1, 2).find((s) => GAMES.hearts.legalMoves(s, 1).length > 1)!;
    const asked = seatRequest(GAMES.hearts, state, 1, [0, 0, 0, 0], 100)!;
    const pick = asked.request.legal[asked.request.legal.length - 1]!;
    const says = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), { status });
    const card = await askSeat('x', asked, says({ card: pick }));
    expect(card).not.toBeNull();
    expect(asked.legal).toContain(card);
    expect(cardCode(card!)).toBe(pick);
    const illegal = [...new Set(['AS', 'KS', '2C', '2D'])].find((c) => !asked.request.legal.includes(c))!;
    expect(await askSeat('x', asked, says({ card: illegal }))).toBeNull();
    expect(await askSeat('x', asked, says(null, 204))).toBeNull();
    expect(await askSeat('x', asked, async () => Promise.reject(new Error('offline')))).toBeNull();
  });
});
