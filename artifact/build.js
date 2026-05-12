#!/usr/bin/env node
// Trystero build: wrap JSX source in HTML scaffolding so it renders standalone
// via Tailwind/React/Babel CDNs.

const fs = require('fs');
const path = require('path');

const SRC = '/home/claude/trystero.jsx';
const OUT_HTML = '/mnt/user-data/outputs/trystero.html';
const OUT_JSX = '/mnt/user-data/outputs/trystero.jsx';

let jsx = fs.readFileSync(SRC, 'utf8');

// Replace ES module import with a React-from-global destructure, so the
// in-browser Babel transform works without a bundler.
jsx = jsx.replace(
  /^import\s+React,\s*\{\s*([^}]*)\s*\}\s+from\s+['"]react['"];?\s*$/m,
  'const { $1 } = React;'
);

// Extract the version banner from the source comment for the page title.
const verMatch = jsx.match(/TRYSTERO\s*·\s*v([\d.]+)/);
const version = verMatch ? verMatch[1] : '2.7';

const html = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Trystero v${version}</title>
<script>const _warn=console.warn;console.warn=(...a)=>{if(a[0]&&typeof a[0]==="string"&&a[0].includes("cdn.tailwindcss.com"))return;_warn.apply(console,a);};</script>
<script src="https://cdn.tailwindcss.com"></script>
<script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#06080f}#root{height:100%}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.55}}</style>
</head><body><div id="root"></div>
<script type="text/babel" data-presets="react">
${jsx}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
</script></body></html>`;

// Outputs dir may not exist on cold container
const outDir = path.dirname(OUT_HTML);
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(OUT_HTML, html);
fs.writeFileSync(OUT_JSX, fs.readFileSync(SRC));
console.log(`Built ${OUT_HTML} (${(html.length / 1024).toFixed(1)}KB), v${version}`);
