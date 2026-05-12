#!/usr/bin/env node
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

function run(gameMode, strategies, N) {
  let wins = strategies.map(() => 0);
  let totalScores = strategies.map(() => 0);
  let totalBidHits = strategies.map(() => 0);
  for (let h = 0; h < N; h++) {
    const res = simulateOneHandPure(gameMode, strategies, false);
    const scores = res.handScores;
    scores.forEach((s, i) => totalScores[i] += s);
    // Wizard winner = max score this hand
    const max = Math.max(...scores);
    const winners = scores.map((s, i) => s === max ? i : -1).filter(i => i >= 0);
    winners.forEach(i => wins[i] += 1 / winners.length);
    // Bid hits: score > 0 means hit (Wizard miss-by-N = -10*N which is <= 0)
    scores.forEach((s, i) => { if (s > 0) totalBidHits[i]++; });
  }
  return { wins, winRates: wins.map(w => w / N), avgScores: totalScores.map(s => s / N), bidHitRates: totalBidHits.map(h => h / N) };
}

const N = parseInt(process.argv[2] || '1000', 10);
const TEST = process.argv[3] || 'strategist_vs_3tactician';

const STRATS = {
  strategist_vs_3tactician: ['ismcts', 'heuristic', 'heuristic', 'heuristic'],
  forecaster_vs_3tactician: ['lookahead', 'heuristic', 'heuristic', 'heuristic'],
  tactician_vs_3random:     ['heuristic', 'random', 'random', 'random'],
  saboteur_vs_3tactician:   ['saboteur', 'heuristic', 'heuristic', 'heuristic'],
};

const strategies = STRATS[TEST];
console.log(`\nWizard: ${TEST} — ${strategies.join(', ')} — ${N} hands`);
const t0 = Date.now();
const res = run('wizard', strategies, N);
const elapsed = (Date.now() - t0) / 1000;
console.log(`Elapsed: ${elapsed.toFixed(1)}s (${(N / elapsed).toFixed(0)} hands/s)`);
console.log('Seat  Strategy       Win-rate  Avg score   Bid-hit%');
strategies.forEach((s, i) => {
  const wr = (res.winRates[i] * 100).toFixed(1);
  const avg = res.avgScores[i].toFixed(1);
  const hr = (res.bidHitRates[i] * 100).toFixed(1);
  console.log(`  ${i}   ${s.padEnd(13)}  ${wr.padStart(5)}%     ${avg.padStart(6)}     ${hr.padStart(5)}%`);
});
