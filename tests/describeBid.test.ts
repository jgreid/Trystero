// A game's own bid descriptions (`AuctionProtocol.describeBid`) are shown in
// the bid picker AND in the auction record under every seat's bid. Under an
// opponent's bid, "your side must take 90" names the wrong side, so the words
// must name the bidder and never address the reader.

import { describe, expect, it } from 'vitest';
import { ALL_GAMES } from '../src/games/index.js';

describe('describeBid', () => {
  const games = ALL_GAMES.filter((def) => def.auction?.describeBid);

  it('covers the games that describe their own bids', () => {
    expect(games.map((g) => g.id)).toEqual(expect.arrayContaining(['fiveHundred', 'pitch', 'bidWhist', 'pinochle', 'rook', 'skat']));
  });

  it.each(games.map((def) => [def.id, def] as const))('%s: no bid is described as the reader’s', (_id, def) => {
    const bids = (def.auction!.calls ?? []).flatMap((c) => (c.kind === 'bid' ? [c] : []));
    expect(bids.length).toBeGreaterThan(0);
    for (const bid of bids) {
      const text = def.auction!.describeBid!(bid);
      expect(text, text).not.toMatch(/\byou(r|rs)?\b/i);
    }
  });
});
