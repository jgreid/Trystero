#!/usr/bin/env node
// Adversarial Wizard testing: verify each edge case fires correctly during real play.
const fs = require('fs');
const src = fs.readFileSync('/home/claude/trystero.jsx', 'utf8');
const dividerIdx = src.indexOf('// VISUAL COMPONENTS');
const pureJs = src.slice(0, src.lastIndexOf('// =====', dividerIdx));
const cleaned = pureJs.replace(
  /^import\s+React,\s*\{\s*[^}]*\s*\}\s+from\s+['"]react['"];?\s*$/m,
  '// (React import stripped for Node harness)'
);
fs.writeFileSync('/tmp/trystero_pure.js', cleaned + `\nmodule.exports = { simulateOneHandPure, determineWinner, getLegalMoves, makeDeck, nextLeadSuit, IS_SPECIAL_CARD };\n`);
const T = require('/tmp/trystero_pure.js');

let tests = 0, fails = 0;
function check(name, cond) {
  tests++;
  if (!cond) { fails++; console.log('FAIL:', name); }
  else { console.log('  ok:', name); }
}

// 1. determineWinner: first wizard wins
{
  const W = { suit: 'wizard', rank: 15, id: 'w1' };
  const aceHearts = { suit: 'hearts', rank: 14, id: 'h14' };
  const plays = [
    { playerIdx: 0, card: aceHearts },
    { playerIdx: 1, card: W },
    { playerIdx: 2, card: { suit: 'hearts', rank: 13, id: 'h13' } },
    { playerIdx: 3, card: { suit: 'spades', rank: 14, id: 's14' } }, // even if spades was trump
  ];
  check('wizard beats trump ace', T.determineWinner(plays, 'hearts', 'spades') === 1);
}

// 2. determineWinner: first wizard among multiple wins
{
  const plays = [
    { playerIdx: 0, card: { suit: 'wizard', rank: 15, id: 'w1' } },
    { playerIdx: 1, card: { suit: 'wizard', rank: 15, id: 'w2' } },
    { playerIdx: 2, card: { suit: 'wizard', rank: 15, id: 'w3' } },
    { playerIdx: 3, card: { suit: 'wizard', rank: 15, id: 'w4' } },
  ];
  check('first wizard among 4 wizards wins', T.determineWinner(plays, 'wizard', 'spades') === 0);
}

// 3. determineWinner: jester led, next non-special fixes lead
{
  const plays = [
    { playerIdx: 0, card: { suit: 'jester', rank: 0, id: 'j1' } },     // leader
    { playerIdx: 1, card: { suit: 'hearts', rank: 5,  id: 'h5'  } },   // fixes lead to hearts
    { playerIdx: 2, card: { suit: 'hearts', rank: 14, id: 'h14' } },   // higher heart, takes
    { playerIdx: 3, card: { suit: 'clubs',  rank: 14, id: 'c14' } },   // off-suit
  ];
  check('jester led, hearts fixes lead, ace hearts wins', T.determineWinner(plays, 'jester', 'spades') === 2);
}

// 4. determineWinner: all 4 jesters — leader wins
{
  const plays = [
    { playerIdx: 0, card: { suit: 'jester', rank: 0, id: 'j1' } },
    { playerIdx: 1, card: { suit: 'jester', rank: 0, id: 'j2' } },
    { playerIdx: 2, card: { suit: 'jester', rank: 0, id: 'j3' } },
    { playerIdx: 3, card: { suit: 'jester', rank: 0, id: 'j4' } },
  ];
  check('all 4 jesters — leader wins', T.determineWinner(plays, 'jester', 'spades') === 0);
}

// 5. getLegalMoves: when lead is a real suit and you have it, you must follow — but specials still legal
{
  const hand = [
    { suit: 'hearts', rank: 5, id: 'h5' },
    { suit: 'hearts', rank: 7, id: 'h7' },
    { suit: 'spades', rank: 14, id: 's14' },
    { suit: 'wizard', rank: 15, id: 'w1' },
    { suit: 'jester', rank: 0, id: 'j1' },
  ];
  const legal = T.getLegalMoves(hand, 'hearts');
  // Expect: 2 hearts + 1 wizard + 1 jester = 4 legal cards
  const ids = legal.map(c => c.id).sort();
  check('specials always legal even when can follow', JSON.stringify(ids) === JSON.stringify(['h5', 'h7', 'j1', 'w1']));
}

// 6. getLegalMoves: lead is wizard or jester => everything legal
{
  const hand = [
    { suit: 'hearts', rank: 5, id: 'h5' },
    { suit: 'spades', rank: 14, id: 's14' },
  ];
  check('wizard-led: anything legal', T.getLegalMoves(hand, 'wizard').length === 2);
  check('jester-led: anything legal', T.getLegalMoves(hand, 'jester').length === 2);
}

// 7. getLegalMoves: void of led suit => everything legal (still includes specials)
{
  const hand = [
    { suit: 'clubs', rank: 5, id: 'c5' },
    { suit: 'wizard', rank: 15, id: 'w1' },
  ];
  // Lead is hearts; player has no hearts. Everything's legal.
  check('void of lead: all cards legal', T.getLegalMoves(hand, 'hearts').length === 2);
}

// 8. nextLeadSuit: wizard played first does NOT fix the lead to a real suit
{
  const wizard = { suit: 'wizard', rank: 15, id: 'w1' };
  // Before: lead is null. Wizard played first.
  check('wizard first → lead stays special', T.nextLeadSuit(null, wizard) === 'wizard');
}

// 9. nextLeadSuit: jester led, then non-special fixes the lead
{
  const heart5 = { suit: 'hearts', rank: 5, id: 'h5' };
  check('jester-led then heart → lead fixes to hearts',
    T.nextLeadSuit('jester', heart5) === 'hearts');
}

// 10. nextLeadSuit: once fixed to a real suit, no further changes
{
  const wizard = { suit: 'wizard', rank: 15, id: 'w1' };
  const jester = { suit: 'jester', rank: 0, id: 'j1' };
  check('lead fixed to hearts, wizard played → stays hearts',
    T.nextLeadSuit('hearts', wizard) === 'hearts');
  check('lead fixed to hearts, jester played → stays hearts',
    T.nextLeadSuit('hearts', jester) === 'hearts');
}

// 11. makeDeck: wizard mode produces 60 cards
{
  const d = T.makeDeck('wizard');
  const wizardCount = d.filter(c => c.suit === 'wizard').length;
  const jesterCount = d.filter(c => c.suit === 'jester').length;
  check('wizard deck has 60 cards', d.length === 60);
  check('wizard deck has 4 wizards', wizardCount === 4);
  check('wizard deck has 4 jesters', jesterCount === 4);
}

// 12. makeDeck: other modes produce 52 cards
{
  for (const mode of ['hearts', 'sloppySeconds', 'whist', 'ohHell']) {
    check(`${mode} deck has 52 cards`, T.makeDeck(mode).length === 52);
  }
}

console.log(`\n${tests - fails}/${tests} passed`);
process.exit(fails === 0 ? 0 : 1);
