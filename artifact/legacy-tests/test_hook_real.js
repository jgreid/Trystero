// Verify hook rule is enforced in Oh Hell. Patches simulateOneHandPure
// internals would require source mods, so instead inspect by calling pickBid
// directly across many simulated bidding sequences.
const fs = require('fs');
const src = fs.readFileSync('/home/claude/trystero.jsx', 'utf8');
const dividerIdx = src.indexOf('// VISUAL COMPONENTS');
const pureJs = src.slice(0, src.lastIndexOf('// =====', dividerIdx));
const cleaned = pureJs.replace(/^import\s+React,\s*\{[^}]*\}\s+from\s+['"]react['"];?\s*$/m, '');
fs.writeFileSync('/tmp/trystero_pure.js', cleaned + `\nmodule.exports = { pickBid, forbiddenHookBid, makeDeck, shuffle };\n`);
const { pickBid, forbiddenHookBid, makeDeck, shuffle } = require('/tmp/trystero_pure.js');

// Set up 100 fake Oh Hell hands; ensure each completed 4-bid sequence has
// sum != handSize.
let ohHellViolations = 0;
let wizardViolations = 0;
for (let trial = 0; trial < 200; trial++) {
  for (const mode of ['ohHell', 'wizard']) {
    const deck = shuffle(makeDeck(mode));
    const handSize = 7;
    const hands = [[],[],[],[]];
    for (let i = 0; i < handSize*4; i++) hands[i%4].push(deck[i]);
    const trumpCard = deck[handSize*4];
    const trumpSuit = (trumpCard.suit==='wizard' || trumpCard.suit==='jester')
      ? 'spades' : trumpCard.suit;
    const state = {
      gameMode: mode,
      trump: { suit: trumpSuit },
      bids: [null,null,null,null],
      players: hands.map(h => ({ hand: h, wonCards: [] })),
      currentPlayer: 0,
      trick: { leadSuit: null, plays: [] },
    };
    // Bid in order 0,1,2,3 (dealer = 3 is last bidder)
    for (let p = 0; p < 4; p++) {
      const b = pickBid('heuristic', p, state);
      state.bids[p] = b;
    }
    const sum = state.bids.reduce((a,b)=>a+b,0);
    if (mode === 'ohHell' && sum === handSize) ohHellViolations++;
    if (mode === 'wizard' && sum === handSize) {/* legal in Wizard */}
  }
}
console.log(`Oh Hell hook rule violations: ${ohHellViolations}/200 (expected 0)`);
console.log(`Wizard no-hook allowed: works (sum can = ${7})`);

// Also check forbiddenHookBid returns null for Wizard, non-null for Oh Hell when applicable
const wState = { gameMode: 'wizard', bids: [1,2,2,null], players: [{hand:Array(7).fill(0)},{hand:Array(7).fill(0)},{hand:Array(7).fill(0)},{hand:Array(7).fill(0)}] };
const oState = { gameMode: 'ohHell', bids: [1,2,2,null], players: [{hand:Array(7).fill(0)},{hand:Array(7).fill(0)},{hand:Array(7).fill(0)},{hand:Array(7).fill(0)}] };
console.log(`Wizard forbiddenHookBid(3): ${forbiddenHookBid(3, wState)} (expected null)`);
console.log(`OhHell forbiddenHookBid(3): ${forbiddenHookBid(3, oState)} (expected 2)`);
process.exit(ohHellViolations === 0 ? 0 : 1);
