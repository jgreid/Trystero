import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The app shows its own version (Welcome modal brand line). Read it from
// package.json at build time so it can never drift from the release.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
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
  build: {
    rolldownOptions: {
      output: {
        // React's runtime in its own chunk. It is the one dependency that
        // moves in big steps (React 19's react-dom is ~24 KB gz larger than
        // 18's), and it changes only on upgrades, so splitting it keeps the
        // main-chunk budget (bin/check-bundle-size.ts) a measure of OUR code
        // and lets the browser cache the runtime across app deploys.
        codeSplitting: {
          groups: [{ name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
});
