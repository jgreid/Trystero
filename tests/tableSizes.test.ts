// Tables of three, five and six: Oh Hell, Wizard and Hearts at every size
// they offer. Covers the deal (every card to a chair that plays, the pack that
// fits), turn order round a table that is not four, the rules that change with
// the size (Hearts' left-out cards and lowest club, the pass cycle, Oh Hell's
// largest hand, Wizard's rounds), whole matches under each bot, what a bot is
// shown of the other hands, and a match played through the server and the wire.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch, matchShape } from '../src/core/engine.js';
import { atSeats, chairCount, playingSeats, seatChoices } from '../src/core/types.js';
import type { GameDef, HandState, SeatCount, SeatIndex } from '../src/core/types.js';
import { hearts, ohHell, wizard, whist } from '../src/games/index.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { forecasterBot, tacticianBot } from '../src/bots/index.js';
import { actorOf, botMove, playMatch, standardRngPool } from '../src/sim/runner.js';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../src/server/index.js';
import { projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { parseServerMessage } from '../src/wire/schema.js';
import type { ClientMessage, ServerMessage } from '../src/wire/types.js';
import { budget } from './fixtures.js';
import { rulesText } from '../src/games/rulesText.js';

const SIZES: readonly SeatCount[] = [3, 5, 6];
const GAMES: readonly GameDef[] = [ohHell, wizard, hearts];
const each = GAMES.flatMap((g) => SIZES.map((n) => [g.id, n, atSeats(g, n)] as const));

const deal = (def: GameDef, seed: number, handNumber = 0): HandState =>
  dealHand(def, { ...makeMatch(def), handNumber }, mulberry32(seed));

describe('a game at another table size', () => {
  it('is the same game: one id, the size it was asked for, and the same object each time', () => {
    for (const g of GAMES) {
      expect(seatChoices(g)).toEqual([3, 4, 5, 6]);
      expect(atSeats(g, 4)).toBe(g);
      expect(atSeats(g, undefined)).toBe(g);
      for (const n of SIZES) {
        const def = atSeats(g, n);
        expect(def.id).toBe(g.id);
        expect(def.seatCount).toBe(n);
        expect(atSeats(g, n)).toBe(def);
        expect(playingSeats(def)).toHaveLength(n);
        expect(chairCount(def)).toBe(Math.max(4, n));
      }
    }
  });

  it('a game that offers one size is itself at any size asked', () => {
    expect(seatChoices(whist)).toEqual([4]);
    expect(atSeats(whist, 6)).toBe(whist);
  });

  it('the four-player game is unchanged: no seat count, the full pack, thirteen cards of Hearts', () => {
    expect(hearts.seatCount).toBeUndefined();
    expect(buildDeck(hearts.deck)).toHaveLength(52);
    expect(hearts.handSize(1)).toBe(13);
    expect(ohHell.handSize(1, matchShape(ohHell, makeMatch(ohHell)))).toBe(10);
    expect(wizard.defaultTargetScore).toBe(15);
  });
});

describe.each(each)('%s at %i', (_id, n, def) => {
  it('deals every chair that plays the same number of cards, and the empty chair none', () => {
    const state = deal(def, 11);
    const sizes = state.hands.map((h) => h.length);
    expect(sizes).toHaveLength(Math.max(4, n));
    for (const s of playingSeats(def)) expect(sizes[s]).toBe(sizes[0]);
    if (n === 3) expect(sizes[3]).toBe(0);
    const ids = state.hands.flat().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(state.bids).toHaveLength(Math.max(4, n));
    expect(state.wonCards).toHaveLength(Math.max(4, n));
  });

  it('the dealer goes round the players and nobody else', () => {
    let match = makeMatch(def);
    const dealers: number[] = [];
    for (let h = 0; h < 2 * n; h++) {
      const state = dealHand(def, match, mulberry32(h));
      dealers.push(state.dealer);
      match = { ...match, handNumber: match.handNumber + 1, dealer: state.dealer };
    }
    expect(dealers).toEqual(Array.from({ length: 2 * n }, (_, h) => (h === 0 ? 0 : h % n)));
  });

  it('a hand goes round every player in turn, and a trick has one card from each', () => {
    let state = deal(def, 5);
    const rng = standardRngPool(5);
    const bots = state.hands.map(() => tacticianBot);
    while (state.phase.kind !== 'scoring') {
      const { seat } = actorOf(state);
      expect(playingSeats(def)).toContain(seat);
      state = applyMove(def, state, botMove(def, bots, state, rng));
    }
    for (const trick of state.completedTricks) {
      expect(trick.plays).toHaveLength(n);
      expect(new Set(trick.plays.map((p) => p.seat)).size).toBe(n);
    }
    // Every card dealt ended in somebody's pile.
    expect(state.wonCards.flat()).toHaveLength(state.completedTricks.length * n);
  });

  it.each([
    ['tactician', tacticianBot],
    ['forecaster', forecasterBot],
  ] as const)('a whole match of %s bots ends with a winner among the players', (_name, bot) => {
    const short = def.targetScorePresets?.[0] ?? def.defaultTargetScore;
    const run = playMatch(def, Array.from({ length: chairCount(def) }, () => bot), 40 + n, { targetScore: short });
    const winners = run.match.winners ?? [];
    expect(winners.length).toBeGreaterThan(0);
    for (const w of winners) expect(playingSeats(def)).toContain(w);
    expect(run.match.cumulativeScores).toHaveLength(Math.max(4, n));
    if (n === 3) expect(run.match.cumulativeScores[3]).toBe(0);
    // A whole match of search bots: up to ~7 s locally (Hearts at three, longer
    // since its bots play to the match score), twice that under coverage.
  }, budget(60_000));

  it('a bot imagining the other hands gives every other player the right number of cards', () => {
    let state = deal(def, 9, 4);
    const rng = standardRngPool(9);
    const bots = state.hands.map(() => tacticianBot);
    while (state.phase.kind !== 'playing' || state.completedTricks.length < 1) {
      state = applyMove(def, state, botMove(def, bots, state, rng));
    }
    const me = actorOf(state).seat;
    const world = determinize(def, state, me, mulberry32(3));
    expect(world.hands.map((h) => h.length)).toEqual(state.hands.map((h) => h.length));
    expect(world.hands[me]).toEqual(state.hands[me]);
    // Not a copy of the truth: across samples some other seat's hand differs.
    const others = playingSeats(def).filter((s) => s !== me);
    const differs = [1, 2, 3, 4, 5].some((k) => {
      const w = determinize(def, state, me, mulberry32(k));
      return others.some((s) => w.hands[s].map((c) => c.id).sort().join() !== state.hands[s].map((c) => c.id).sort().join());
    });
    expect(differs).toBe(true);
  });

  it('a seat’s view of the table crosses the wire and rebuilds a hand of the same shape', () => {
    let state = deal(def, 13);
    const rng = standardRngPool(13);
    const bots = state.hands.map(() => tacticianBot);
    for (let i = 0; i < n + 2 && state.phase.kind !== 'scoring'; i++) state = applyMove(def, state, botMove(def, bots, state, rng));
    const viewer = playingSeats(def)[n - 1]!;
    const view = projectHandFor(state, viewer);
    const back = reconstructStateFromPlayerView(JSON.parse(JSON.stringify(view)) as typeof view);
    expect(back.hands.map((h) => h.length)).toEqual(state.hands.map((h) => h.length));
    expect(back.hands[viewer]).toEqual(state.hands[viewer]);
    expect(back.bids).toEqual(state.bids);
    // The viewer's legal moves are the same from the rebuilt hand as from the real one.
    if (state.phase.kind === 'playing' && actorOf(state).seat === viewer) {
      expect(def.legalMoves(back, viewer).map((c) => c.id)).toEqual(def.legalMoves(state, viewer).map((c) => c.id));
    }
  });

  it('a match is played through the server: one person, bots in every other chair', async () => {
    const short = def.targetScorePresets?.[0] ?? def.defaultTargetScore;
    const server = new InProcessServer({ def, rng: mulberry32(70 + n), targetScore: Math.min(short, def.matchLength === 'hands' ? 4 : 30), handSummaryMs: 0 });
    expect(server.tableSize()).toBe(n);
    const seen: ServerMessage[] = [];
    const client = new LocalClient({
      playerId: 'h1',
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(1),
      def,
    });
    server.connect('h1', (msg: ServerMessage) => {
      seen.push(msg);
      client.receive(msg);
    });
    client.join();
    const fill = fillSeatsWithBots(server, { def, count: n - 1, seed: 45, moveDelayMs: 0 });
    expect(server.seatedCount()).toBe(n);
    const deadline = Date.now() + 30_000;
    while (!server.isOver() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5));
    fill.stop();
    expect(server.isOver()).toBe(true);
    // Everything the server sent is a message the protocol's schema accepts.
    for (const msg of seen) {
      const parsed = parseServerMessage(JSON.parse(JSON.stringify(msg)));
      expect(parsed.ok, parsed.ok ? '' : `${msg.kind}: ${parsed.message}`).toBe(true);
    }
  });
});

