// The text seat (src/sim/textSeat.ts): every game plays through text, the
// prompt never shows a card the seat cannot see, input parsing, Bridge's
// declarer playing the dummy, and determinism across a JSON round trip.
import { describe, expect, it } from 'vitest';
import { BOTS } from '../src/bots/index.js';
import { ALL_GAMES, bridge, euchre, hearts, spades } from '../src/games/index.js';
import type { Card, GameDef, SeatIndex, SeatTuple } from '../src/core/types.js';
import {
  awaitingYou,
  cardText,
  newSession,
  nextHand,
  parseInput,
  render,
  step,
  textOptions,
  type TextSession,
} from '../src/sim/textSeat.js';

const lookup = (id: string) => BOTS[id]!;
const BOTS4: SeatTuple<string> = ['tactician', 'tactician', 'tactician', 'tactician'];

/** The input a scripted player gives: the first option, or the first k cards when passing. */
function firstChoice(def: GameDef, s: TextSession): string {
  if (s.hand.phase.kind === 'passing') return Array.from({ length: def.passing?.passSize ?? 0 }, (_, i) => String(i + 1)).join(' ');
  expect(textOptions(def, s.hand).length).toBeGreaterThan(0);
  return '1';
}

/** Cards the text player may legitimately know are elsewhere: the turned card, and the cards they passed. */
function knownElsewhere(s: TextSession): Set<string> {
  const ids = new Set<string>();
  if (s.hand.trump.flippedCard) ids.add(s.hand.trump.flippedCard.id);
  for (const c of s.hand.passLog?.[s.you]?.cards ?? []) ids.add(c.id);
  return ids;
}

function assertNoLeak(def: GameDef, s: TextSession, text: string) {
  const known = knownElsewhere(s);
  // Bridge calls ("2♠", "7NT") read like cards: leave out the lines that are calls.
  const isCallLine = (l: string) => /^(Auction:|\w+: )|contract/i.test(l) || (s.hand.phase.kind === 'auction' && /^\s+\d+\)/.test(l));
  const lines = text.split('\n').filter((l) => !isCallLine(l));
  // A doubled pack (Pinochle) has two of every card: a hidden card whose twin
  // the player holds, or has seen played, is not told apart from it by its text.
  const seen = new Set<string>([
    ...(s.hand.hands[s.you] as readonly Card[]),
    ...s.hand.completedTricks.flatMap((t) => t.plays.map((p) => p.card)),
    ...(s.hand.phase.kind === 'playing' ? s.hand.phase.trick.plays.map((p) => p.card) : []),
    ...(s.hand.melds?.flatMap((m) => m.cards) ?? []),
    // A postcard shows its card to the table (The Muted Horn).
    ...(s.hand.coop?.signals.flatMap((sent) => sent.map((sig) => sig.card)) ?? []),
    // An order names its card to the table; who holds it stays hidden (tests/mutedHorn.test.ts checks the view).
    ...(s.hand.coop?.tasks.flatMap((t) => (t.card ? [t.card] : [])) ?? []),
    ...(s.hand.coop?.aside ?? []),
  ].map(cardText));
  for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
    if (seat === s.you || seat === (s.hand.exposedSeat ?? null)) continue;
    for (const c of s.hand.hands[seat] as readonly Card[]) {
      if (c.suit === 'wizard' || c.suit === 'jester' || known.has(c.id) || seen.has(cardText(c))) continue;
      // Card text is unique per card in a standard deck; a match would be a leak.
      expect(lines.filter((l) => new RegExp(`(^|\\s)${cardText(c).replace(/[♣♦♥♠]/, '\\$&')}(\\s|$|,)`).test(l)), `${def.id}: ${cardText(c)} of seat ${seat} leaked`).toEqual([]);
    }
  }
}

