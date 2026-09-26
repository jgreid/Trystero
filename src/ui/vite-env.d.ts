// Build-time constants injected by `define` in vite.config.ts (and mirrored in
// vitest.config.ts for the jsdom tests). `__APP_VERSION__` is package.json's
// `version`, so the UI can never show a version that drifts from the release.
declare const __APP_VERSION__: string;

// `VITE_*` variables read by src/ui/data/buildConfig.ts (set by the deploy workflow).
interface ImportMetaEnv {
  readonly VITE_LOBBY_URL?: string;
}
