import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { errOf } from "../support/admin-flows";
import { createSellerWithSku } from "../support/factory";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/**
 * Release panel for held commission (Super Admin only) and the category crumb of the product page.
 * The release itself is covered by system-money-e2e.db.spec in the backend; nothing is released here
 * (it would act on the whole shared database).
 */
test("only SUPER_ADMIN sees the release panel on the commission report", async ({ browser }) => {
  const sa = await apiAs("SUPER_ADMIN");
  const summary = await ok<{ held: boolean; count: number; totalTwd: string }>(await sa.get("admin/mlm/commissions/pending-summary"));
  expect(summary.held).toBe(false); // e2e env: COMMISSION_PAYOUT_HOLD=false
  expect((await errOf(await (await apiAs("ADMIN")).post("admin/mlm/commissions/flush-pending"))).status).toBe(403);

  for (const locale of LOCALES) {
    for (const role of ["SUPER_ADMIN", "ADMIN"] as const) {
      const { page, context } = await pageIn(browser, { api: await apiAs(role) }, locale);
      await page.goto("/admin/mlm/commissions/report");
      await expect(page.locator("#ym-input")).toBeVisible();
      const panel = page.getByRole("region", { name: tr(locale, "admin.mlm.releaseHeld.title") });
      if (role === "SUPER_ADMIN") {
        const button = panel.getByRole("button", { name: tr(locale, "admin.mlm.releaseHeld.button") });
        await expect(button).toBeVisible();
        // other specs create commission in parallel, so only the empty case has a fixed expectation
        if (await panel.getByText(tr(locale, "admin.mlm.releaseHeld.none")).count()) await expect(button).toBeDisabled();
      } else {
        await expect(panel).toHaveCount(0);
      }
      await context.close();
    }
  }
});

test("product page names the category instead of printing a translation key", async ({ browser }) => {
  const seller = await createSellerWithSku({ prefix: "crumb" });
  for (const locale of LOCALES) {
    const { page, context } = await pageIn(browser, { api: await apiAs("BUYER") }, locale);
    await page.goto(`/product/${seller.productId}`);
    const crumb = page.locator('a[href="/shop?category=cat-electronics"]').first();
    await expect(crumb).toBeVisible();
    await expect(crumb).not.toHaveText(/categories\.|^$/i);
    await expect(page.locator("body")).not.toContainText(/categories\./i);
    await context.close();
  }
});
