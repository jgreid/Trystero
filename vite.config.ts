import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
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

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __GIT_SHA__: JSON.stringify(gitSha()),
  },
  // Tailwind 4 runs as a Vite plugin (the route Tailwind recommends for Vite
  // projects): no PostCSS config, no autoprefixer — Tailwind's Lightning CSS
  // pipeline handles vendor prefixes. Theme + directives live in
  // src/ui/styles/theme.css (`@import 'tailwindcss'` + `@theme`).
  plugins: [tailwindcss(), react()],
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
