import { expect, test } from "@playwright/test";

// No wallet is installed in the test browser: every page must still work for public browsing (spec §1.3).

test("the landing page explains Outpace, shows live matchups and leads into the app", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Back one market against another.");
  const live = page.getByRole("row").filter({ has: page.getByRole("link", { name: "Solana vs Ethereum" }) });
  await expect(live.getByText(/^[+−]\d+\.\d+$/)).toBeVisible({ timeout: 30_000 }); // the live 24-hour gap
  await page.getByText("Is Outpace audited?").click();
  await expect(page.getByText(/It's a hackathon prototype/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Four steps for you/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Try a paper trade: Bitcoin vs Ethereum" })).toHaveAttribute("href", "/trade/BTC/ETH");
  await page.getByRole("link", { name: "Open the app" }).first().click();
  await expect(page).toHaveURL(/\/matchups$/);
  // The URL changes before the app's code finishes loading; wait for the matchups page itself, not the landing's table.
  await expect(page.getByLabel("Search matchups")).toBeVisible();
  await expect(page.getByRole("link", { name: "NVIDIA vs AMD" })).toBeVisible();
});

test("matchups load without a wallet", async ({ page }) => {
  await page.goto("/matchups");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Back one market against another.");
  await expect(page.getByRole("link", { name: "NVIDIA vs AMD" })).toBeVisible();
  await expect(page.getByText(/Not tradable here: GOLD and WTIOIL/)).toBeVisible();
  await expect(page.getByText("Live trading is off")).toHaveCount(0); // no banner; the trade button says "simulation" instead
});

test("matchup cards show the last 24 hours", async ({ page }) => {
  await page.goto("/matchups");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Solana vs Ethereum" }) });
  await expect(card.getByText(/ahead by .* in 24 hours|Level over the last 24 hours/)).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText(/SOL [+−]\d/)).toBeVisible();
  await expect(card.locator("svg.sparkline")).toBeVisible();
});

