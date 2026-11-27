import { defineConfig, devices } from '@playwright/test'

const PORT = 5181

export default defineConfig({
  testDir: 'e2e',
  outputDir: '../../.scratch/playwright-results',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @openpages/demo exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/e2e.html`,
    reuseExistingServer: !process.env.CI,
  },
})
