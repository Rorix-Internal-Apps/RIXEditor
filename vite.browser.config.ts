import { defineConfig } from 'vite'

// The browser build (dist/browser/): for pages without a bundler (`<script type="module">`, no import map).
// ProseMirror is bundled in, so there are no bare imports; the three entries share chunks (one copy of ProseMirror:
// two copies would break it). Minified. The normal build (vite.config.ts) stays the one for apps with a bundler.
export default defineConfig({
  build: {
    outDir: 'dist/browser',
    lib: { entry: { index: 'src/index.ts', core: 'src/core-entry.ts', features: 'src/features-entry.ts' }, formats: ['es'] },
    minify: true,
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5', 'ios17.5'], // same as vite.config.ts
    // output.minify: library mode keeps whitespace and comments in ES output otherwise (only names are shortened)
    // The chunk with every feature is "features" (Rollup would name it after one of its files, e.g. a feature)
    rollupOptions: {
      output: {
        chunkFileNames: (chunk) => `chunks/${chunk.moduleIds.some((id) => id.replace(/\\/g, '/').endsWith('src/registry/featureList.ts')) ? 'features' : '[name]'}-[hash].js`,
        minify: true,
      },
    },
  },
})
