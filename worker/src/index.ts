// The Worker's entry module: the fetch handler and the Durable Object classes,
// the one piece of setup only a real Worker needs (the Bridge solver), and
// nothing else. workerd reads every named export of the entry as a handler
// or a Durable Object class, and current versions refuse to start on one that
// is neither ("Incorrect type for map entry 'CREATE_MATCH_LIMIT'"), which is
// what `npm run dev` hit while the limits and helpers were exported from here.
// They live in app.ts, where the tests import them.

import app from './app.js';
import { setDdsFactory } from '../../src/modules/ddsSolver.js';
import { loadWorkerDds } from './ddsWasm.js';

// Bridge's bots search over DDS; a Worker has to be handed its WebAssembly as
// an imported module (ddsWasm.ts). Nothing loads until a Bridge bot first plays.
setDdsFactory(loadWorkerDds);

export { MatchRoom, FeedbackLog, DailyLeague, SpendMeter } from './app.js';
export default app;
