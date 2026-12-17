import { test, expect, type Page } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { uiAs } from "../support/cart-ui";
import { createSellerWithSku, createUser, placeOrder, relogin, uniq } from "../support/factory";
import { settleAfterGoto, viewerContext } from "../support/perm-ui";
import type { RoleName } from "../support/env";

/** QA round "UI" (2026-12-17): what the customer reported, checked through the real pages. */

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const at = (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).toBe(path);

async function fillApplication(page: Page, name: string, taxId: string) {
  await page.fill("#shop-name", name);
  await page.fill("#shop-tax", taxId);
  await page.selectOption("#shop-country", "TW");
  await page.fill("#apply-bank-name", "E2E Bank");
  await page.fill("#apply-account-number", "1234567890");
  await page.fill("#apply-account-name", "E2E Buyer");
  await page.setInputFiles("#shop-document", { name: "doc.pdf", mimeType: "application/pdf", buffer: PDF });
  const sent = page.waitForResponse((r) => r.url().includes("/shops/apply") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Submit application" }).click();
  expect((await sent).ok()).toBe(true);
}

test("UI-01: a buyer opens a shop through the UI: apply, wait, rejected, apply again, approved, seller pages open", async ({ browser }) => {
  let buyer = await createUser({ prefix: "openshop" });
  const { page, context } = await uiAs(browser, buyer, { region: "tw" });
  await page.goto("/my-account");
  await page.getByRole("link", { name: "Apply shop" }).click();
  await at(page, "/seller/shop");
  // only the shop entry in the side menu: the other seller pages are still closed to a buyer
  await expect(page.locator(".mq-seller-nav a")).toHaveCount(1);
  const name = uniq("UiShop");
  const taxId = String(Date.now()).slice(-12);
  await fillApplication(page, name, taxId);
  await expect(page.getByText("Waiting for admin approval…")).toBeVisible();

  const sa = await apiAs("SUPER_ADMIN");
  const mine = await ok<any>(await buyer.api.get("shops/me"));
  const shopId: string = mine.id ?? mine.shop.id;
  await ok(await sa.post(`admin/shops/${shopId}/reject`, { reason: "E2E: unreadable document" }));
  await page.reload();
  await expect(page.getByText("E2E: unreadable document").first()).toBeVisible();
  await page.getByRole("button", { name: "Apply for shop" }).click();
  await fillApplication(page, name, taxId);
  await expect(page.getByText("Waiting for admin approval…")).toBeVisible();

  await page.goto("/seller/products");
  await at(page, "/");
  await context.close();

  await ok(await sa.post(`admin/shops/${shopId}/approve`));
  buyer = await relogin(buyer);
  const seller = await uiAs(browser, buyer, { region: "tw" });
  await seller.page.goto("/seller/products");
  await settleAfterGoto(seller.page);
  await at(seller.page, "/seller/products");
  await seller.context.close();
});

// UI-02, UI-03, UI-16: every link a role is offered must open, and the ones it cannot use are not offered
const HIDDEN: Record<RoleName, string[]> = {
  BUYER: ["/admin/rma", "/admin", "/seller"],
  SELLER: ["/admin/rma", "/admin"],
  ACCOUNTANT: ["/wallet", "/seller/shop", "/admin/rma", "/transactions", "/refunds"],
  CS: ["/wallet", "/seller/shop", "/mlm/network", "/transactions", "/refunds"],
  WAREHOUSE: ["/wallet", "/seller/shop", "/seller/inventory", "/mlm/network", "/transactions"],
  ADMIN: ["/wallet", "/seller/shop", "/transactions"],
  SUPER_ADMIN: ["/seller/shop", "/transactions"],
};
for (const role of Object.keys(HIDDEN) as RoleName[]) {
  test(`UI-02/03/16: ${role}: each link of My account, the user menu and the account page opens`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { page, context } = await viewerContext(browser, role);
    const links = new Set<string>();
    const collect = async (selector: string) => {
      await expect(page.locator(selector).first()).toBeAttached();
      for (const h of await page.locator(selector).evaluateAll((els) => els.map((e) => e.getAttribute("href")!))) links.add(h);
    };
    await page.goto("/my-account");
    await collect("main .mq-card a[href], .mq-card a[href]");
    await collect(".mq-user-menu-dropdown a[href]");
    await page.goto("/account");
    await page.getByRole("button", { name: "Activity" }).click();
    await collect(".mq-account-link-grid a[href]");
    for (const h of HIDDEN[role]) expect([...links], `${role} is not offered ${h}`).not.toContain(h);
    if (role === "WAREHOUSE") expect([...links]).toContain("/admin/inventory");
    for (const href of links) {
      await page.goto(href, { waitUntil: "domcontentloaded" });
      await settleAfterGoto(page);
      expect(new URL(page.url()).pathname, `${role}: ${href}`).not.toBe("/");
    }
    await context.close();
  });
}

test("UI-14: 'my orders' of platform staff shows their own purchases only", async ({ browser }) => {
  const seller = await createSellerWithSku({ unitPrice: "100.00", stock: 5 });
  const buyer = await createUser({ prefix: "ui14" });
  const order = await placeOrder(buyer, seller);
  for (const role of ["ACCOUNTANT", "ADMIN", "SUPER_ADMIN", "CS", "WAREHOUSE"] as const) {
    const api = await apiAs(role);
    const me = await ok<any>(await api.get("users/me"));
    const mine = await ok<any>(await api.get("orders?view=buyer&pageSize=100"));
    const items: any[] = mine.items ?? mine;
    expect(items.every((o) => o.buyerId === (me.user ?? me).id), role).toBe(true);
    expect(items.map((o) => o.id)).not.toContain(order.id);
  }
  const { page, context } = await viewerContext(browser, "ACCOUNTANT");
  await page.goto("/orders");
  await settleAfterGoto(page);
  await expect(page.locator("body")).not.toContainText("UCASE seed item");
  await context.close();
});