test("theme filter and search narrow the list and stay in the URL", async ({ page }) => {
  await page.goto("/matchups");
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
  // Crypto, because stock books can be one-sided outside US market hours (then the panel says so instead).
  await page.goto("/matchups");
  await page.getByRole("link", { name: "Solana vs Ethereum" }).click();
  await expect(page).toHaveURL(/\/trade\/SOL\/ETH$/);
  await expect(page.getByRole("heading", { name: "I think SOL will beat ETH" })).toBeVisible();
  await expect(page.getByText(/SOL at about \$/)).toBeVisible({ timeout: 30_000 });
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
  for (const path of ["/", "/matchups", "/trade/NVDA/AMD", "/portfolio", "/how-it-works"]) {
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

test("a connected wallet without a Phoenix account is told what to do, and nothing is signed", async ({ page }) => {
  // A test-only Wallet Standard wallet. It can connect; any signing request fails the test.
  await page.addInitScript(() => {
    const account = { address: "6X9Fq2JToYAkzVKnBXN3pAVS3UhuVQhXwafWBegqu2Wq", // random, checked to have no Phoenix account (2 Dec 2026)
      publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    const wallet = {
      version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8'/%3E%3C/svg%3E",
      chains: ["solana:mainnet"], accounts: [],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: [0], signTransaction: async () => { (window as any).__signRequested = true; throw new Error("User rejected the request"); } },
      },
    };
    // Wallet Standard handshake: the app announces itself with "app-ready" once its wallet registry loads.
    window.addEventListener("wallet-standard:app-ready", (e: any) => e.detail.register(wallet));
  });
  await page.goto("/trade/SOL/ETH"); // not the demo matchup, which uses a sample account
  await page.getByRole("button", { name: "Connect Test Wallet" }).first().click();
  await expect(page.getByText("6X9F…u2Wq")).toBeVisible();
  await expect(page.getByText(/doesn't have a Phoenix account yet/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /Review trade/ })).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__signRequested ?? false)).toBe(false);
});
test("a connected wallet without a Phoenix account can still paper trade NVDA vs AMD, and is never asked to sign", async ({ page }) => {
  await page.addInitScript(() => {
    const account = { address: "6X9Fq2JToYAkzVKnBXN3pAVS3UhuVQhXwafWBegqu2Wq", publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    const wallet = { version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8'/%3E%3C/svg%3E", chains: ["solana:mainnet"], accounts: [],
      features: { "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) }, "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: [0], signTransaction: async () => { (window as any).__signRequested = true; throw new Error("User rejected the request"); } } } };
    window.addEventListener("wallet-standard:app-ready", (e: any) => e.detail.register(wallet));
  });
  await page.goto("/trade/NVDA/AMD");
  await page.getByRole("button", { name: "Connect Test Wallet" }).first().click();
  await expect(page.getByText("6X9F…u2Wq")).toBeVisible();
  const review = page.getByRole("button", { name: "Review trade", exact: true });
  await expect(review).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByText(/doesn't have a Phoenix account yet/)).toHaveCount(0);
  await review.click();
  await page.getByRole("button", { name: "Confirm paper trade" }).click();
  await expect(page.getByText(/Paper trade opened: bought NVDA, sold AMD/)).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).__signRequested ?? false)).toBe(false);
});

test("portfolio explains when the connected wallet has no Phoenix account", async ({ page }) => {
  await page.addInitScript(() => {
    const account = { address: "6X9Fq2JToYAkzVKnBXN3pAVS3UhuVQhXwafWBegqu2Wq", publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    const wallet = { version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8'/%3E%3C/svg%3E", chains: ["solana:mainnet"], accounts: [],
      features: { "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) }, "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: [0], signTransaction: async () => { throw new Error("User rejected the request"); } } } };
    window.addEventListener("wallet-standard:app-ready", (e: any) => e.detail.register(wallet));
  });
  await page.goto("/portfolio");
  await page.getByRole("button", { name: "Connect Test Wallet" }).first().click();
  await expect(page.getByText(/doesn't have a Phoenix account yet/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Open pairs" })).toBeVisible();
  await expect(page.getByText("No open pairs from this browser.")).toBeVisible();
});

test("wallet menus open only when clicked, and close after connecting or disconnecting", async ({ page }) => {
  // Two test wallets, so the header offers a "Connect wallet" list rather than a single button.
  await page.addInitScript(() => {
    const account = { address: "6X9Fq2JToYAkzVKnBXN3pAVS3UhuVQhXwafWBegqu2Wq", publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
    const make = (name: string) => ({ version: "1.0.0", name, icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8'/%3E%3C/svg%3E", chains: ["solana:mainnet"], accounts: [],
      features: { "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) }, "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: [0], signTransaction: async () => { throw new Error("User rejected the request"); } } } });
    window.addEventListener("wallet-standard:app-ready", (e: any) => { e.detail.register(make("Wallet A")); e.detail.register(make("Wallet B")); });
  });
  await page.goto("/matchups");
  const header = page.getByRole("banner");
  const menuItem = (name: string) => header.getByRole("menuitem", { name });
  await expect(menuItem("Wallet A")).toHaveCount(0); // closed until asked
  await header.getByRole("button", { name: "Connect wallet" }).click();
  await menuItem("Wallet A").click();
  const address = header.getByRole("button", { name: /6X9F…u2Wq/ });
  await expect(address).toBeVisible();
  await expect(menuItem("Disconnect")).toHaveCount(0); // connecting doesn't leave a menu open
  await address.click();
  await expect(menuItem("Disconnect")).toBeVisible();
  await page.locator("h1").click(); // a click elsewhere closes it
  await expect(menuItem("Disconnect")).toHaveCount(0);
  await address.click();
  await menuItem("Disconnect").click();
  await expect(header.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  await expect(menuItem("Wallet A")).toHaveCount(0); // disconnecting doesn't leave the wallet list open
  await header.getByRole("button", { name: "Connect wallet" }).click();
  await expect(menuItem("Wallet B")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menuItem("Wallet B")).toHaveCount(0);
});

test("paper trading on BTC vs ETH runs the whole flow without a wallet, is tagged, sends nothing, and resets", async ({ page }) => {
  const sends: string[] = [];
  await page.route("**/api/rpc", async (route) => {
    const { method } = route.request().postDataJSON() as { method: string };
    if (method === "sendTransaction" || method === "simulateTransaction") sends.push(method);
    return route.continue();
  });
  await page.goto("/trade/BTC/ETH");
  await expect(page.getByText("Paper trading", { exact: true })).toBeVisible();
  await expect(page.getByText(/Practice balance: \$1,000/)).toBeVisible();
  const reviewButton = page.getByRole("button", { name: "Review trade", exact: true });
  await expect(reviewButton).toBeEnabled({ timeout: 30_000 });
  await reviewButton.click();
  await expect(page.getByRole("heading", { name: "Review your trade" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm paper trade" }).click();
  await expect(page.getByText("Paper trade opened: bought BTC, sold ETH.")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name: "Portfolio" }).first().click();
  await expect(page.getByRole("heading", { name: "Paper trades" })).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: "BTC over ETH" }).first();
  await expect(card.getByText("Open", { exact: true })).toBeVisible({ timeout: 15_000 });
  await card.getByRole("button", { name: "Review: close both" }).click();
  await page.getByRole("button", { name: "Confirm paper trade" }).click({ timeout: 15_000 });
  await expect(page.getByText("Paper trade closed: BTC / ETH.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/\(paper\)$/).first()).toBeVisible(); // moved to paper history
  await page.getByRole("button", { name: "Reset paper trades" }).click();
  await expect(page.getByRole("heading", { name: "Paper trades" })).toHaveCount(0); // a clean slate for the next run
  expect(sends).toEqual([]);
});
