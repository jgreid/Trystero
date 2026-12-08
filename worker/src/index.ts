// The Worker's entry module: the fetch handler and the Durable Object classes,
// and nothing else. workerd reads every named export of the entry as a handler
// or a Durable Object class, and current versions refuse to start on one that
// is neither ("Incorrect type for map entry 'CREATE_MATCH_LIMIT'"), which is
// what `npm run dev` hit while the limits and helpers were exported from here.
// They live in app.ts, where the tests import them.

import app from './app.js';

export { MatchRoom, FeedbackLog, DailyLeague } from './app.js';
export default app;
