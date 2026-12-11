import { test, expect, type Page } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import {
  adjustWallet, clawedBackCents, commissionRowsOfOrder, completeRmaAfterApproval, createCreditedReferralOrder,
  createSellerWithSku, decimalToCents, getOrder, openRma, walletOf, type ReferralSetup,
} from "../support/factory";
import { setWalletPin } from "../support/money-inputs";
import { getRma, uiPageFor } from "../support/ui";

/**
 * MQ-02: only a whole order can be refunded. A refund takes back 100% of the commission credited for the order.
 * The referral commission needs a subtotal >= 2000 TWD, so the order is 100000 (+5 shipping); the referrer earns 10000 points
 * (see factory.createCreditedReferralOrder).
 */
test.describe.configure({ timeout: 180_000 });

const cents = (v: string | number) => decimalToCents(String(v));
const approveUrl = (rmaId: string) => new RegExp(`/rma/${rmaId}/approve$`);

/** Poll until the commission service has debited exactly `expected` hundredths for the order. */
async function expectClawed(orderId: string, expected: bigint) {
  await expect.poll(() => clawedBackCents(orderId), { message: "points clawed back", timeout: 15_000 }).toBe(expected);
}

async function setup(): Promise<ReferralSetup & { total: bigint }> {
  const s = await createCreditedReferralOrder();
  return { ...s, total: cents(s.order.total) };
}

test("buyer opens RMA in the UI; the seller dialog has no amount field; the full refund claws back all commission", async ({ browser }) => {
  const s = await setup();
  expect(s.creditedCents).toBe(1_000_000n); // 10000 TWD = 10000 points
  const orderId = s.order.id;

  const buyerUi = await uiPageFor(browser, s.buyer);
  await buyerUi.page.goto(`/orders/${orderId}/rma`);
  await buyerUi.page.getByPlaceholder("Reason").fill("Item not as described (e2e)");
  await buyerUi.page.getByPlaceholder("Bank name").fill("E2E Bank");
  await buyerUi.page.getByPlaceholder("Account number").fill("99999999");
  await buyerUi.page.getByPlaceholder("Account name").fill("E2E Buyer");
  const created = buyerUi.page.waitForResponse((r) => r.url().endsWith(`/orders/${orderId}/rma`) && r.request().method() === "POST");
  await buyerUi.page.getByRole("button", { name: "Submit RMA" }).click();
  const createdBody = (await (await created).json()).data;
  const rmaId: string = createdBody.id ?? createdBody.rma.id;
  await buyerUi.context.close();

  const sellerUi = await uiPageFor(browser, s.referrer.user);
  await sellerUi.page.goto("/seller/rma");
  await sellerUi.page.getByRole("button", { name: "Approve", exact: true }).first().click();
  const dialog = sellerUi.page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("input")).toHaveCount(0);
  const resp = sellerUi.page.waitForResponse((r) => approveUrl(rmaId).test(r.url()) && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Approve full refund", exact: true }).click();
  const r = await resp;
  expect(r.status()).toBe(200);
  expect(JSON.parse(r.request().postData() ?? "{}").refundAmount).toBeUndefined();
  const rma = await getRma(s.referrer.user.api, rmaId);
  expect(rma.status).toBe("APPROVED");
  expect(cents(rma.refundAmount)).toBe(s.total);
  await sellerUi.context.close();

  await completeRmaAfterApproval(s.buyer, s.referrer.user.api, rmaId);
  await expectClawed(orderId, s.creditedCents);
  await expect.poll(async () => (await getOrder(s.buyer.api, orderId)).status).toBe("REFUNDED");
  expect((await walletOf(s.referrer.user)).availableCents).toBe(0n);
  const referral = (await commissionRowsOfOrder(orderId)).find((x) => x.type === "REFERRAL")!;
  expect(referral.status).toBe("VOID");
});