describe('Hearts at each size', () => {
  it.each([
    [3, 51, 17, ['diamonds-2'], 'clubs-2'],
    [5, 50, 10, ['diamonds-2', 'clubs-2'], 'clubs-3'],
    [6, 48, 8, ['diamonds-2', 'clubs-2', 'diamonds-3', 'clubs-3'], 'clubs-4'],
  ] as const)('%i players: %i cards, %i each, low cards left out, the lowest club leads', (n, cards, each_, out, lead) => {
    const def = atSeats(hearts, n);
    const ids = buildDeck(def.deck).map((c) => c.id);
    expect(ids).toHaveLength(cards);
    for (const id of out) expect(ids).not.toContain(id);
    // Every heart and the queen of spades stay: a moon is still 26.
    expect(ids.filter((id) => id.startsWith('hearts-'))).toHaveLength(13);
    expect(ids).toContain('spades-12');
    expect(def.handSize(1)).toBe(each_);
    // Hand 3 of an odd table and hand 4 of an even one are held: play starts at once.
    const held = deal(def, 3, n % 2 === 0 ? 3 : 2);
    expect(held.phase.kind).toBe('playing');
    const leader = actorOf(held).seat;
    expect(held.hands[leader].map((c) => c.id)).toContain(lead);
    expect(def.legalMoves(held, leader).map((c) => c.id)).toEqual([lead]);
  });

  it('passes left, right, then holds with three or five; across too with six, to the player opposite', () => {
    const dirs = (n: SeatCount): string[] => [1, 2, 3, 4].map((h) => atSeats(hearts, n).passing!.direction(h));
    expect(dirs(3)).toEqual(['left', 'right', 'none', 'left']);
    expect(dirs(5)).toEqual(['left', 'right', 'none', 'left']);
    expect(dirs(6)).toEqual(['left', 'right', 'across', 'none']);
    const def = atSeats(hearts, 6);
    let state = deal(def, 4, 2);
    expect(state.phase.kind === 'passing' && state.phase.pass.direction).toBe('across');
    const passed = state.hands.map((h) => h.slice(0, 3));
    for (const s of playingSeats(def)) state = applyMove(def, state, { kind: 'passSelect', seat: s, cards: passed[s]! });
    for (const s of playingSeats(def)) {
      const to = ((s + 3) % 6) as SeatIndex;
      for (const c of passed[s]!) expect(state.hands[to].map((x) => x.id)).toContain(c.id);
    }
  });

  it('with three, a pass to the left never goes into the empty chair', () => {
    const def = atSeats(hearts, 3);
    let state = deal(def, 4, 0);
    const passed = state.hands.map((h) => h.slice(0, 3));
    for (const s of playingSeats(def)) state = applyMove(def, state, { kind: 'passSelect', seat: s, cards: passed[s]! });
    expect(state.hands[3]).toHaveLength(0);
    for (const c of passed[2]!) expect(state.hands[0].map((x) => x.id)).toContain(c.id);
  });

  it('a moon costs every other player 26, and the empty chair nothing', () => {
    const def = atSeats(hearts, 3);
    const state = deal(def, 1, 2);
    const points = buildDeck(def.deck).filter((c) => c.suit === 'hearts' || c.id === 'spades-12');
    const scored = def.scoring({ ...state, wonCards: [points, [], [], []] });
    expect(scored.handScores).toEqual([0, 26, 26, 0]);
  });
});

