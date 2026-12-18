// Every bot kit, imported statically and installed on import (botKits.ts).
//
// For code that drives bots synchronously and never ships to a browser: the
// server (InProcessServer plays a Duplicate Bridge (IMPs) board's other table when it
// deals), the bench and the test setup. Browser code must not import this
// file: it would pull every game's bidder back into the chunk that imports it.

import { registerBotKits } from './botKits.js';
import * as bridgeBidding from './bridgeBidder.js';
import * as fiveHundred from './fiveHundredBidder.js';
import * as bidByDiscard from './bidByDiscard.js';
import * as pitch from './pitchBot.js';
import * as bidWhist from './bidWhistBot.js';
import * as pinochle from './pinochleBot.js';
import * as rook from './rookBot.js';
import * as skat from './skatBot.js';
import * as orders from './mutedHornBot.js';
import * as rose from './roseBot.js';

registerBotKits({ bridgeBidding, fiveHundred, bidByDiscard, pitch, bidWhist, pinochle, rook, skat, orders, rose });