describe('text seat', () => {
  it.each(ALL_GAMES.map((d) => [d.id, d] as const))('plays two hands of %s through text without leaking a hidden card', (_id, def) => {
    let s = newSession(def, { bots: BOTS4, seed: 11 }, lookup);
    for (let hand = 0; hand < 2; hand++) {
      let guard = 0;
      while (s.hand.phase.kind !== 'scoring') {
        expect(awaitingYou(def, s)).toBe(true);
        assertNoLeak(def, s, render(def, s));
        const r = step(def, s, firstChoice(def, s), lookup);
        if (!r.ok) throw new Error(`${def.id}: ${r.error}`);
        s = r.session;
        expect(guard++).toBeLessThan(400);
      }
      expect(render(def, s)).toMatch(/Hand \d+ over\./);
      s = nextHand(def, s, lookup);
    }
  });

  it('parses cards by name and rejects what is not on offer', () => {
    let s = newSession(hearts, { bots: BOTS4, seed: 3 }, lookup);
    expect(parseInput(hearts, s.hand, 'ac 10d')).toMatchObject({ ok: false, error: expect.stringMatching(/exactly 3/) });
    expect(parseInput(hearts, s.hand, 'ac ac 10d')).toMatchObject({ ok: false, error: expect.stringMatching(/twice/) });
    expect(parseInput(hearts, s.hand, 'zz 10d js')).toMatchObject({ ok: false });
    const passed = step(hearts, s, 'ac 10d js', lookup);
    if (!passed.ok) throw new Error(passed.error);
    s = passed.session;
    expect(s.events).toContain('You passed A♣ 10♦ J♠');
    expect(s.events.some((e) => e.startsWith('You received '))).toBe(true);
    // The two of clubs leads: it is the only option, and nothing else is accepted.
    expect(textOptions(hearts, s.hand).map((o) => o.label)).toEqual(['2♣']);
    expect(parseInput(hearts, s.hand, '9c').ok).toBe(false);
    expect(parseInput(hearts, s.hand, '2c').ok).toBe(true);
    expect(parseInput(hearts, s.hand, '1').ok).toBe(true);
  });

  it('offers only legal bids and names them', () => {
    const s = newSession(spades, { bots: BOTS4, seed: 5 }, lookup);
    expect(s.hand.phase.kind).toBe('bidding');
    const labels = textOptions(spades, s.hand).map((o) => o.label);
    expect(labels[0]).toBe('Bid 0');
    expect(parseInput(spades, s.hand, 'bid 4')).toMatchObject({ ok: true, move: { kind: 'bid', bid: 4 } });
  });

  it('lets the Bridge declarer play the dummy', () => {
    let s = newSession(bridge, { bots: BOTS4, seed: 5 }, lookup);
    for (const input of ['1nt', 'pass']) {
      const r = step(bridge, s, input, lookup);
      if (!r.ok) throw new Error(r.error);
      s = r.session;
    }
    expect(s.hand.contract?.declarer).toBe(0);
    expect(render(bridge, s)).toMatch(/Your move for North \(dummy\):/);
    expect(awaitingYou(bridge, s)).toBe(true);
  });

  it('replays identically through a JSON round trip (one process per move)', () => {
    const play = (roundTrip: boolean) => {
      let s = newSession(spades, { bots: BOTS4, seed: 21 }, lookup);
      while (s.hand.phase.kind !== 'scoring') {
        const r = step(spades, s, firstChoice(spades, s), lookup);
        if (!r.ok) throw new Error(r.error);
        s = roundTrip ? (JSON.parse(JSON.stringify(r.session)) as TextSession) : r.session;
      }
      return s.hand.phase.kind === 'scoring' ? s.hand.phase.result.handScores : null;
    };
    expect(play(true)).toEqual(play(false));
  });
});

describe('text seat — reading the table', () => {
  it('marks Euchre’s left bower with the suit it plays as', () => {
    // Find a deal where, once trump is fixed, the seat holds the left bower.
    const hit = Array.from({ length: 200 }, (_, i) => i + 1)
      .map((seed) => {
        let s = newSession(euchre, { bots: BOTS4, seed }, lookup);
        while (s.hand.phase.kind === 'trumpSelection') {
          const r = step(euchre, s, '1', lookup);
          if (!r.ok) return null;
          s = r.session;
        }
        return s.hand.phase.kind === 'playing' ? render(euchre, s) : null;
      })
      .find((text) => text !== null && /Your hand: .*J[♣♦♥♠]\(=[♣♦♥♠]\)/.test(text));
    expect(hit).toBeDefined();
    const t = hit!;
    const trump = /trump (\w+)/.exec(t)![1]!;
    const sym = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }[trump];
    expect(t).toContain(`(=${sym})`);
  });

  it('counts tricks by team in a partnership game', () => {
    let s = newSession(spades, { bots: BOTS4, seed: 2 }, lookup);
    while (s.hand.completedTricks.length === 0) {
      const r = step(spades, s, '1', lookup);
      if (!r.ok) throw new Error(r.error);
      s = r.session;
    }
    expect(render(spades, s)).toMatch(/Tricks: us \d+ · them \d+/);
  });
});
