import { test, expect, type Browser } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { errOf, pageAs, putSetting, settingOf } from "../support/admin-flows";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/**
 * MQ-08: the 12-month bonus is off by default; only a Super Admin switches it; the screens show it only while it is on.
 * The calculation and the refund claw-back are covered by loyalty-bonus.db.spec in the backend.
 * Serial: the switch is global.
 */
const KEY = "loyaltyBonusEnabled";

const set = async (value: boolean) => ok(await putSetting(await apiAs("SUPER_ADMIN"), KEY, value, "e2e MQ-08"));

async function screens(browser: Browser, on: boolean) {
  const count = on ? 1 : 0;
  for (const locale of LOCALES) {
    const seller = await pageIn(browser, { api: await apiAs("SELLER") }, locale);
    await seller.page.goto("/wallet/commissions");
    await expect(seller.page.getByRole("tab", { name: tr(locale, "wallet.commissionTypes.TEAM"), exact: true })).toBeVisible();
    await expect(seller.page.getByRole("tab", { name: tr(locale, "wallet.commissionTypes.LOYALTY"), exact: true })).toHaveCount(count);
    await expect(seller.page.getByText(tr(locale, "wallet.bonusGuide.loyaltyBody"))).toHaveCount(count);
    await seller.context.close();

    const admin = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, locale);
    await admin.page.goto("/admin/mlm/commissions/report");
    await admin.page.locator("#ym-input").fill("2001-02");
    await admin.page.getByRole("button", { name: tr(locale, "admin.mlm.commissionReport.load") }).click();
    await expect(admin.page.getByText(tr(locale, "admin.mlm.commissionReport.summaryTeam"), { exact: true }).first()).toBeVisible();
    const loyaltyCard = admin.page.getByText(tr(locale, "admin.mlm.commissionReport.summaryLoyalty"), { exact: true });
    // zh-TW names the card and the section below it the same (全勤獎), so "on" only asks for at least one
    if (on) await expect(loyaltyCard.first()).toBeVisible();
    else await expect(loyaltyCard).toHaveCount(0);
    await admin.context.close();
  }
}

test.afterAll(async () => {
  const sa = await apiAs("SUPER_ADMIN");
  if ((await settingOf(sa, KEY)).value) await set(false);
});

test("MQ-08 off by default, ADMIN reads but cannot switch, SUPER_ADMIN switches it on and off", async ({ browser }) => {
  // BUG-022: three rounds of screens() (3 languages x seller + admin page) are 18 page loads: the default 60 s is too
  // short on a 2-CPU machine
  test.setTimeout(180_000);
  const admin = await apiAs("ADMIN");
  expect((await settingOf(admin, KEY)).value).toBe(false);
  expect((await errOf(await putSetting(admin, KEY, true, "admin must not switch"))).status).toBe(403);
  await screens(browser, false);

  // switched on in the settings screen, with a reason
  const { page, context } = await pageAs(browser, { api: await apiAs("SUPER_ADMIN") });
  await page.goto("/admin/settings");
  const row = page.getByRole("row").filter({ hasText: tr("en", "admin.settings.keys.loyaltyBonusEnabled.label") });
  await row.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("switch").check();
  await dialog.getByLabel("Reason").fill("e2e MQ-08 on");
  const saved = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().includes(`/admin/settings/${KEY}`));
  await dialog.getByRole("button", { name: "Save setting" }).click();
  expect((await saved).status()).toBe(200);
  await context.close();
  expect((await settingOf(admin, KEY)).value).toBe(true);
  expect((await ok<any>(await admin.get(`admin/settings/${KEY}/history`))).items[0].reason).toBe("e2e MQ-08 on");

  await screens(browser, true);

  await set(false);
  await screens(browser, false);
});
