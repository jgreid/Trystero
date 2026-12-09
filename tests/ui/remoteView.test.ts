// Unit tests for the remote-mode view-model helpers.
//
// These derive the table inputs the wire protocol doesn't carry (display
// names, per-seat strategy ids, turn gating) from our seat + the reconstructed
// HandState. The last block drives a real engine deal through projectHandFor +
// reconstruct so the turn-gating is checked against what the engine actually
// reports, not just hand-built fixtures.

import { describe, expect, it } from 'vitest';
import type {
  HandPhase,
  HandState,
  SeatIndex,
} from '../../src/core/types.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { ohHell, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectHandFor } from '../../src/wire/index.js';
import { reconstructStateFromPlayerView } from '../../src/wire/reconstruct.js';
import { remoteActionState, remoteSeatNames, remoteSeatStrategies } from '../../src/ui/data/remoteView.js';
import { handCountsBySeat, tricksWonBySeat } from '../../src/ui/data/tableCounts.js';

const S = (n: number): SeatIndex => n as SeatIndex;

/** Minimal HandState carrying only the `phase` under test. */
const withPhase = (phase: HandPhase): HandState => ({
  handNumber: 1,
  dealer: S(0),
  hands: [[], [], [], []],
  wonCards: [[], [], [], []],
  trump: { suit: null, ineligible: null },
  breakStatus: {},
  completedTricks: [],
  bids: [null, null, null, null],
  phase,
});

describe('remoteSeatNames with names from the wire (R23)', () => {
  it('uses a seat\'s name when the server gave one, "You" for ours, "Seat N" otherwise', () => {
    expect(remoteSeatNames(S(2), ['Ada', null, 'Cy', 'Dee'])).toEqual(['Ada', 'Seat 2', 'You', 'Dee']);
    expect(remoteSeatNames(null, ['Ada', null, null, ''])).toEqual(['Ada', 'Seat 2', 'Seat 3', 'Seat 4']);
    expect(remoteSeatNames(S(0), null)).toEqual(['You', 'Seat 2', 'Seat 3', 'Seat 4']);
  });
});

describe('remoteSeatNames: a bot with no name on the wire', () => {
  it('gets a house name, the same at every seat of the room, and never "Seat N"', () => {
    const presence = ['connected', 'bot', 'connected', 'bot'] as const;
    const fromSouth = remoteSeatNames(S(0), ['Ann', null, 'Bo', null], presence, 'wss://x/match/whist/abc/ws');
    const fromNorth = remoteSeatNames(S(2), ['Ann', null, 'Bo', null], presence, 'wss://x/match/whist/abc/ws');
    expect(fromSouth[0]).toBe('You');
    expect(fromNorth[0]).toBe('Ann');
    expect(fromSouth[1]).toBe(fromNorth[1]);
    expect(fromSouth[3]).toBe(fromNorth[3]);
    expect(fromSouth[1]).not.toBe(fromSouth[3]);
    for (const name of [fromSouth[1], fromSouth[3]]) expect(name).not.toMatch(/^Seat /);
    // An empty seat and an unnamed human keep the neutral label; a stand-in keeps its player's name.
    expect(remoteSeatNames(S(0), [null, null, 'Bo', null], ['connected', 'empty', 'bot', 'connected'], 'r')).toEqual(['You', 'Seat 2', 'Bo', 'Seat 4']);
  });
});

describe('remoteSeatNames', () => {
  it('labels our seat "You" and the rest "Seat N" (1-based)', () => {
    expect(remoteSeatNames(S(2))).toEqual(['Seat 1', 'Seat 2', 'You', 'Seat 4']);
    expect(remoteSeatNames(S(0))).toEqual(['You', 'Seat 2', 'Seat 3', 'Seat 4']);
  });

  it('a spectator (null seat) sees every seat as "Seat N"', () => {
    expect(remoteSeatNames(null)).toEqual(['Seat 1', 'Seat 2', 'Seat 3', 'Seat 4']);
  });
});

describe('remoteSeatStrategies', () => {
  it('marks our seat human and opponents with the no-label "remote" sentinel', () => {
    expect(remoteSeatStrategies(S(1))).toEqual(['remote', 'human', 'remote', 'remote']);
  });

  it('a spectator owns no seat — all four are opponents', () => {
    expect(remoteSeatStrategies(null)).toEqual(['remote', 'remote', 'remote', 'remote']);
  });
});

