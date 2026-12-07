import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { adjustWallet, createUser, walletOf } from "../support/factory";
import { pageIn, setWalletPin, tr } from "../support/money-inputs";

const PIN = "123456";

test("MQ-14: the Super Admin marks an approved withdrawal as a failed transfer; the points go back", async ({ browser }) => {
  const user = await createUser({ prefix: "payfail" });
  await setWalletPin(user, PIN);
  await adjustWallet(user.id, "1000.00", "e2e fund");
  const body = { amount: "1000", pin: PIN, bankInfo: { bankName: "E2EBank", accountNumber: "1", accountName: "E2E HOLDER" } };
  const created = await ok<{ id: string }>(await user.api.post("wallet/withdraw", body, { "idempotency-key": crypto.randomUUID() }));
  const admin = await apiAs("SUPER_ADMIN");
  await ok(await admin.post(`admin/wallet/payouts/${created.id}/approve`));

  const { page, context } = await pageIn(browser, { api: admin }, "en");
  await page.goto(`/admin/wallet/payouts/${created.id}`);
  await page.getByRole("button", { name: tr("en", "admin.walletPayouts.transferFailed"), exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill("wrong account number");
  await dialog.getByRole("button", { name: tr("en", "admin.walletPayouts.transferFailed"), exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await ok<{ status: string }>(await admin.get(`admin/wallet/payouts/${created.id}`))).status).toBe("PAY_FAILED");
  expect((await walletOf(user)).availableCents).toBe(100_000n);
  await context.close();
});

test("MQ-10: a member sees 加盟主分紅 with their own slot count, 0 when they hold none", async ({ browser }) => {
  const user = await createUser({ prefix: "myslots" });
  const { page, context } = await pageIn(browser, user, "zh-TW");
  await page.goto("/dividend-credits");
  await expect(page.locator('[data-row="active-slots"]')).toContainText("加盟主分紅：0個");

  const admin = await apiAs("SUPER_ADMIN");
  await ok(await admin.post("admin/dividend/slots", { userId: user.id, slots: 4, reason: "e2e MQ-10" }), [200, 201]);
  await page.reload();
  await expect(page.locator('[data-row="active-slots"]')).toContainText("加盟主分紅：4個");
  await context.close();

  // the same line follows the member's language: no Chinese in the Vietnamese or English screens
  for (const lang of ["vi", "en"] as const) {
    const other = await pageIn(browser, user, lang);
    await other.page.goto("/dividend-credits");
    const row = other.page.locator('[data-row="active-slots"]');
    await expect(row).toContainText(tr(lang, "dividendCredits.estimate.activeSlots").replace("{count}", "4"));
    await expect(row).not.toContainText(/[\u4e00-\u9fff]/);
    await other.context.close();
  }
});
