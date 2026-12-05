import { test, expect } from "@playwright/test";
import { apiAs, ok, ROLES } from "../support/api";
import { sql } from "../support/db";
import { adjustWallet, createSellerWithSku, createUser, referralCodeOf, uniq } from "../support/factory";
import { tr, pageIn } from "../support/money-inputs";
import { pickByTyping } from "../support/picker";
import { cancelledPaidOrder } from "../support/kit-flows-9-13";

/** Accounts and shops are found by typing an email / name; the server searches, whatever the number of rows. */

test("manual order: an Admin account can be chosen as the buyer; export filters offer it too", async ({ browser }) => {
  const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, "en");
  await page.goto("/admin/orders/manual");
  await pickByTyping(page, tr("en", "admin.manualOrder.buyerQuery"), ROLES.ADMIN.email);
  await expect(page.getByTestId("manual-buyer")).toContainText(ROLES.ADMIN.email);

  await page.goto("/admin/accounting-export");
  await page.locator("form select").first().selectOption("wallet-transactions");
  await pickByTyping(page, tr("en", "accountingExport.userId"), ROLES.ADMIN.email);
  await context.close();
});

test("manual order for an Admin buyer saves", async ({ browser }) => {
  // an own account promoted by SQL: the shared seed admin gets no order
  const admin = await createUser({ prefix: "pickadm" });
  await sql(`UPDATE users SET roles = 'BUYER,ADMIN' WHERE id = $1`, [admin.id]);
  const seller = await createSellerWithSku({ prefix: "pickadmshop" });
  const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, "en");
  await page.goto("/admin/orders/manual");
  await pickByTyping(page, tr("en", "admin.manualOrder.buyerQuery"), admin.email);
  await expect(page.getByTestId("manual-buyer")).toContainText(admin.email);
  const order = await ok<any>(await (await apiAs("SUPER_ADMIN")).post("admin/orders/manual", {
    buyerId: admin.id,
    items: [{ variantId: seller.variantId, quantity: 1 }],
    shippingAddress: { fullName: "Admin Buyer", phone: "+886912345678", line1: "1 Test Road", city: "Taipei", country: "TW" },
    completionDate: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    reason: "e2e order for an admin account",
  }), [200, 201]);
  expect(order).toMatchObject({ status: "PENDING", manual: true });
  await context.close();
});

test("wallet adjust searches the server and shows the new balance after saving", async ({ browser }) => {
  const u = await createUser({ prefix: "pickwal" });
  await adjustWallet(u.id, 70);
  const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, "en");
  await page.goto("/admin/wallet/adjust");
  // the new account is also in the first, unsearched page: wait for the typed search itself
  const searched = page.waitForRequest((r) => r.url().includes("/admin/users?") && new URL(r.url()).searchParams.get("q") === u.email);
  await page.getByRole("button", { name: tr("en", "admin.walletAdjust.user"), exact: true }).click();
  await page.getByRole("listbox").locator('input[type="search"]').fill(u.email);
  await searched;
  await page.getByRole("listbox").getByRole("option", { name: new RegExp(u.email) }).click();
  const card = page.getByText(tr("en", "admin.usersPage.walletBalance"));
  await expect(card).toContainText("70");
  await page.getByPlaceholder(tr("en", "admin.walletAdjust.amountPh")).fill("5");
  await page.getByRole("button", { name: tr("en", "admin.walletAdjust.submit") }).click();
  await expect(card).toContainText("75");
  await context.close();
});

test("orders: choosing a buyer for a new order fills in their name", async ({ browser }) => {
  const name = uniq("Picked Buyer");
  const u = await createUser({ prefix: "pickord", fullName: name });
  const { page, context } = await pageIn(browser, { api: await apiAs("ADMIN") }, "en");
  await page.goto("/admin/orders");
  await page.getByRole("button", { name: tr("en", "admin.ordersPage.createForBuyer") }).click();
  await pickByTyping(page, tr("en", "admin.ordersPage.buyer"), u.email);
  await expect(page.locator(`input[value="${name}"]`)).toBeVisible();
  await context.close();
});

test("MLM referrer form names the current referrer of the chosen member", async ({ browser }) => {
  const upline = await createUser({ prefix: "pickup" });
  const member = await createUser({ prefix: "pickdown", referrerCode: await referralCodeOf(upline) });
  const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, "en");
  await page.goto("/admin/mlm");
  const form = page.locator("form").filter({ has: page.getByText(tr("en", "admin.mlm.newReferrer"), { exact: true }) });
  await form.getByRole("button", { name: tr("en", "admin.mlm.searchUser"), exact: true }).click();
  await page.getByRole("listbox").locator('input[type="search"]').fill(member.email);
  await page.getByRole("listbox").getByRole("option", { name: new RegExp(member.email) }).click();
  await expect(form).toContainText(`${tr("en", "admin.mlm.currentReferrer")}: ${upline.email}`);
  await context.close();
});

test("CS filters refund cases by shop name", async ({ browser }) => {
  const c = await cancelledPaidOrder();
  const [{ name }] = await sql<{ name: string }>(`SELECT name FROM shops WHERE id = $1`, [c.seller.shopId]);
  const cs = await apiAs("CS");
  expect((await ok<any>(await cs.get(`admin/refund-cases/shops?q=${encodeURIComponent(name)}`))).items).toEqual([{ id: c.seller.shopId, name }]);
  const { page, context } = await pageIn(browser, { api: cs }, "en");
  await page.goto("/admin/refund-cases");
  await pickByTyping(page, tr("en", "refundCases.filter.shopId"), name);
  const listed = page.waitForRequest((r) => r.url().includes("/admin/refund-cases?") && r.url().includes(`shopId=${c.seller.shopId}`));
  await page.getByRole("button", { name: tr("en", "refundCases.filter.apply") }).click();
  await listed;
  await expect(page.locator('table:has(th:text-is("Order")) tbody tr')).toHaveCount(1);
  await context.close();
});
