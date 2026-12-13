import { test, expect } from "@playwright/test";
import { anon, apiAs, ok } from "../support/api";
import { sql } from "../support/db";
import { PNG, createCreditedReferralOrder, createSellerWithSku, createUser, walletOf, type TestUser } from "../support/factory";

/** Many identical requests at the same moment: each action happens exactly once and the backend keeps answering. */
test.describe.configure({ timeout: 240_000 });

const N = 30;
const ADDRESS = { fullName: "E2E Buyer", phone: "0900000000", line1: "1 Test Road", city: "Taipei", country: "TW" };
const stock = async (variantId: string) =>
  (await sql<{ a: number; r: number }>("select coalesce(sum(available_stock),0)::int a, coalesce(sum(reserved_stock),0)::int r from warehouse_inventories where variant_id=$1", [variantId]))[0];
async function volley(n: number, fire: (i: number) => Promise<{ status(): number }>) {
  const statuses = await Promise.all(Array.from({ length: n }, (_, i) => fire(i).then((r) => r.status(), () => 0)));
  return { good: statuses.filter((s) => s >= 200 && s < 300).length, server: statuses.filter((s) => s === 0 || s >= 500).length };
}
/** the listing reads the database, so it only answers while the connection pool is alive */
async function stillAlive() {
  const a = await anon();
  expect((await a.get("products/listing")).status()).toBe(200);
}
const idOf = (o: any) => (o.order ?? o.orders?.[0] ?? o).id as string;

test("30 buyers fight for 10 items: exactly 10 are sold", async () => {
  const seller = await createSellerWithSku({ stock: 10, prefix: "c1" });
  const buyers: TestUser[] = [];
  for (let i = 0; i < N; i++) buyers.push(await createUser({ prefix: "cb1" }));
  const v = await volley(N, (i) => buyers[i].api.post("orders/checkout", { items: [{ variantId: seller.variantId, quantity: 1 }], shippingAddress: ADDRESS, paymentMethod: "MOCK" }));
  expect(v).toEqual({ good: 10, server: 0 });
  expect(await stock(seller.variantId)).toEqual({ a: 0, r: 10 });
  await stillAlive();
});

test("30 cancels of one order: cancelled once, stock returned once", async () => {
  const seller = await createSellerWithSku({ stock: 5, prefix: "c2" });
  const buyer = await createUser({ prefix: "cb2" });
  const id = idOf(await ok(await buyer.api.post("orders/checkout", { items: [{ variantId: seller.variantId, quantity: 2 }], shippingAddress: ADDRESS, paymentMethod: "OFF_PLATFORM" })));
  expect(await volley(N, () => buyer.api.post(`orders/${id}/cancel`, { reason: "changed my mind" }))).toEqual({ good: 1, server: 0 });
  expect(await stock(seller.variantId)).toEqual({ a: 5, r: 0 });
  await stillAlive();
});

test("30 'delivered' on one order: stock consumed once", async () => {
  const seller = await createSellerWithSku({ stock: 5, prefix: "c3" });
  const buyer = await createUser({ prefix: "cb3" });
  const id = idOf(await ok(await buyer.api.post("orders/checkout", { items: [{ variantId: seller.variantId, quantity: 2 }], shippingAddress: ADDRESS, paymentMethod: "MOCK" })));
  for (const status of ["CONFIRMED", "PACKED", "SHIPPED"]) await ok(await seller.user.api.patch(`orders/${id}/status`, { status }));
  expect(await volley(N, () => seller.user.api.patch(`orders/${id}/status`, { status: "DELIVERED" }))).toEqual({ good: 1, server: 0 });
  expect(await stock(seller.variantId)).toEqual({ a: 3, r: 0 });
  await stillAlive();
});

test("20 stock slips approved together, then one slip approved 20 times: each applied once", async () => {
  const seller = await createSellerWithSku({ stock: 5, prefix: "c4" });
  const sa = await apiAs("SUPER_ADMIN");
  const [{ code }] = await sql<{ code: string }>("select code from warehouses where shop_id::text=$1", [seller.shopId]);
  const make = async () => {
    const slip = await ok<any>(await seller.user.api.post("inventory/slips", { type: "IN", warehouseCode: code, items: [{ sku: seller.sku, quantity: 1 }] }));
    return (slip.id ?? slip.slip?.id) as string;
  };
  const ids: string[] = [];
  for (let i = 0; i < 20; i++) ids.push(await make());
  expect(await volley(20, (i) => sa.post(`admin/inventory/slips/${ids[i]}/approve`))).toEqual({ good: 20, server: 0 });
  expect((await stock(seller.variantId)).a).toBe(25);
  const one = await make();
  expect(await volley(20, () => sa.post(`admin/inventory/slips/${one}/approve`))).toEqual({ good: 1, server: 0 });
  expect((await stock(seller.variantId)).a).toBe(26);
  await stillAlive();
});

test("refund steps fired 30 times: one return, completed once, commission taken back once", async () => {
  const s = await createCreditedReferralOrder();
  const bankInfo = { bankName: "E2E Bank", accountNumber: "99999999", accountName: "E2E Buyer" };
  expect(await volley(N, () => s.buyer.api.post(`orders/${s.order.id}/rma`, { reason: "not as described", bankInfo }))).toEqual({ good: 1, server: 0 });
  const [{ id }] = await sql<{ id: string }>("select id from rma_requests where order_id=$1", [s.order.id]);
  const seller = s.referrer.user.api;
  expect(await volley(N, () => seller.post(`rma/${id}/approve`, {}))).toEqual({ good: 1, server: 0 });
  await ok(await s.buyer.api.post(`rma/${id}/return-shipped`, { trackingCode: "TRK-0001", carrier: "E2E" }));
  await ok(await seller.post(`rma/${id}/return-received`, {}));
  await ok(await seller.post(`rma/${id}/accept-return`, {}));
  // BUG-015: the Idempotency-Key is optional on refund-proof. 30 uploads with one key store one file; the same key again
  // replays it; without a key it works as before (the new upload replaces the proof)
  const proof = (headers: Record<string, string>) =>
    seller.ctx.post(`rma/${id}/refund-proof`, { multipart: { proof: { name: "p.png", mimeType: "image/png", buffer: PNG } }, headers });
  const proofUrl = async () => (await sql<{ u: string | null }>("select refund_proof_url u from rma_requests where id=$1", [id]))[0].u;
  const key = crypto.randomUUID();
  const statuses = await Promise.all(Array.from({ length: N }, () => proof({ "idempotency-key": key }).then((r) => r.status())));
  expect(statuses.filter((c) => c === 200).length).toBeGreaterThan(0);
  expect(statuses.every((c) => c === 200 || c === 409)).toBe(true);
  const first = await proofUrl();
  expect(first).toBeTruthy();
  expect((await proof({ "idempotency-key": key })).status()).toBe(200);
  expect(await proofUrl()).toBe(first);
  await ok(await proof({}));
  expect(await proofUrl()).not.toBe(first);
  await ok(await seller.post(`rma/${id}/refund-sent`, {}));
  expect(await volley(N, () => s.buyer.api.post(`rma/${id}/confirm-completed`, {}))).toEqual({ good: 1, server: 0 });
  await expect.poll(async () => (await walletOf(s.referrer.user)).availableCents, { timeout: 20_000 }).toBe(0n);
  await stillAlive();
});
