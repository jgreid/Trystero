// Which bot a server seats (src/server/serverBots.ts): the bot each game
// recommends to a player alone, for every game (the Forecaster, the
// Strategist at Bridge, the Tactician where a def names none), the Tactician
// everywhere when the host has the search switched off; the server
// Strategist decides without a clock (a fixed layout count, the DDS engine);
// and four of them bid and play the first tricks of a Bridge hand through
// the wire.

import { beforeAll, describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient } from '../../src/server/index.js';
import { serverBotFor, serverBotSearch, serverStrategistBot } from '../../src/server/serverBots.js';
import { forecasterBot, strategistBot, tacticianBot } from '../../src/bots/index.js';
import { recommendedBot } from '../../src/core/types.js';
import { DETERMINISTIC_PIMC_WORLDS } from '../../src/bots/bridgePlay.js';
import { GAMES, bridge, bridgeImps, hearts, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

describe('serverBotFor', () => {
  it('seats, in every game, the bot the game recommends to a player alone', () => {
    for (const def of Object.values(GAMES)) {
      expect(serverBotFor(def).id, def.id).toBe(recommendedBot(def));
    }
    expect(serverBotFor(bridge)).toBe(serverStrategistBot);
    expect(serverBotFor(bridgeImps)).toBe(serverStrategistBot);
    expect(serverStrategistBot.id).toBe(strategistBot.id);
    expect(serverBotFor(hearts)).toBe(forecasterBot);
    expect(serverBotFor({ ...whist, botHints: { ...whist.botHints, recommended: undefined as never } })).toBe(tacticianBot);
  });

  it('the server Strategist makes every kind of decision the Strategist makes', () => {
    // It once listed its decisions by hand and left three out (a claim, a postcard, a call of a sealed bid).
    const decisions = (bot: object) => Object.keys(bot).filter((k) => k.startsWith('choose')).sort();
    expect(decisions(serverStrategistBot)).toEqual(decisions(strategistBot));
  });

  it('seats the Tactician everywhere when the host switches the search off', () => {
    expect(serverBotFor(bridge, { search: false })).toBe(tacticianBot);
    expect(serverBotFor(whist, { search: false })).toBe(tacticianBot);
  });
});

describe('the server Strategist at Bridge', () => {
  beforeAll(async () => {
    await serverStrategistBot.prepare?.(bridge);
  });

  it('bids and plays three tricks through the wire, searching over DDS with a fixed layout count', async () => {
    const server = new InProcessServer({ def: bridge, rng: mulberry32(21), handSummaryMs: 0 });
    let scored = false;
    const clients = [0, 1, 2, 3].map((i) => {
      const playerId = `p${i}`;
      const client = new LocalClient({
        playerId,
        bot: serverBotFor(bridge),
        // Deferred, as botFill does: a bot decides inside the server's broadcast.
        send: (msg: ClientMessage) => void setTimeout(() => server.handle(msg), 0),
        rng: mulberry32(100 + i),
        def: bridge,
      });
      server.connect(playerId, (msg: ServerMessage) => {
        if (msg.kind === 'state' && (msg.view?.phase.kind === 'scoring' || (msg.view?.completedTricks.length ?? 0) >= 3)) scored = true;
        if (!scored) client.receive(msg);
      });
      return client;
    });
    for (const c of clients) c.join();
    const deadline = Date.now() + 60_000;
    while (!scored && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
    expect(scored).toBe(true);
    // The last card with a choice was searched over DDS, without a clock: the fixed count.
    expect(serverBotSearch()).toEqual({ engine: 'dds', layouts: DETERMINISTIC_PIMC_WORLDS });
  }, 90_000);
});
