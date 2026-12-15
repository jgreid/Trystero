import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The app shows its own version (Welcome modal brand line). Read it from
// package.json at build time so it can never drift from the release.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// And the commit it was built from, for Diagnostics and the crash screen:
// CI's GITHUB_SHA, else the checkout's HEAD, else "unknown" (a tarball build).
function gitSha(): string {
  const fromCi = process.env['GITHUB_SHA'];
  if (fromCi) return fromCi.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

// The service worker (src/ui/sw.js: solo play with no network). Once the
// bundle is on disk, list it and write dist/sw.js as that file under one
// line of data: the shell (the page, the manifest, the icons), every file
// under assets/, and a version hashed over the names and the page itself.
// Asset names carry their content hash and index.html names its entry chunks,
// so any change to what ships changes the version, and with it the worker.
function offlineWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'trystero-offline-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      let top: string[];
      try {
        top = readdirSync(outDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
      } catch {
        return; // a build that wrote nothing (it failed before this hook)
      }
      if (!top.includes('index.html')) return;
      const shell = ['./', ...top.filter((f) => f !== 'index.html' && f !== 'sw.js').sort()];
      const assets = readdirSync(join(outDir, 'assets'))
        .filter((f) => !f.endsWith('.map'))
        .sort()
        .map((f) => `assets/${f}`);
      const hash = createHash('sha256').update(readFileSync(join(outDir, 'index.html')));
      for (const f of [...shell, ...assets]) hash.update(f);
      for (const f of shell.slice(1)) hash.update(readFileSync(join(outDir, f)));
      const build = { version: `${pkg.version}-${hash.digest('hex').slice(0, 10)}`, shell, assets };
      const source = readFileSync(new URL('./src/ui/sw.js', import.meta.url), 'utf8');
      writeFileSync(join(outDir, 'sw.js'), `const BUILD = ${JSON.stringify(build)};\n${source}`);
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __GIT_SHA__: JSON.stringify(gitSha()),
  },
  // Tailwind 4 runs as a Vite plugin (the route Tailwind recommends for Vite
  // projects): no PostCSS config, no autoprefixer — Tailwind's Lightning CSS
  // pipeline handles vendor prefixes. Theme + directives live in
  // src/ui/styles/theme.css (`@import 'tailwindcss'` + `@theme`).
  plugins: [tailwindcss(), react(), offlineWorker()],
  resolve: {
    // The engine ships ESM with `.js` import specifiers; let Vite resolve them
    // from `.ts` sources at dev time without a build step.
    extensions: ['.tsx', '.ts', '.jsx', '.js'],
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  // Workers are ES modules (both are created with `type: 'module'`) so they
  // can split a dynamic import into its own chunk: the DDS solver
  // (modules/ddsSolver.ts, ~180 KB gz) loads only when a Bridge bot first
  // plays a card, instead of riding inside every worker bundle.
  worker: {
    format: 'es',
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'dds', test: /node_modules[\\/]bridge-dds[\\/]/ }] } } },
  },
  build: {
    // Sizes are gated by bin/check-bundle-size.ts (gzipped, per chunk). The one
    // chunk over Vite's 500 kB note is the lazy DDS solver, mostly WebAssembly.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // React's runtime in its own chunk. It is the one dependency that
        // moves in big steps (React 19's react-dom is ~24 KB gz larger than
        // 18's), and it changes only on upgrades, so splitting it keeps the
        // main-chunk budget (bin/check-bundle-size.ts) a measure of OUR code
        // and lets the browser cache the runtime across app deploys.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            // The DDS WebAssembly solver, lazily loaded (see `worker` above).
            { name: 'dds', test: /node_modules[\\/]bridge-dds[\\/]/ },
          ],
        },
      },
    },
  },
});
