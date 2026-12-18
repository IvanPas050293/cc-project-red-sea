import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'node',
      testMatch: [
        '**/position-report.spec.ts',
        '**/snapshot-collector.spec.ts',
        '**/snapshot.spec.ts',
      ],
      use: {},
    },
    {
      name: 'chromium',
      testIgnore: [
        '**/position-report.spec.ts',
        '**/snapshot-collector.spec.ts',
        '**/snapshot.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
