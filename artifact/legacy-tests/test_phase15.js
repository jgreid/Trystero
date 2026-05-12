const fs = require('fs');
const src = fs.readFileSync('/home/claude/trystero.jsx', 'utf8');
const dividerIdx = src.indexOf('// VISUAL COMPONENTS');
const pureJs = src.slice(0, src.lastIndexOf('// =====', dividerIdx));
const cleaned = pureJs.replace(/^import\s+React,\s*\{[^}]*\}\s+from\s+['"]react['"];?\s*$/m, '');
fs.writeFileSync('/tmp/trystero_pure.js', cleaned + '\nmodule.exports = { simulateOneHandPure };\n');
const { simulateOneHandPure } = require('/tmp/trystero_pure.js');

const GAMES = ['sloppySeconds', 'whist', 'ohHell', 'hearts', 'wizard'];
for (const game of GAMES) {
  let totalTotals = 0;
  let winners = 0;
  for (let i = 0; i < 200; i++) {
    const r = simulateOneHandPure(game, ['heuristic','heuristic','heuristic','heuristic'], false);
    totalTotals += r.handScores.reduce((a,b)=>a+b,0);
    if (r.winner !== null && r.winner !== undefined) winners++;
  }
  console.log(`${game.padEnd(15)} avg-total: ${(totalTotals/200).toFixed(1).padStart(8)}  winners: ${winners}/200`);
}
