// The hand record (src/wire/handRecord.ts): a hand's calls and cards as one
// short string. It reads back to what was written, refuses what is not a
// record (the Worker stores it on that check alone), and will not write a
// call or card that has no letter in it.

import { describe, expect, it } from 'vitest';
import { PLAY_RE, decodePlay, encodePlay } from '../../src/wire/handRecord.js';
import type { Call } from '../../src/core/types.js';

const calls: Call[] = [
  { kind: 'bid', level: 1, strain: 'notrump' },
  { kind: 'pass' },
  { kind: 'bid', level: 7, strain: 'clubs' },
  { kind: 'double' },
  { kind: 'redouble' },
  { kind: 'pass' },
  { kind: 'pass' },
  { kind: 'pass' },
];
const cards = [
  { suit: 'spades', rank: 14 },
  { suit: 'hearts', rank: 10 },
  { suit: 'diamonds', rank: 2 },
  { suit: 'clubs', rank: 11 },
] as const;

describe('hand record', () => {
  it('writes calls and cards and reads them back', () => {
    const text = encodePlay(calls, cards);
    expect(text).toBe('1NP7CXRPPP|ASTH2DJC');
    expect(decodePlay(text!)).toEqual({ calls, cards });
  });

  it('holds a passed-out board and an unfinished one', () => {
    expect(encodePlay([{ kind: 'pass' }, { kind: 'pass' }, { kind: 'pass' }, { kind: 'pass' }], [])).toBe('PPPP|');
    expect(decodePlay('|')).toEqual({ calls: [], cards: [] });
  });

  it('refuses what is not a record', () => {
    for (const bad of ['', 'PPPP', '8N|', '1Z|', 'P|1S', 'P|AS2', 'P|AS|2H', '1n|', `${'P'.repeat(81)}|`, `|${'AS'.repeat(53)}`, 'P|AS<script>']) {
      expect(PLAY_RE.test(bad), bad).toBe(false);
      expect(decodePlay(bad), bad).toBeNull();
    }
  });

  it('will not write a bid or a card that has no letter here', () => {
    expect(encodePlay([{ kind: 'bid', level: 7, strain: 'notrump', misere: 'open' }], [])).toBeNull();
    expect(encodePlay([{ kind: 'bid', level: 4, strain: 'notrump', direction: 'down' }], [])).toBeNull();
    expect(encodePlay([], [{ suit: 'wizard', rank: 14 }])).toBeNull();
    expect(encodePlay([], [{ suit: 'spades', rank: 15 }])).toBeNull();
  });
});
