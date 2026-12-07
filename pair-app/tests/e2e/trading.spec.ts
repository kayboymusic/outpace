import { expect, test, type Page } from "@playwright/test";
import { findAccounts, freshCloser, freshOpener, seededPair, type Accounts, type Opener } from "./support/accounts";
import { connectCount, installFakeChain, installWallet, seedPairs, signCount, type WalletMode } from "./support/fake-chain";

// The signing journeys (spec §21.3), against a build with live trading on. Market data, accounts and every
// simulation are real mainnet; the wallet and the send are fakes, so no transaction can reach Solana (fake-chain.ts).
test.describe.configure({ mode: "serial" });
let acc: Accounts;
let opener: Opener; // the pair the current journey opens
test.beforeAll(async () => { test.setTimeout(240_000); acc = await findAccounts(); });
const NO_OPENER = "No recent Phoenix trader can open a pair right now; run again later.";
const NO_CLOSER = "No recent Phoenix trader holds a crypto long and short that close cleanly right now; run again later.";
const closer = () => acc.closer!;

const connect = async (page: Page) => page.getByRole("button", { name: "Connect Test Wallet" }).first().click();
const notice = (page: Page, text: string | RegExp) => page.getByRole("status").or(page.getByRole("alert")).filter({ hasText: text });

async function openTrade(page: Page, mode: WalletMode = "sign") {
  opener = await freshOpener(acc.openers?.length ? acc.openers : [acc.opener!]);
  const chain = await installFakeChain(page);
  await installWallet(page, opener.wallet, mode);
  await page.goto(`/trade/${opener.long}/${opener.short}`);
  await connect(page);
  const amount = page.getByLabel("Amount on each side");
  await amount.fill("5");
  const review = page.getByRole("button", { name: "Review trade", exact: true });
  // Small amounts often can't be split evenly between two markets; the app then names the smallest amount that can.
  const suggestion = page.getByText(/Try \$\d+ or more on each side/);
  await expect(review.and(page.locator(":enabled")).or(suggestion)).toBeVisible({ timeout: 45_000 });
  if (await suggestion.isVisible()) await amount.fill((await suggestion.innerText()).match(/Try \$(\d+)/)![1]);
  await expect(review).toBeEnabled({ timeout: 30_000 }).catch(async (e) => {
    throw new Error(`Review stayed disabled. The trade panel said:\n${await page.getByRole("region", { name: "Your trade" }).innerText()}`, { cause: e });
  });
  await review.click();
  const sign = page.getByRole("button", { name: "Confirm and sign in wallet" });
  await expect(sign).toBeVisible({ timeout: 30_000 });
  return { chain, sign };
}

