import { defineConfig, devices } from "@playwright/test";

// Smoke tests against the dev server, and signing journeys against a production build with live trading on.
// Both read live Phoenix data, so they need a network connection. The signing journeys never send anything (see fake-chain.ts).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 1,
  workers: 2, // every page load hits Phoenix's public API, which rate-limits bursts
  expect: { timeout: 20_000 }, // live data can take a few retries to arrive
  use: { baseURL: "http://127.0.0.1:5173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", testIgnore: /trading\.spec/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testIgnore: /trading\.spec/, use: { ...devices["Pixel 7"] } },
    { name: "trading", testMatch: /trading\.spec/, timeout: 120_000, use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:5174" } },
  ],
  webServer: [
    { command: "npm run dev", url: "http://127.0.0.1:5173", reuseExistingServer: true, timeout: 60_000 },
    { command: "VITE_TRADING_MODE=enabled vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port 5174 --strictPort --host 127.0.0.1",
      url: "http://127.0.0.1:5174", reuseExistingServer: false, timeout: 120_000 },
  ],
});
