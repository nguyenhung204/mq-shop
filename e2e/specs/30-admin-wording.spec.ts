import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { createSellerWithSku, createUser } from "../support/factory";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/** What the customer reads on admin screens: no test-only payment method (production refuses MOCK) and no developer wording. */
for (const locale of LOCALES) {
  test(`admin wording [${locale}]: no create-for-buyer form on the orders page (MQ-15); export hint is plain`, async ({ browser }) => {
    const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, locale);
    await page.goto("/admin/orders");
    await expect(page.getByRole("link", { name: tr(locale, "admin.nav.manualOrder") }).first()).toBeVisible();
    await expect(page.getByRole("combobox", { name: tr(locale, "checkout.paymentMethod") })).toHaveCount(0);

    await page.goto("/admin/transactions");
    await expect(page.getByText(tr(locale, "transactions.exportHint"))).toBeVisible();
    await expect(page.locator("body")).not.toContainText("MVP");
    await context.close();
  });
}

// the admin checkout API stays: a bank-transfer order is accepted (MOCK is refused in production)
test("admin checkout with bank transfer places a PENDING bank-transfer order", async () => {
  const seller = await createSellerWithSku({ prefix: "adminco" });
  const buyer = await createUser({ prefix: "adminbuyer" });
  const order = await ok<any>(await (await apiAs("SUPER_ADMIN")).post("admin/orders/checkout", {
    buyerId: buyer.id,
    items: [{ variantId: seller.variantId, quantity: 1 }],
    shippingAddress: { fullName: "E2E Buyer", phone: "+886912345678", line1: "1 Test Road", city: "Taipei", country: "TW" },
    paymentMethod: "OFF_PLATFORM",
  }));
  expect(order).toMatchObject({ status: "PENDING", paymentMethod: "OFF_PLATFORM" });
});