test("opening a pair: one signature, one transaction, and Portfolio shows it open", async ({ page }) => {
  test.skip(!acc.opener, NO_OPENER);
  const { chain, sign } = await openTrade(page);
  await sign.dblclick(); // a double click must not ask the wallet twice
  const { long, short } = opener;
  await expect.poll(() => chain.sends.length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(chain.errors).toEqual([]);
  await expect(notice(page, `Pair opened: bought ${long}, sold ${short}.`)).toBeVisible({ timeout: 60_000 });
  expect(await signCount(page)).toBe(1);
  expect(new Set(chain.sends).size).toBe(1); // resends, if any, are the same signed bytes
  await page.getByRole("link", { name: "Portfolio" }).first().click();
  const card = page.getByRole("listitem").filter({ hasText: `${long} over ${short}` });
  await expect(card.getByText("Open", { exact: true })).toBeVisible({ timeout: 30_000 });
  // Leaving the pair open is safe here: it exists only in this test's fake chain.
  await expect(page.getByRole("button", { name: /Review trade/ })).toHaveCount(0);
  expect(chain.errors).toEqual([]);
});

test("cancelling in the wallet sends nothing and the trade can be reviewed again", async ({ page }) => {
  test.skip(!acc.opener, NO_OPENER);
  const { chain, sign } = await openTrade(page, "reject");
  await sign.click();
  await expect(notice(page, "You cancelled in your wallet. Nothing was traded.")).toBeVisible();
  expect(chain.sends).toEqual([]);
  await expect(page.getByRole("button", { name: "Review trade", exact: true })).toBeEnabled();
});

test("a reload while Solana is confirming resumes the same transaction and never signs again", async ({ page }) => {
  test.skip(!acc.opener, NO_OPENER);
  const { chain, sign } = await openTrade(page);
  chain.hold = true;
  await sign.click();
  await expect.poll(() => chain.sends.length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(chain.errors).toEqual([]);
  await page.reload();
  const sentBeforeReload = chain.sends.length;
  // No Connect click: the wallet reconnects by itself after a reload, and the next check needs a connected account.
  await expect(page.getByText("Waiting for your last trade to be confirmed.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Waiting for the last trade" })).toBeDisabled();
  await page.getByRole("link", { name: "Portfolio" }).first().click();
  const { long, short } = opener;
  await expect(page.getByRole("listitem").filter({ hasText: `${long} over ${short}` }).getByText("Opening")).toBeVisible();
  chain.hold = false; // Solana confirms
  await expect(page.getByRole("listitem").filter({ hasText: `${long} over ${short}` }).getByText("Open", { exact: true })).toBeVisible({ timeout: 45_000 });
  expect(chain.sends.length).toBe(sentBeforeReload); // the reloaded page only checked; it sent nothing
  expect(await signCount(page)).toBe(0); // and never asked the wallet to sign (this page's count starts at 0)
  expect(await connectCount(page)).toBe(0); // nor to connect: it picked up the session the wallet restored
  expect(chain.errors).toEqual([]);
});

test("closing both legs of a pair moves it to History", async ({ page }) => {
  test.skip(!acc.closer, NO_CLOSER);
  const c = await freshCloser(closer());
  const chain = await installFakeChain(page);
  await seedPairs(page, c.wallet, c.account, [seededPair(c)]);
  await installWallet(page, c.wallet);
  await page.goto("/portfolio");
  await connect(page);
  const card = page.getByRole("listitem").filter({ hasText: `${c.long.symbol} over ${c.short.symbol}` }).first();
  await expect(card.getByText("Open", { exact: true })).toBeVisible({ timeout: 45_000 });
  await card.getByRole("button", { name: "Review: close both" }).click();
  await page.getByRole("button", { name: "Confirm and sign in wallet" }).click({ timeout: 30_000 });
  await expect(notice(page, `Closed ${c.long.symbol} / ${c.short.symbol}.`)).toBeVisible({ timeout: 60_000 });
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByText(new RegExp(`${c.long.symbol}.*${c.short.symbol}`)).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Review: close both" })).toHaveCount(0);
  expect(chain.errors).toEqual([]);
});

test("a pair with a missing leg is flagged and the remaining leg can be closed", async ({ page }) => {
  test.skip(!acc.closer, NO_CLOSER);
  const c = await freshCloser(closer());
  const chain = await installFakeChain(page);
  await seedPairs(page, c.wallet, c.account, [seededPair(c, c.unheld)]);
  await installWallet(page, c.wallet);
  await page.goto("/portfolio");
  await connect(page);
  const card = page.getByRole("listitem").filter({ hasText: `${c.long.symbol} over ${c.unheld.symbol}` }).first();
  await expect(card.getByText("One side only")).toBeVisible({ timeout: 45_000 });
  await card.getByRole("button", { name: `Review: close ${c.long.symbol}` }).click();
  await page.getByRole("button", { name: "Confirm and sign in wallet" }).click({ timeout: 30_000 });
  await expect(notice(page, `Closed ${c.long.symbol} / ${c.unheld.symbol}.`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "History" }).getByText(new RegExp(`${c.long.symbol}.*${c.unheld.symbol}`)).first()).toBeVisible({ timeout: 30_000 });
  expect(chain.errors).toEqual([]);
});

test("a market already held blocks opening before anything is signed", async ({ page }) => {
  test.skip(!acc.closer, NO_CLOSER);
  const c = closer();
  await installWallet(page, c.wallet);
  await page.goto(`/trade/${c.long.symbol}/${c.unheld.symbol}`);
  await connect(page);
  await expect(page.getByText(`You already hold ${c.long.symbol}.`, { exact: false })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("button", { name: "Review trade", exact: true })).toBeDisabled();
  expect(await signCount(page)).toBe(0);
});

test("switching wallet account shows only that account's pairs", async ({ page }) => {
  test.skip(!acc.closer, NO_CLOSER);
  const c = closer();
  await seedPairs(page, c.wallet, c.account, [seededPair(c)]);
  await installWallet(page, c.wallet);
  await page.goto("/portfolio");
  await connect(page);
  const pairName = `${c.long.symbol} over ${c.short.symbol}`;
  await expect(page.getByRole("listitem").filter({ hasText: pairName }).first()).toBeVisible({ timeout: 45_000 });
  await page.evaluate(() => (window as any).__wallet.switchTo("6X9Fq2JToYAkzVKnBXN3pAVS3UhuVQhXwafWBegqu2Wq")); // no Phoenix account
  await expect(page.getByText(/doesn't have a Phoenix account yet/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("listitem").filter({ hasText: pairName })).toHaveCount(0);
});
