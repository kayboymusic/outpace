import { expect, test } from "@playwright/test";

// No wallet is installed in the test browser: every page must still work for public browsing (spec §1.3).

test("matchups load without a wallet", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Back one market against another.");
  await expect(page.getByRole("link", { name: "NVIDIA vs AMD" })).toBeVisible();
  await expect(page.getByText(/Not tradable here: GOLD and WTIOIL/)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Live trading is off" })).toBeVisible();
});

test("matchup cards show the last 24 hours", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Solana vs Ethereum" }) });
  await expect(card.getByText(/ahead by .* in 24 hours|Level over the last 24 hours/)).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText(/SOL [+−]\d/)).toBeVisible();
  await expect(card.locator("svg.sparkline")).toBeVisible();
});

test("theme filter and search narrow the list and stay in the URL", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("group", { name: "Filter by theme" }).getByRole("button", { name: "Crypto", exact: true }).click();
  await expect(page).toHaveURL(/theme=Crypto/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Crypto"]);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Search matchups").fill("apple");
  await expect(page.getByRole("link", { name: "Apple vs Microsoft" })).toBeVisible();
  await expect(page.getByRole("link", { name: "NVIDIA vs AMD" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Search matchups")).toHaveValue("apple");
  await page.getByLabel("Search matchups").fill("zzz");
  await expect(page.getByText(/No matchups match "zzz"/)).toBeVisible();
});

test("a matchup opens the trade page with a live quote", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "NVIDIA vs AMD" }).click();
  await expect(page).toHaveURL(/\/trade\/NVDA\/AMD$/);
  await expect(page.getByRole("heading", { name: "I think NVDA will beat AMD" })).toBeVisible();
  await expect(page.getByText(/NVDA at about \$/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/No Solana wallet found/)).toBeVisible();
});

test("changing a market updates the ordered URL", async ({ page }) => {
  await page.goto("/trade/NVDA/AMD");
  await page.getByLabel("Market you sell").selectOption("MSFT");
  await expect(page).toHaveURL(/\/trade\/NVDA\/MSFT$/);
  await page.getByRole("link", { name: /Swap: I think MSFT will beat NVDA/ }).click();
  await expect(page).toHaveURL(/\/trade\/MSFT\/NVDA$/);
});

test("identical and unknown markets are explained", async ({ page }) => {
  await page.goto("/trade/NVDA/NVDA");
  await expect(page.getByText("Choose two different markets.")).toBeVisible();
  await page.goto("/trade/NVDA/NOPE");
  await expect(page.getByText(/doesn't list NOPE/)).toBeVisible();
  await page.goto("/trade/GOLD/BTC");
  await expect(page.getByText(/isolated account/)).toBeVisible();
});

test("the custom builder navigates to a pair", async ({ page }) => {
  await page.goto("/trade");
  await page.getByLabel("Market you buy").selectOption("SOL");
  await page.getByLabel("Market you sell").selectOption("ETH");
  await page.getByRole("button", { name: "Compare SOL and ETH" }).click();
  await expect(page).toHaveURL(/\/trade\/SOL\/ETH$/);
});

test("portfolio and how-it-works render; unknown pages show 404", async ({ page }) => {
  await page.goto("/portfolio");
  await expect(page.getByRole("heading", { name: "Your pairs" })).toBeVisible();
  await page.getByRole("link", { name: "How it works" }).click();
  await expect(page.getByRole("heading", { name: "Both sides or neither" })).toBeVisible();
  await page.goto("/nowhere");
  await expect(page.getByRole("heading", { name: "This page doesn't exist." })).toBeVisible();
});

test("the theme control switches to dark", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Theme").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark"); // remembered
});

test("no horizontal scroll on a phone", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile only");
  for (const path of ["/", "/trade/NVDA/AMD", "/portfolio", "/how-it-works"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
});

test("health endpoint answers", async ({ request }) => {
  const r = await request.get("/api/health");
  const body = await r.json();
  expect(["operational", "degraded", "unavailable"]).toContain(body.status);
  expect(body.services).toHaveProperty("rpc");
});