describe('Oh Hell and Wizard at each size', () => {
  it('Oh Hell: ten cards at most, eight with six at the table, and a card left to turn', () => {
    const peak = (n: SeatCount): number => {
      const def = atSeats(ohHell, n);
      return def.handSize(1, matchShape(def, makeMatch(def)));
    };
    expect([3, 4, 5, 6].map((n) => peak(n as SeatCount))).toEqual([10, 10, 10, 8]);
    const six = atSeats(ohHell, 6);
    expect(deal(six, 2).trump.flippedCard).toBeDefined();
    expect(rulesText(six)).toContain('eight cards');
  });

  it('Oh Hell: the hook still binds the dealer, who bids last', () => {
    for (const n of SIZES) {
      const def = atSeats(ohHell, n);
      let state = deal(def, 6);
      const size = state.hands[0].length;
      const order: number[] = [];
      while (state.phase.kind === 'bidding') {
        const seat = state.phase.bidder;
        order.push(seat);
        const last = order.length === n;
        if (last) expect(state.phase.hookForbidden).toBe(size - (n - 1));
        state = applyMove(def, state, { kind: 'bid', seat, bid: last ? 0 : 1 });
      }
      expect(order).toHaveLength(n);
      expect(order[n - 1]).toBe(state.dealer);
    }
  });

  it('Wizard: the pack is dealt right out in the last round, so the rounds are 60 over the players', () => {
    expect([3, 4, 5, 6].map((n) => atSeats(wizard, n as SeatCount).defaultTargetScore)).toEqual([20, 15, 12, 10]);
    for (const n of SIZES) {
      const def = atSeats(wizard, n);
      const full = def.defaultTargetScore;
      const last = dealHand(def, { ...makeMatch(def), handNumber: full - 1 }, mulberry32(8));
      expect(last.hands.flat()).toHaveLength(60);
      expect(last.trump.suit).toBeNull();
      // The short game: every other round, ending on a hand the pack can deal.
      const short = def.targetScorePresets![0]!;
      const shape = matchShape(def, makeMatch(def, { targetScore: short }));
      expect(def.handSize(short, shape) * n).toBeLessThanOrEqual(60);
      expect(def.handSize(2, shape)).toBe(3);
    }
  });
});
