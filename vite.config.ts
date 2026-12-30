import { defineConfig } from 'vitest/config'

export default defineConfig({
  build: {
    // Three entries: index (every feature), core (core features + `use`), features (the opt-in features for `use`); shared code goes into chunks.
    lib: { entry: { index: 'src/index.ts', core: 'src/core-entry.ts', features: 'src/features-entry.ts', style: 'src/style.css', 'content-css': 'src/content.css' }, formats: ['es'] },
    cssCodeSplit: true, // needed so style.css and content.css can be their own entries (dist/style.css, dist/content.css)
    // Our browsers (latest 2 versions) all have light-dark(): keep it as is (older targets swap in a workaround that
    // only works when our own CSS sets color-scheme, so the default "follow the page" theme would break).
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5", "ios17.5"],
    // One output file per source file: an app's bundler can then drop every feature file it doesn't import
    // (package.json sideEffects: only CSS). In one shared file, top-level data (emoji, colours…) would always come along.
    rollupOptions: { external: /^prosemirror-/, output: { preserveModules: true, preserveModulesRoot: 'src', assetFileNames: (asset) => (asset.names[0] === 'content-css.css' ? 'content.css' : '[name][extname]') } },
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] }, // e2e/: browser tests, run by Playwright
})
