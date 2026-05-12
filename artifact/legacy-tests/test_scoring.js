const fs = require('fs');
const src = fs.readFileSync('/home/claude/trystero.jsx', 'utf8');
const dividerIdx = src.indexOf('// VISUAL COMPONENTS');
const pureJs = src.slice(0, src.lastIndexOf('// =====', dividerIdx));
const cleaned = pureJs.replace(/^import\s+React,\s*\{[^}]*\}\s+from\s+['"]react['"];?\s*$/m, '');
fs.writeFileSync('/tmp/trystero_pure.js', cleaned + '\nmodule.exports = { computeHandScoresWizard, computeHandScoresOhHell, computeHandScoresHearts, computeHandScoresWhist, computeHandScoresSS };\n');
const T = require('/tmp/trystero_pure.js');

let pass = 0, fail = 0;
function check(name, expected, actual) {
  const ok = JSON.stringify(expected) === JSON.stringify(actual);
  if (ok) { pass++; console.log('  ok:', name); }
  else { fail++; console.log('FAIL:', name, '\n  expected:', expected, '\n  actual:', actual); }
}

// Build a player with N tricks won (4 cards per trick)
function makePlayer(tricks) {
  return { wonCards: Array.from({ length: tricks * 4 }, (_, i) => ({ id: 'c' + i })) };
}

// Wizard scoring tests
{
  // Hit exactly: 20 + 10*bid
  const players = [makePlayer(3), makePlayer(1), makePlayer(2), makePlayer(1)];
  const r = T.computeHandScoresWizard(players, false, { bids: [3, 1, 2, 1] });
  check('Wizard: bid 3 hit → 50', 50, r.handScores[0]);
  check('Wizard: bid 1 hit → 30', 30, r.handScores[1]);
  check('Wizard: bid 2 hit → 40', 40, r.handScores[2]);
  check('Wizard: bid 1 hit → 30', 30, r.handScores[3]);
}
{
  // Misses
  const players = [makePlayer(5), makePlayer(0), makePlayer(7), makePlayer(0)];
  const r = T.computeHandScoresWizard(players, false, { bids: [3, 1, 2, 0] });
  check('Wizard: bid 3 took 5 → -20', -20, r.handScores[0]);
  check('Wizard: bid 1 took 0 → -10', -10, r.handScores[1]);
  check('Wizard: bid 2 took 7 → -50', -50, r.handScores[2]);
  check('Wizard: bid 0 took 0 → 20 (hit 0 = 20)', 20, r.handScores[3]);
}
{
  // Edge case: nil bids
  const players = [makePlayer(0), makePlayer(1), makePlayer(0), makePlayer(0)];
  const r = T.computeHandScoresWizard(players, false, { bids: [0, 0, 0, 0] });
  check('Wizard: all bid 0, P0 hit → 20', 20, r.handScores[0]);
  check('Wizard: bid 0 took 1 → -10', -10, r.handScores[1]);
}

// Oh Hell scoring tests
{
  const players = [makePlayer(3), makePlayer(2), makePlayer(1), makePlayer(1)];
  const r = T.computeHandScoresOhHell(players, false, { bids: [3, 1, 2, 1] });
  check('OhHell: bid 3 hit → 40', 40, r.handScores[0]);
  check('OhHell: bid 1 took 2 (miss) → 0', 0, r.handScores[1]);
  check('OhHell: bid 2 took 1 (miss) → 0', 0, r.handScores[2]);
  check('OhHell: bid 1 hit → 20', 20, r.handScores[3]);
}

// Hearts scoring tests — basic 13 hearts + Q♠ = 26 points
{
  // Player 0 takes 5 hearts + queen = 18
  // Others take various
  const heartCards = [];
  for (let r = 2; r <= 14; r++) heartCards.push({ suit: 'hearts', rank: r, id: 'h' + r });
  const queenSpades = { suit: 'spades', rank: 12, id: 's12' };
  const players = [
    { wonCards: [...heartCards.slice(0, 5), queenSpades] },  // 5h + Q = 18 pts
    { wonCards: heartCards.slice(5, 10) },                    // 5h = 5
    { wonCards: heartCards.slice(10, 13) },                   // 3h = 3
    { wonCards: [] },                                          // 0
  ];
  const r = T.computeHandScoresHearts(players);
  check('Hearts: 5h + Q♠ → 18 (no moon)', 18, r.handScores[0]);
  check('Hearts: 5h → 5', 5, r.handScores[1]);
  check('Hearts: 3h → 3', 3, r.handScores[2]);
  check('Hearts: 0 → 0', 0, r.handScores[3]);
}
{
  // Shoot the moon
  const heartCards = [];
  for (let rk = 2; rk <= 14; rk++) heartCards.push({ suit: 'hearts', rank: rk, id: 'h' + rk });
  const queenSpades = { suit: 'spades', rank: 12, id: 's12' };
  const players = [
    { wonCards: [...heartCards, queenSpades] }, // all 26
    { wonCards: [] }, { wonCards: [] }, { wonCards: [] },
  ];
  const r = T.computeHandScoresHearts(players);
  check('Hearts moon: shooter → 0', 0, r.handScores[0]);
  check('Hearts moon: other → 26', 26, r.handScores[1]);
  check('Hearts moon: other → 26', 26, r.handScores[2]);
  check('Hearts moon: other → 26', 26, r.handScores[3]);
}

console.log(`\n${pass}/${pass+fail} passed`);