describe('tricksWonBySeat / handCountsBySeat', () => {
  it('tallies completed-trick winners per seat', () => {
    const hand = withPhase({ kind: 'scoring', result: {
      handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0],
      floored: [false, false, false, false], breakdown: [{}, {}, {}, {}],
    } });
    const withTricks: HandState = {
      ...hand,
      completedTricks: [
        { plays: [], leadSuit: 'clubs', trumpSuit: null, winner: S(2) },
        { plays: [], leadSuit: 'clubs', trumpSuit: null, winner: S(2) },
        { plays: [], leadSuit: 'clubs', trumpSuit: null, winner: S(0) },
      ],
    };
    expect(tricksWonBySeat(withTricks)).toEqual([1, 0, 2, 0]);
  });

  it('reads card counts straight from the per-seat hands', () => {
    const dealt = dealHand(whist, makeMatch(whist), mulberry32(7));
    // Whist deals 13 to every seat.
    expect(handCountsBySeat(dealt)).toEqual([13, 13, 13, 13]);
  });
});

describe('remoteActionState', () => {
  it('yields no action for a spectator or a null hand', () => {
    expect(remoteActionState(null, S(0))).toEqual({
      isOurTurn: false, isBidding: false, isAuction: false, isTrumpSelection: false, isPassing: false, isPlaying: false,
    });
    const playing = withPhase({
      kind: 'playing',
      trick: { leadSuit: null, plays: [] },
      currentPlayer: S(0),
      tricksPlayed: 0,
    });
    expect(remoteActionState(playing, null).isOurTurn).toBe(false);
  });

  it('gates bidding on being the active bidder', () => {
    const phase: HandPhase = {
      kind: 'bidding', bidder: S(3), bids: [null, null, null, null], hookForbidden: null,
    };
    expect(remoteActionState(withPhase(phase), S(3))).toMatchObject({ isOurTurn: true, isBidding: true });
    expect(remoteActionState(withPhase(phase), S(1))).toMatchObject({ isOurTurn: false, isBidding: false });
  });

  it('gates passing on our own uncommitted selection (passing is simultaneous)', () => {
    const phase: HandPhase = {
      kind: 'passing',
      pass: { direction: 'left', selections: [null, [], null, []] },
    };
    // Seat 0 hasn't committed → can pass; seat 1 already committed → cannot.
    expect(remoteActionState(withPhase(phase), S(0))).toMatchObject({ isOurTurn: true, isPassing: true });
    expect(remoteActionState(withPhase(phase), S(1))).toMatchObject({ isOurTurn: false, isPassing: false });
  });

  it('gates playing on being the current player', () => {
    const phase: HandPhase = {
      kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: S(2), tricksPlayed: 0,
    };
    expect(remoteActionState(withPhase(phase), S(2))).toMatchObject({ isOurTurn: true, isPlaying: true });
    expect(remoteActionState(withPhase(phase), S(0))).toMatchObject({ isOurTurn: false, isPlaying: false });
  });

  it('Bridge: the declarer is on the clock during the dummy’s turn', () => {
    const playing: HandState = {
      ...withPhase({ kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: S(2), tricksPlayed: 0 }),
      contract: { level: 1, strain: 'notrump', doubling: 'none', declarer: S(0), dummy: S(2) },
    };
    // currentPlayer is the dummy (2); the declarer (0) controls and plays it.
    expect(remoteActionState(playing, S(0)).isPlaying).toBe(true); // declarer acts
    expect(remoteActionState(playing, S(2)).isPlaying).toBe(false); // dummy is passive
    expect(remoteActionState(playing, S(1)).isPlaying).toBe(false); // defender waits
  });

  it('Bridge: gates the auction on being the seat to call', () => {
    const phase: HandPhase = {
      kind: 'auction', toCall: S(1), calls: [], standingBid: null, doubling: 'none', consecutivePasses: 0,
    };
    expect(remoteActionState(withPhase(phase), S(1))).toMatchObject({ isOurTurn: true, isAuction: true });
    expect(remoteActionState(withPhase(phase), S(0))).toMatchObject({ isOurTurn: false, isAuction: false });
  });

  it('never offers an action in the scoring phase', () => {
    const phase: HandPhase = { kind: 'scoring', result: {
      handScores: [0, 0, 0, 0], raw: [0, 0, 0, 0],
      floored: [false, false, false, false], breakdown: [{}, {}, {}, {}],
    } };
    expect(remoteActionState(withPhase(phase), S(0)).isOurTurn).toBe(false);
  });

  it('matches the engine: only the projected bidder is on the clock', () => {
    // Oh Hell opens in bidding. Reconstruct each seat's view and confirm
    // exactly the engine's `bidder` reports isBidding through the wire layer.
    const hand = dealHand(ohHell, makeMatch(ohHell), mulberry32(11));
    expect(hand.phase.kind).toBe('bidding');
    const bidder = hand.phase.kind === 'bidding' ? hand.phase.bidder : S(0);
    for (const seat of [0, 1, 2, 3] as const) {
      const view = projectHandFor(hand, S(seat));
      const reconstructed = reconstructStateFromPlayerView(view);
      expect(remoteActionState(reconstructed, S(seat)).isBidding).toBe(seat === bidder);
    }
  });
});
