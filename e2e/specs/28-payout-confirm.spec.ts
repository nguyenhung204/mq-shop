import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { adjustWallet, createUser } from "../support/factory";
import { LOCALES, pageIn, setWalletPin, tr, watchRequests } from "../support/money-inputs";

/** Marking a withdrawal as sent cannot be undone, so both admin screens must ask first. */
const PIN = "123456";

for (const [i, locale] of LOCALES.entries()) {
  const where = i === 0 ? "list" : "detail";
  test(`payout [${locale}, ${where}]: nothing is processed until the dialog is confirmed`, async ({ browser }) => {
    const user = await createUser({ prefix: "payconfirm" });
    await setWalletPin(user, PIN);
    await adjustWallet(user.id, "5000.00", "e2e fund");
    const account = `99${Date.now()}${i}`;
    const body = { amount: "1000", pin: PIN, bankInfo: { bankName: "E2EBank", accountNumber: account, accountName: "E2E HOLDER" } };
    const created = await ok<{ id: string }>(await user.api.post("wallet/withdraw", body, { "idempotency-key": crypto.randomUUID() }));
    const admin = await apiAs("SUPER_ADMIN");
    await ok(await admin.post(`admin/wallet/payouts/${created.id}/approve`));
    const status = async () => (await ok<{ status: string }>(await admin.get(`admin/wallet/payouts/${created.id}`))).status;

    const { page, context } = await pageIn(browser, { api: admin }, locale);
    const sent = watchRequests(page, "POST", /\/process$/);
    let button;
    if (where === "list") {
      await page.goto("/admin/wallet/payouts");
      button = page.getByRole("button", { name: tr(locale, "admin.walletPayouts.process"), exact: true });
      await page.getByPlaceholder(tr(locale, "admin.walletPayouts.searchPlaceholder")).fill(user.email);
      await expect(button).toHaveCount(1); // search narrows the queue; other specs leave approved rows here too
      await expect(page.getByText(account)).toBeVisible();
    } else {
      await page.goto(`/admin/wallet/payouts/${created.id}`);
      button = page.getByRole("button", { name: tr(locale, "admin.walletPayouts.process"), exact: true });
    }
    const dialog = page.getByRole("alertdialog", { name: tr(locale, "admin.walletPayouts.processConfirmTitle") });

    await button.click();
    await expect(dialog).toContainText(account);
    await expect(dialog).toContainText("E2E HOLDER");
    await dialog.getByRole("button", { name: tr(locale, "confirm.dismiss"), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(sent.count()).toBe(0);
    expect(await status()).toBe("APPROVED");

    await button.click();
    await dialog.getByRole("button", { name: tr(locale, "admin.walletPayouts.process"), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(sent.count()).toBe(1);
    expect(await status()).toBe("COMPLETED");
    await context.close();
  });
}
