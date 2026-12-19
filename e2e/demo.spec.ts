import { expect, test } from "@playwright/test";

test("a member pays with a checked receipt, a fake one is refused, and a rewrite is caught", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByText("Held in the middle")).toBeVisible({ timeout: 45_000 });

  // an edited receipt fails its session-ID time check and can't be attached
  await page.getByRole("button", { name: "I've paid" }).first().click();
  await page.getByRole("button", { name: "Receipt with an edited time" }).click();
  await expect(page.getByText("This receipt doesn't add up")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Time inside the ID.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark as paid, with this receipt" })).toHaveCount(0);

  // the genuine one passes and goes on the record with one tick
  await page.getByRole("button", { name: "A real-looking receipt" }).click();
  await expect(page.getByText("Receipt checks pass")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Mark as paid, with this receipt" }).click();
  await expect(page.getByText(/paid · waiting for/).first()).toBeVisible();

  // the collector confirms it: two ticks
  await page.getByRole("button", { name: /^Collect as / }).click();
  await expect(page.getByText(/your turn to collect/i)).toBeVisible();
  const before = await page.getByRole("button", { name: "It arrived" }).count();
  await page.getByRole("button", { name: "It arrived" }).first().click();
  await expect(page.getByRole("button", { name: "It arrived" })).toHaveCount(before - 1, { timeout: 20_000 });

  // a dishonest server rewrites an old payment and re-seals the chain; this phone notices
  await page.getByRole("button", { name: "Try to rewrite history" }).click();
  await expect(page.getByText("History changed after this phone saw it")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/₦2,000/).first()).toBeVisible();
  await page.getByRole("button", { name: "Undo the rewrite" }).first().click();
  await expect(page.getByText("History changed after this phone saw it")).toHaveCount(0, { timeout: 20_000 });
});

test("the verify page passes every check in the browser", async ({ page }) => {
  await page.goto("/c/oja-oba-demo/verify");
  await expect(page.getByText("The payout order follows from the words and the beacon")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("li span", { hasText: "✕" })).toHaveCount(0);
});
