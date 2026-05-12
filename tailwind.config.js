/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/ui/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // v3.0 token aliases — exposed for ad-hoc use, but the canonical
        // way to consume the theme is via the --t-* CSS variables in
        // src/ui/styles/theme.css. Tailwind class names like
        // `text-[var(--t-gold)]` work without any extra config.
      },
      fontFamily: {
        serif: ['"Cormorant Garamond"', 'serif'],
        sans: ['Outfit', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
