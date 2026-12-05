import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { createSellerWithSku, createUser } from "../support/factory";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/** What the customer reads on admin screens: no test-only payment method (production refuses MOCK) and no developer wording. */
for (const locale of LOCALES) {
  test(`admin wording [${locale}]: create-for-buyer starts on bank transfer without MOCK; export hint is plain`, async ({ browser }) => {
    const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, locale);
    await page.goto("/admin/orders");
    await page.getByRole("button", { name: tr(locale, "admin.ordersPage.createForBuyer") }).click();
    const method = page.getByRole("combobox", { name: tr(locale, "checkout.paymentMethod") });
    await expect(method).toHaveValue("OFF_PLATFORM");
    expect(await method.locator("option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).toEqual(["OFF_PLATFORM", "COD"]);

    await page.goto("/admin/transactions");
    await expect(page.getByText(tr(locale, "transactions.exportHint"))).toBeVisible();
    await expect(page.locator("body")).not.toContainText("MVP");
    await context.close();
  });
}

// the form's default must really create an order (the old default, MOCK, is refused in production)
test("create-for-buyer with the default method places a PENDING bank-transfer order", async () => {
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