test("an amount below the order total is refused for seller and staff (RMA_PARTIAL_REFUND_NOT_ALLOWED); another shop is 404", async () => {
  const s = await setup();
  const rma = await openRma(s.buyer, s.order.id);
  const callers = [s.referrer.user.api, await apiAs("SUPER_ADMIN"), await apiAs("ADMIN"), await apiAs("CS"), await apiAs("WAREHOUSE")];
  for (const api of callers) {
    const bad = await api.post(`rma/${rma.id}/approve`, { refundAmount: "100.00" });
    expect(bad.status()).toBe(400);
    expect(await bad.text()).toContain("RMA_PARTIAL_REFUND_NOT_ALLOWED");
  }
  const other = await createSellerWithSku({ prefix: "other" });
  for (const body of [{ refundAmount: "100.00" }, {}]) {
    expect((await other.user.api.post(`rma/${rma.id}/approve`, body)).status(), JSON.stringify(body)).toBe(404); // answers like an unknown id
  }
  expect((await getRma(s.buyer.api, rma.id)).status).toBe("REQUESTED");
  expect(await clawedBackCents(s.order.id)).toBe(0n);
  await ok(await callers[3].post(`rma/${rma.id}/approve`, {})); // CS may approve the whole order
  expect(cents((await getRma(s.buyer.api, rma.id)).refundAmount)).toBe(s.total);
});

test("referrer wallet short of points: full clawback at once, negative balance, withdraw and transfer blocked until covered (MQ-04)", async ({ browser }) => {
  const s = await setup();
  await setWalletPin(s.referrer.user, "123456");
  await adjustWallet(s.referrer.user.id, "-9990.00", "e2e: leave 10 of 10000 points"); // admin debit
  expect((await walletOf(s.referrer.user)).availableCents).toBe(1000n);

  const rma = await openRma(s.buyer, s.order.id);
  await ok(await s.referrer.user.api.post(`rma/${rma.id}/approve`, {}));
  await completeRmaAfterApproval(s.buyer, s.referrer.user.api, rma.id);
  await expectClawed(s.order.id, s.creditedCents); // 10000 taken from 10
  expect((await walletOf(s.referrer.user)).availableCents).toBe(-999_000n);
  expect((await commissionRowsOfOrder(s.order.id)).find((r) => r.type === "REFERRAL")!.status).toBe("VOID");

  const bankInfo = { bankName: "B", accountNumber: "1", accountName: "N" };
  for (const [url, body] of [
    ["wallet/withdraw", { amount: "10", bankInfo, pin: "123456" }],
    ["wallet/transfer", { userId: s.buyer.id, amount: "10", pin: "123456" }],
  ] as const) {
    const res = await s.referrer.user.api.post(url, body);
    expect(res.status(), url).toBe(400);
    expect(await res.text(), url).toContain("WALLET_NEGATIVE_BALANCE");
  }

  const ui = await uiPageFor(browser, s.referrer.user);
  for (const path of ["/wallet", "/wallet/withdraw", "/wallet/p2p"]) {
    await ui.page.goto(path);
    await expect(ui.page.getByText("Your wallet balance is negative").first(), path).toBeVisible();
    await expect(ui.page.getByText("-9,990 points").first(), path).toBeVisible();
  }
  await ui.page.goto("/wallet/withdraw");
  await expect(ui.page.getByRole("button", { name: "Submit withdrawal", exact: true })).toBeDisabled();
  await ui.context.close();

  // the admin sees the negative number, in red
  const admin = await uiPageFor(browser, { api: await apiAs("SUPER_ADMIN") });
  await admin.page.goto("/admin/users");
  await admin.page.getByPlaceholder("Search by email or name…").fill(s.referrer.user.email);
  const cell = admin.page.getByRole("cell", { name: "-9,990 points", exact: true });
  await expect(cell).toBeVisible();
  await expect(cell).toHaveClass(/text-red-600/);
  await admin.context.close();

  await adjustWallet(s.referrer.user.id, "10190.00", "e2e: new points cover the debt first");
  expect((await walletOf(s.referrer.user)).availableCents).toBe(20000n);
});
