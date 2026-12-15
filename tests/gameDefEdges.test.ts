// The edges of the game definitions that a played hand never reaches, so the
// suites that play hands leave them unread: a deal handed a pack too short for
// its kitty or its turned card (it must say so, not deal a short hand), the
// seat that leads when no contract stands, Skat's race in card points for each
// kind of undertaking, and how Skat and The Muted Horn word a match's length,
// size a hand at each table and clamp the lot a campaign starts from.
import { describe, expect, it } from 'vitest';
import { bidWhist, euchre, mutedHorn, pinochle, pitch, rook, skat } from '../src/games/index.js';
import { mutedHornWith } from '../src/games/mutedHorn.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { Card, Contract, DealContext, Declaration, GameDef, HandState, SeatIndex } from '../src/core/types.js';

const dealContext = (def: GameDef, deck: readonly Card[]): DealContext => {
  const hand = dealHand(def, makeMatch(def), mulberry32(1));
  return { deck, hands: hand.hands, dealer: 0, handSize: hand.hands[0].length, handNumber: 1, dealt: deck.length, houseRules: {}, scores: [0, 0, 0, 0], targetScore: def.defaultTargetScore };
};

describe('a deal that cannot be made says so', () => {
  it.each([
    ['rook', rook, 'rook: no nest'],
    ['bidWhist', bidWhist, 'bidWhist: no kitty'],
    ['euchre', euchre, 'euchre: no card to turn up'],
  ] as const)('%s: a pack with nothing left after the hands', (_name, def, message) => {
    expect(() => def.initialHandState(dealContext(def, []))).toThrow(message);
  });
});

describe('who leads', () => {
  const hands = dealHand(pitch, makeMatch(pitch), mulberry32(1)).hands;
  it.each([
    ['pitch', pitch],
    ['pinochle', pinochle],
    ['bidWhist', bidWhist],
  ] as const)('%s: the bidder, and the seat on the dealer’s left when no contract stands', (_name, def) => {
    for (const dealer of [0, 1, 2, 3] as const satisfies readonly SeatIndex[]) {
      expect(def.firstLeader({ hands, dealer, contract: null })).toBe((dealer + 1) % 4);
      const contract = { declarer: ((dealer + 2) % 4) as SeatIndex } as Contract;
      expect(def.firstLeader({ hands, dealer, contract })).toBe((dealer + 2) % 4);
    }
  });
});

describe('Skat', () => {
  const declared = (d: Declaration | undefined): HandState => ({ contract: d ? { declared: d } : undefined }) as unknown as HandState;

  it('races to 61 card points, to 90 with schneider announced, and not at all in a null or with every trick undertaken', () => {
    const race = skat.pointRace!;
    expect(race(declared(undefined))).toBeNull();
    expect(race(declared({ game: 'clubs' }))).toMatchObject({ need: 61, total: 120 });
    expect(race(declared({ game: 'grand' }))).toMatchObject({ need: 61, total: 120 });
    expect(race(declared({ game: 'hearts', hand: true, schneider: true }))).toMatchObject({ need: 90, total: 120 });
    expect(race(declared({ game: 'null' }))).toBeNull();
    expect(race(declared({ game: 'spades', hand: true, schneider: true, schwarz: true }))).toBeNull();
    expect(race(declared({ game: 'grand', hand: true, ouvert: true }))).toBeNull();
  });

  it('says a session in deals, the same number dealt by each player', () => {
    for (const deals of skat.targetScorePresets!) {
      expect(skat.describeMatchLength!({ targetScore: deals, houseRules: {} })).toBe(`${deals} deals, ${deals / 3} dealt by each player. Most points wins.`);
    }
  });
});

describe('The Muted Horn', () => {
  it('deals the whole pack at four and five, and thirteen each at three', () => {
    expect(mutedHornWith(3).handSize(1)).toBe(13);
    expect(mutedHornWith(4).handSize(1)).toBe(10);
    expect(mutedHornWith(5).handSize(1)).toBe(8);
    expect(mutedHornWith(4)).toBe(mutedHorn);
    expect(mutedHorn.forSeats!(5)).toBe(mutedHornWith(5));
    expect(mutedHornWith(3).seatCount).toBe(3);
    expect(mutedHorn.seatCount).toBeUndefined();
  });

  it('words one lot, a circuit and a longer run', () => {
    const [one, circuit, all] = mutedHorn.targetScorePresets!;
    const say = (targetScore: number): string => mutedHorn.describeMatchLength!({ targetScore, houseRules: {} });
    expect(say(one!)).toBe('One lot');
    expect(say(circuit!)).toMatch(/^A circuit: seven lots/);
    expect(say(all!)).toBe(`${all} lots in order`);
  });

  it('starts a campaign at a lot that exists, whatever it is asked for', () => {
    const { count, startAt } = mutedHorn.coop!.stages!;
    expect(startAt(0)).toMatchObject({ lot: 1 });
    expect(startAt(-3)).toMatchObject({ lot: 1 });
    expect(startAt(7.9)).toMatchObject({ lot: 7 });
    expect(startAt(count + 10)).toMatchObject({ lot: count });
  });

  it('a postcard says the count, the mark or nothing, by the lot’s rule', () => {
    const hand = dealHand(mutedHorn, makeMatch(mutedHorn), mulberry32(5));
    const seat = 0;
    const card = mutedHorn.coop!.signalable(hand, seat)[0]!;
    const under = (signalKind: 'tag' | 'count' | 'card' | undefined): HandState => {
      const { signalKind: _own, ...coop } = hand.coop!;
      return { ...hand, coop: signalKind ? { ...coop, signalKind } : coop };
    };
    expect(mutedHorn.coop!.signalSays!(under('count'), seat, card)).toHaveProperty('count');
    expect(mutedHorn.coop!.signalSays!(under('tag'), seat, card)).toHaveProperty('tag');
    expect(mutedHorn.coop!.signalSays!(under(undefined), seat, card)).toHaveProperty('tag');
    expect(mutedHorn.coop!.signalSays!(under('card'), seat, card)).toEqual({});
    // A card already shown is not offered again.
    const shown = { ...hand, coop: { ...hand.coop!, signals: hand.coop!.signals.map((s, i) => (i === seat ? [...s, { card }] : s)) } } as unknown as HandState;
    expect(mutedHorn.coop!.signalable(shown, seat).some((c) => c.id === card.id)).toBe(false);
  });
});
