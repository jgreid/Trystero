// The card count is a beginner's aid: `showsAids` turns it on at the Learn
// level only (Play, the default, and Expert leave the counting to the
// player), and <Sidebar> draws the pack map only when told to.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { Sidebar } from '../../src/ui/components/Sidebar.js';
import { showsAids } from '../../src/ui/hooks/useTableHelp.js';
import type { HandState } from '../../src/core/types.js';

const PACK = 'The pack: where each card is';

function table(aids: boolean) {
  const match = makeMatch(whist);
  const dealt = dealHand(whist, match, mulberry32(4));
  const hand = { ...dealt, phase: { kind: 'playing', currentPlayer: 0, trick: { leadSuit: null, plays: [] }, tricksPlayed: 0 } } as HandState;
  return <Sidebar def={whist} gameId="whist" hand={hand} match={match} playerNames={['You', 'W', 'N', 'E']} viewerSeat={0} className="" aids={aids} />;
}

describe('the card count', () => {
  it('is on at Learn and off at Play, Expert and an unanswered level', () => {
    expect(showsAids('learn')).toBe(true);
    expect(showsAids('play')).toBe(false);
    expect(showsAids('expert')).toBe(false);
    expect(showsAids(null)).toBe(false);
  });

  it('draws the pack map with aids on', async () => {
    render(table(true));
    expect(await screen.findByLabelText(PACK)).toBeTruthy();
  });

  it('draws no pack map with aids off', async () => {
    render(table(false));
    // The trick list loads from its own chunk as the pack map does: once it is up, the map would be too.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByLabelText(PACK)).toBeNull();
  });
});
