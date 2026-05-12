#!/usr/bin/env node
// Smoke test: 4 games × 6 bots = 24 configurations. Each runs N hands as
// bot vs 3 Tacticians (or vs 3 Saboteurs for the Tactician test to avoid
// homogeneous-strategy edge cases). Expected: all complete without throwing.

const fs = require('fs');
const src = fs.readFileSync('/home/claude/trystero.jsx', 'utf8');
const dividerIdx = src.indexOf('// VISUAL COMPONENTS');
const pureJs = src.slice(0, src.lastIndexOf('// =====', dividerIdx));
const cleaned = pureJs.replace(
  /^import\s+React,\s*\{\s*[^}]*\s*\}\s+from\s+['"]react['"];?\s*$/m,
  '// (React import stripped for Node harness)'
);
fs.writeFileSync('/tmp/trystero_pure.js', cleaned + `\nmodule.exports = { simulateOneHandPure };\n`);
const { simulateOneHandPure } = require('/tmp/trystero_pure.js');

const GAMES = ['sloppySeconds', 'whist', 'ohHell', 'hearts', 'wizard'];
const BOTS  = ['random', 'saboteur', 'heuristic', 'heuristic2', 'lookahead', 'ismcts'];
const N = 25; // small per cell — we're testing it RUNS, not measuring strength

let pass = 0, fail = 0;
const failures = [];

for (const game of GAMES) {
  for (const bot of BOTS) {
    const strategies = [bot, 'heuristic', 'heuristic', 'heuristic'];
    try {
      let errors = 0;
      for (let h = 0; h < N; h++) {
        const res = simulateOneHandPure(game, strategies, false);
        // Sanity: handScores is array of 4 numbers
        if (!Array.isArray(res.handScores) || res.handScores.length !== 4) {
          errors++;
        }
        if (res.handScores.some(s => !Number.isFinite(s))) {
          errors++;
        }
      }
      if (errors === 0) {
        pass++;
        process.stdout.write('.');
      } else {
        fail++;
        failures.push(`${game}/${bot}: ${errors} sanity errors`);
        process.stdout.write('X');
      }
    } catch (e) {
      fail++;
      failures.push(`${game}/${bot}: THREW ${e.message}`);
      process.stdout.write('!');
    }
  }
  process.stdout.write(' ');
}
process.stdout.write('\n');
console.log(`\nResult: ${pass}/${pass+fail} configs clean`);
if (failures.length > 0) {
  console.log('\nFailures:');
  failures.forEach(f => console.log('  -', f));
}
process.exit(fail === 0 ? 0 : 1);
