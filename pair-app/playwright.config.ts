import { defineConfig, devices } from "@playwright/test";

// Smoke tests against the dev server. They read live Phoenix data, so they need a network connection.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 1,
  workers: 2, // every page load hits Phoenix's public API, which rate-limits bursts
  expect: { timeout: 20_000 }, // live data can take a few retries to arrive
  use: { baseURL: "http://127.0.0.1:5173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "npm run dev", url: "http://127.0.0.1:5173", reuseExistingServer: true, timeout: 60_000 },
});
