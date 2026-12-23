import { defineConfig } from 'vite'

// The demo site for GitHub Pages (npm run build:site → site/). Not part of the npm package.
export default defineConfig({
  root: 'demo',
  base: './', // works at any address (…github.io/RIXEditor/)
  build: {
    outDir: '../site',
    emptyOutDir: true,
    // Same as vite.config.ts: keep light-dark() as is.
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5', 'ios17.5'],
  },
})
