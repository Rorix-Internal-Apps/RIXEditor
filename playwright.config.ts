import { defineConfig, devices } from '@playwright/test'

// Browser tests (npm run test:browsers): the editor in real Chrome, Firefox and Safari (WebKit), plus phone sizes with
// touch. Edge is Chromium, so the Chrome run covers it. Vite serves e2e/index.html straight from the sources
// (--bypass-lock: runs next to an open `npm run dev`).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: 0, // two timing tests retry once themselves (e2e/editor.spec.ts); everything else must pass first time
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5198' },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5198 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5198/e2e/index.html',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'safari', use: { ...devices['Desktop Safari'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
})
