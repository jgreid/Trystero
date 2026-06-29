// Wire projection of Bridge: the dummy must stay hidden through the auction and
// until the opening lead, then become PUBLIC to every viewer (seated players and
// spectators) — the single sanctioned relaxation of hidden-hand hiding.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { bridge } from '../../src/games/bridge.js';
import { projectHandFor, projectForSpectator } from '../../src/wire/view.js';
import { reconstructStateFromPlayerView, placeholderCard } from '../../src/wire/reconstruct.js';
import type { HandState, Move, SeatIndex } from '../../src/core/types.js';

/** Deal, then drive seat 0 to open 1H with everyone passing → 1H by 0 (dummy 2). */
function toContract(): HandState {
  let s = dealHand(bridge, makeMatch(bridge), mulberry32(7));
  const calls = [
    { seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'hearts' } as const },
    { seat: 1 as SeatIndex, call: { kind: 'pass' } as const },
    { seat: 2 as SeatIndex, call: { kind: 'pass' } as const },
    { seat: 3 as SeatIndex, call: { kind: 'pass' } as const },
  ];
  for (const c of calls) s = applyMove(bridge, s, { kind: 'call', seat: c.seat, call: c.call } as Move);
  return s;
}

describe('wire: Bridge dummy exposure', () => {
  it('hides the dummy and carries the contract before the opening lead', () => {
    const s = toContract();
    expect(s.contract).toMatchObject({ declarer: 0, dummy: 2, strain: 'hearts' });
    expect(s.exposedSeat == null).toBe(true);

    for (const viewer of [0, 1, 3] as SeatIndex[]) {
      const v = projectHandFor(s, viewer);
      expect(v.contract).toMatchObject({ dummy: 2 });
      expect(v.dummySeat).toBeNull();
      expect(v.dummyHand).toBeNull();
    }
    // Spectator likewise sees no hand contents yet.
    const spec = projectForSpectator(s);
    expect(spec.dummyHand).toBeNull();
  });

  it('reveals the dummy to every viewer after the opening lead', () => {
    let s = toContract();
    if (s.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = s.phase.currentPlayer; // declarer's left = seat 1
    const realDummyHand = s.hands[2];
    const lead = bridge.legalMoves(s, leader)[0]!;
    s = applyMove(bridge, s, { kind: 'play', seat: leader, card: lead });
    expect(s.exposedSeat).toBe(2);

    // A defender sees the dummy's real cards.
    const defenderView = projectHandFor(s, 3);
    expect(defenderView.dummySeat).toBe(2);
    expect(defenderView.dummyHand).toEqual(realDummyHand);
    expect(defenderView.dummyHand).toHaveLength(13);

    // The declarer sees both their own hand AND the dummy.
    const declarerView = projectHandFor(s, 0);
    expect(declarerView.dummyHand).toEqual(realDummyHand);

    // The spectator sees the dummy (public) but still no concealed hands.
    const spec = projectForSpectator(s);
    expect(spec.dummyHand).toEqual(realDummyHand);
  });

  it('carries the completed auction to every viewer and through reconstruction', () => {
    let s = toContract();
    if (s.phase.kind !== 'playing') throw new Error('expected playing');
    // The record was stamped at auction-end (1H by 0, then three passes).
    expect(s.auctionRecord).toHaveLength(4);

    for (const viewer of [0, 1, 2, 3] as SeatIndex[]) {
      const v = projectHandFor(s, viewer);
      expect(v.auctionRecord).toEqual(s.auctionRecord);
    }
    const spec = projectForSpectator(s);
    expect(spec.auctionRecord).toEqual(s.auctionRecord);

    // Reconstruction (remote-mode HandState) restores it verbatim.
    const recon = reconstructStateFromPlayerView(projectHandFor(s, 3));
    expect(recon.auctionRecord).toEqual(s.auctionRecord);
  });

  it('never leaks the two concealed hands — only the dummy is revealed', () => {
    let s = toContract();
    if (s.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = s.phase.currentPlayer;
    s = applyMove(bridge, s, { kind: 'play', seat: leader, card: bridge.legalMoves(s, leader)[0]! });

    // From the declarer's seat: own hand + dummy are real; the two defenders are
    // reconstructed as placeholders (counts only).
    const view = projectHandFor(s, 0);
    const recon = reconstructStateFromPlayerView(view);
    expect(recon.hands[2]).toEqual(s.hands[2]); // dummy real
    // Defenders (1 and 3) are placeholder-filled.
    const isPlaceholder = (id: string) => id.startsWith('__placeholder');
    expect(recon.hands[1].every((c) => isPlaceholder(c.id))).toBe(true);
    expect(recon.hands[3].every((c) => isPlaceholder(c.id))).toBe(true);
    // And the contract + exposedSeat survive reconstruction.
    expect(recon.contract).toMatchObject({ dummy: 2 });
    expect(recon.exposedSeat).toBe(2);
    expect(placeholderCard(0).id).toContain('placeholder');
  });
});
