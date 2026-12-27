import { defineConfig } from '@playwright/test'

const BASE = '/balade-open-data/'
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:4321${BASE}`,
    launchOptions: {
      ...(process.env.NAVIGATEUR && { executablePath: process.env.NAVIGATEUR }),
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'ordinateur', use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: { command: 'npm run build && npm run apercu -- --port 4321', env: { BASE }, url: `http://localhost:4321${BASE}`, reuseExistingServer: false, timeout: 120_000 },
})
