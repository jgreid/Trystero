// C8: the largest server push for every game stays under MAX_WIRE_BYTES.
//
// MAX_WIRE_BYTES (64 KiB) is enforced on DECODE, so a server push that grew
// past it would be rejected by every client — a silent, total outage for the
// game that produced it. This drives a bot-played match per game through
// InProcessServer (four seated LocalClients plus a spectator), encodes every
// message the server sends with the real `encodeServer`, and records the
// largest UTF-8 byte size. The biggest pushes are late-hand `state` views of
// the largest hand (won cards and completed tricks both carry the played
// cards; Bridge adds the auction record and the exposed dummy). Every game's
// largest hand is hand 1 (only Diminishing Whist varies, 7 → 1), so a match
// that plays at least one full hand covers it.
//
// Measured maxima (fixed seed below) are pinned loosely in MEASURED_MAX so a
// large regression shows up here long before it nears the cap.

import { describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { ALL_GAMES } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { encodeServer, MAX_WIRE_BYTES, WIRE_VERSION } from '../../src/wire/index.js';
import type { ClientMessage, PlayerId, ServerMessage } from '../../src/wire/types.js';
import type { GameDef } from '../../src/core/types.js';

const PLAYERS: readonly PlayerId[] = ['p0', 'p1', 'p2', 'p3'];
const SPECTATOR: PlayerId = 'watcher';
const TEXT = new TextEncoder();

interface PushStats {
  readonly maxBytes: number;
  readonly maxKind: string;
  readonly messages: number;
  readonly hands: number;
}

function measureMatch(def: GameDef, seed: number): PushStats {
  // The default target: a whole match (6-24 hands per game), still ~1 s total.
  const server = new InProcessServer({ def, rng: mulberry32(seed), targetScore: def.defaultTargetScore });
  let maxBytes = 0;
  let maxKind = '';
  let messages = 0;
  const record = (msg: ServerMessage): void => {
    const bytes = TEXT.encode(encodeServer(msg)).length;
    messages++;
    if (bytes > maxBytes) {
      maxBytes = bytes;
      maxKind = msg.kind;
    }
  };
  server.connect(SPECTATOR, record);
  server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: SPECTATOR });
  const clients = PLAYERS.map(
    (playerId, i) =>
      new LocalClient({
        playerId,
        bot: tacticianBot,
        send: (msg: ClientMessage) => server.handle(msg),
        rng: mulberry32(seed + i * 17),
        def,
      }),
  );
  PLAYERS.forEach((playerId, i) => {
    server.connect(playerId, (msg) => {
      record(msg);
      clients[i]!.receive(msg);
    });
  });
  for (const c of clients) c.join();
  expect(server.isOver()).toBe(true);
  return { maxBytes, maxKind, messages, hands: server.getMatch().handNumber };
}

// Largest push per game over the seeded match below, in bytes (measured
// 2026-09, wire v3). The asserted ceiling is 2× the measurement — a real
// regression trips it long before the 64 KiB cap, while ordinary drift (a new
// optional field) does not. Update the number when a deliberate view change
// moves it.
// Against the 65,536-byte cap the worst case (Bridge IMPs, ~8.0 KB) leaves an
// ~8× margin.
const MEASURED_MAX: Readonly<Record<string, number>> = {
  sloppySeconds: 7140,
  whist: 7138,
  cutthroatWhist: 7265,
  ohHell: 4262,
  hearts: 7448,
  wizard: 4254,
  diminishingWhist: 3928,
  spades: 7671,
  bridge: 7930,
  bridgeImps: 8030,
  euchre: 3702,
  knockoutWhist: 3908,
  ninetyNine: 4907,
  fiveHundred: 6357,
  blackMaria: 7893,
  romanianWhist: 4459,
  contractWhist: 4428,
  pitch: 5076,
  bidWhist: 7763,
  // Twelve cards a hand, and every seat's meld (cards and names) on the table.
  pinochle: 11343,
  // Nine cards a hand, the bid and the nest's five card backs.
  rook: 6680,
  // Three seats and ten cards a hand: a small table.
  skat: 6717,
  mutedHorn: 6311,
  underTheRose: 4805,
};

describe('wire: largest server push stays under MAX_WIRE_BYTES (C8)', () => {
  for (const def of ALL_GAMES) {
    it(`${def.id}: every push of a bot-played match encodes below the cap`, () => {
      const stats = measureMatch(def, 4242);
      expect(stats.hands).toBeGreaterThanOrEqual(1);
      expect(stats.maxBytes).toBeLessThan(MAX_WIRE_BYTES);
      // Every shipped game is pinned; a new game must add its measurement.
      const pinned = MEASURED_MAX[def.id];
      expect(pinned, `add ${def.id}'s measured max (${stats.maxBytes} B) to MEASURED_MAX`).toBeDefined();
      expect(stats.maxBytes).toBeLessThan(pinned! * 2);
      // The biggest message is a projected view, never a control message.
      expect(['state', 'welcome']).toContain(stats.maxKind);
    });
  }
});