test("UI-15: the orders tile is not shown to an accountant, and opens for CS", async ({ browser }) => {
  const acc = await viewerContext(browser, "ACCOUNTANT");
  await acc.page.goto("/admin");
  await settleAfterGoto(acc.page);
  await expect(acc.page.getByText("Orders needing action")).toHaveCount(0);
  await acc.context.close();
  const q = await ok<any>(await (await apiAs("ACCOUNTANT")).get("admin/dashboard?sections=queues"));
  expect(q.queues?.ordersPending).toBeUndefined();
  const cs = await ok<any>(await (await apiAs("CS")).get("admin/dashboard?sections=queues"));
  expect(cs.queues.ordersPending.href).toBe("/admin/orders");
});

test("UI-19: the price sort covers the whole catalogue, page after page", async ({ browser }) => {
  for (const unitPrice of ["3.00", "9000000.00", "500.00", "400.00"]) await createSellerWithSku({ unitPrice, stock: 2 });
  const api = await apiAs("BUYER");
  for (const [sort, dir] of [["price-low", 1], ["price-high", -1]] as const) {
    const prices: number[] = [];
    // small pages: the four new products alone already span four of them
    for (let p = 1; p <= 12; p++) {
      const res = await (await api.get(`products/listing?sort=${sort}&page=${p}&pageSize=1`)).json();
      prices.push(...res.data.map((i: any) => Number(i.minPrice)));
    }
    expect(prices.length).toBeGreaterThan(3);
    expect(prices.every(Number.isFinite)).toBe(true);
    expect(sort === "price-low" ? prices[0] <= 3 : prices[0] >= 9_000_000).toBe(true);
    expect(prices).toEqual([...prices].sort((a, b) => dir * (a - b)));
  }
  expect((await api.get("products/listing?sort=deals")).status()).toBe(400);

  const { page, context } = await viewerContext(browser, "GUEST", { region: "vn" }); // the products made above are listed in VN only
  await page.goto("/shop");
  const req = page.waitForRequest((r) => r.url().includes("/products/listing") && r.url().includes("sort=price-low"));
  await page.locator("select.mq-storefront-sort").selectOption("price-low");
  await req;
  await page.goto("/shop?sort=deals"); // an old link: the default order, not an error
  await expect(page.locator(".mq-product-grid")).toBeVisible();
  await context.close();
});

test("UI-11 + UI-12 + UI-13: four regions in the product form, NT$ on the seller overview, one title on reviews (zh-TW)", async ({ browser }) => {
  const seller = await createSellerWithSku({ unitPrice: "100.00", stock: 2 });
  const { page, context } = await uiAs(browser, seller.user, { lang: "zh-TW", region: "tw" });
  await page.goto("/seller/products");
  await settleAfterGoto(page);
  const regions = page.locator("fieldset", { hasText: "顯示地區" });
  if (!(await regions.isVisible())) await page.getByRole("button", { name: "建立商品" }).first().click();
  await expect(regions.locator("label")).toHaveText(["台灣", "越南", "馬來西亞", "新加坡"]);

  await page.goto("/seller");
  await settleAfterGoto(page);
  await expect(page.getByText(/NT\$[\d,]+/).first()).toBeVisible();
  expect(await page.locator(".mq-seller-main").innerText()).not.toMatch(/(^|[^TSA-Z])\$\d/);

  await page.goto("/seller/reviews");
  await settleAfterGoto(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await context.close();
});

test("UI-04/05/06/08/09/20: public pages in three languages: no false claim, no dead form, no raw key", async ({ browser }) => {
  test.setTimeout(120_000);
  const bad = /Klarna|Afterpay|PayPal|Mastercard|Amex|@mq\.com|New York|\b14[ -]day|14 天|14 ngày|100% 正品|最優價格|免運/i;
  for (const lang of ["en", "vi", "zh-TW"] as const) {
    const { page, context } = await viewerContext(browser, "GUEST", { lang });
    for (const url of ["/", "/faqs", "/contact-us", "/privacy-policy", "/about-us"]) {
      await page.goto(url);
      await settleAfterGoto(page);
      if (url === "/faqs") for (const b of await page.locator("button.w-full.text-left").all()) await b.click();
      const text = await page.locator("body").innerText();
      expect(text.match(bad)?.[0] ?? null, `${lang} ${url}`).toBeNull();
      expect(text.match(/\b(home|faqsPage|contactPage|aboutPage|privacyPage|footer|nav|mega)\.[a-zA-Z0-9]+\b/)?.[0] ?? null, `${lang} ${url}: raw key`).toBeNull();
      await expect(page.locator("footer form, footer a[href*='facebook.com'], a[href='#']")).toHaveCount(0);
    }
    await expect(page.locator("main form, section form")).toHaveCount(0);
    expect(await page.title()).not.toMatch(/Curated|Lifestyle/);
    await context.close();
  }
  const { page, context } = await viewerContext(browser, "BUYER", { lang: "zh-TW" });
  await page.goto("/my-account");
  await settleAfterGoto(page);
  await expect(page.locator(".mq-card").first()).toContainText("歡迎");
  expect(await page.locator(".mq-card").first().innerText()).not.toMatch(/Welcome|Roles|Profile|Orders|Wallet|Sign out|Open a shop/i);
  await context.close();
});
