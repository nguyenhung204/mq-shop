import { test, expect, type Page } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { errOf, pageAs } from "../support/admin-flows";
import { runEligibility } from "../support/backend-ctl";
import { sql } from "../support/db";
import {
  commissionRowsOfOrder, createSellerWithSku, createUser, deliverOrder, getOrder, PNG, referralCodeOf, setRank,
  type TestSeller, type TestUser,
} from "../support/factory";
import { tr } from "../support/money-inputs";

/**
 * MQ-01: an admin types in an order for buyer B (A referred B). It is paid without a bill, takes the typed date as its
 * delivery date, pays A the referral bonus like any order, and asks before saving a future date. The closed / locked
 * period rules are covered by manual-order.db.spec in the backend.
 */
const ADDRESS = { fullName: "Manual Buyer", phone: "+886912345678", line1: "1 Test Road", city: "Taipei", country: "TW" };
const day = (offset: number) => new Date(Date.now() + 8 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const stockOf = async (variantId: string) =>
  (await sql<{ n: number }>(`SELECT SUM(available_stock)::int AS n FROM warehouse_inventories WHERE variant_id = $1`, [variantId]))[0].n;
const ordersOf = async (buyerId: string) => sql<{ id: string }>(`SELECT id FROM orders WHERE buyer_id = $1 ORDER BY created_at`, [buyerId]);

let a: TestSeller;
let b: TestUser;
test.beforeAll(async () => {
  a = await createSellerWithSku({ prefix: "manualA" });
  await setRank(a.user.id, 6);
  b = await createUser({ prefix: "manualB", referrerCode: await referralCodeOf(a.user) });
  // the form is pre-filled from the buyer's last address
  await ok(await b.api.post("orders/checkout", { items: [{ variantId: a.variantId, quantity: 1 }], shippingAddress: ADDRESS, paymentMethod: "MOCK" }));
});

async function fillForm(page: Page, quantity: string, date: string) {
  await page.goto("/admin/orders/manual");
  await page.getByLabel(tr("en", "admin.manualOrder.buyerQuery")).fill(b.email);
  await page.getByRole("button", { name: tr("en", "admin.manualOrder.findBuyer") }).click();
  await expect(page.getByTestId("manual-buyer")).toContainText(b.email.toLowerCase());
  await page.getByLabel(tr("en", "admin.common.shop"), { exact: true }).selectOption(a.shopId);
  await page.getByRole("button", { name: `${tr("en", "admin.ordersPage.productVariant")} 1` }).click();
  await page.getByRole("option", { name: new RegExp(a.sku) }).click();
  await page.getByLabel(`${tr("en", "admin.ordersPage.quantity")} 1`).fill(quantity);
  await page.getByLabel(tr("en", "admin.manualOrder.completionDate")).fill(date);
}
const save = (page: Page) => page.getByRole("button", { name: tr("en", "admin.manualOrder.save") }).click();
const reason = (page: Page, text: string) => page.getByLabel(tr("en", "admin.manualOrder.reason")).fill(text);

test("MQ-01 past date: no reason is refused; stock -3, no bill needed, delivered on the typed date, A earns the referral", async ({ browser }) => {
  const admin = await apiAs("ADMIN");
  const { page, context } = await pageAs(browser, { api: admin });
  const before = (await ordersOf(b.id)).length;
  const stock = await stockOf(a.variantId);

  await fillForm(page, "3", day(-10));
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: tr("en", "admin.manualOrder.needReason") })).toBeVisible();
  expect((await ordersOf(b.id)).length).toBe(before);

  await reason(page, "e2e cash sale at the counter");
  const created = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/admin/orders/manual"));
  await save(page);
  // another spec may have settled the period of this date: then the warning popup is expected
  const confirm = page.getByRole("button", { name: tr("en", "admin.manualOrder.confirmSave") });
  const done = page.getByRole("status").filter({ hasText: /created/ });
  await expect(confirm.or(done)).toBeVisible();
  if (await confirm.isVisible()) await confirm.click();
  expect((await created).status()).toBe(201);
  await expect(done).toBeVisible();

  const id = (await ordersOf(b.id)).at(-1)!.id;
  const order = await getOrder(admin, id);
  expect(order).toMatchObject({ status: "PENDING", manual: true, subtotal: 300000, unpaidProofDueAt: null, paymentProofUrl: null });
  expect(await stockOf(a.variantId)).toBe(stock - 3);

  await page.goto("/admin/orders");
  await page.getByRole("button", { name: tr("en", "admin.manualOrder.filter") }).click();
  await expect(page.getByText(order.code)).toBeVisible();
  await expect(page.getByText(tr("en", "admin.manualOrder.badge"), { exact: true }).first()).toBeVisible();
  await context.close();

  // the reason, creator and completion date are kept in the audit log (written after the response)
  await expect
    .poll(async () => (await sql<{ meta: any }>(`SELECT meta FROM audit_logs WHERE action = 'admin.order.manual_create' AND resource_id = $1`, [id]))[0]?.meta)
    .toMatchObject({ reason: "e2e cash sale at the counter", completionDate: day(-10) });

  await ok(await admin.post(`admin/orders/${id}/payment/force-paid`, {}));
  await deliverOrder(a, id);
  expect((await getOrder(admin, id)).deliveredAt).toBe(new Date(`${day(-10)}T00:00:00+08:00`).toISOString());
  expect((await runEligibility(id))).toMatchObject({ marked: true, ledgerRow: true });
  const referral = (await commissionRowsOfOrder(id)).find((r) => r.type === "REFERRAL")!;
  expect(referral).toBeTruthy();
  const [row] = await sql<{ beneficiary_user_id: string }>(`SELECT beneficiary_user_id FROM commission_ledger WHERE id = $1`, [referral.id]);
  expect(row.beneficiary_user_id).toBe(a.user.id);
});

test("MQ-01 future date: asks first; the 7 days do not start before that date; a bill is optional; others get 403", async ({ browser }) => {
  const admin = await apiAs("SUPER_ADMIN");
  const { page, context } = await pageAs(browser, { api: admin });
  const date = day(5);
  const before = (await ordersOf(b.id)).length;

  await fillForm(page, "1", date);
  await reason(page, "e2e booked in advance");
  await save(page);
  const popup = page.getByRole("alertdialog");
  await expect(popup).toContainText(tr("en", "admin.manualOrder.warnFuture", { date }));
  await popup.getByRole("button", { name: "Cancel" }).click();
  expect((await ordersOf(b.id)).length).toBe(before);

  await page.getByLabel(tr("en", "admin.manualOrder.proof")).setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
  await save(page);
  await page.getByRole("button", { name: tr("en", "admin.manualOrder.confirmSave") }).click();
  await expect(page.getByRole("status").filter({ hasText: /created/ })).toBeVisible();
  await context.close();

  const id = (await ordersOf(b.id)).at(-1)!.id;
  expect((await getOrder(admin, id)).paymentProofUrl).toBeTruthy();
  await ok(await a.user.api.post(`orders/${id}/payment/confirm`, {}));
  await deliverOrder(a, id);
  expect((await runEligibility(id)).marked).toBe(false);

  const body = { buyerId: b.id, items: [{ variantId: a.variantId, quantity: 1 }], shippingAddress: ADDRESS, completionDate: date, reason: "not allowed" };
  for (const api of [await apiAs("BUYER"), a.user.api, await apiAs("CS"), await apiAs("ACCOUNTANT"), await apiAs("WAREHOUSE")]) {
    expect((await errOf(await api.post("admin/orders/manual", body))).status).toBe(403);
  }
});
