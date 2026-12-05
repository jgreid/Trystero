// Test setup: install every bot kit (src/bots/botKits.ts) before each test
// file. Tests drive bots synchronously, as the server does; in the browser the
// kits are lazy chunks a bot's `prepare` loads. tests/botKits.test.ts covers
// the lazy path in a fresh module graph. Listed in vitest.config.ts setupFiles.
import '../src/bots/allBotKits.js';
