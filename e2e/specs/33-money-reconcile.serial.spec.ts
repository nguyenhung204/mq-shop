import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { runEligibility } from "../support/backend-ctl";
import { sql } from "../support/db";
import {
  adjustWallet, completeRmaAfterApproval, createSellerWithSku, createUser, deliverOrder, openRma, placeOrder, referralCodeOf, setRank,
  type TestSeller, type TestUser,
} from "../support/factory";
import { setWalletPin } from "../support/money-inputs";
import { uiPageFor } from "../support/ui";

/**
 * Money reconciliation: the settlement numbers below were worked out BY HAND from the client's rules, not read from the code.
 * Needs a freshly reset e2e database (the GLOBAL fund and the dividend are system wide), so the normal run skips it:
 *   MONEY_RECONCILE=1 e2e/scripts/run.sh e2e/specs/33-money-reconcile.serial.spec.ts --project=serial --no-deps --retries=0
 *
 * Tree: A (rank 7: team 10%, referral 10%) <- B (rank 5: team 6%, referral 9%) <- C (rank 3: team 2%, referral 7%) <- D (rank 1)
 *                                            B <- E (rank 1)
 * Orders, all delivered 2026-08-10 (eligible 08-17: month 2026-08, quarter 2026Q3): D 2857, D 3333, E 3333, E 1999, C 2857 = 14379
 *
 * REFERRAL (first order only, >= 2000): D 2857 -> C 7% = 199.99 -> 199; E 3333 -> B 9% = 299.97 -> 299; C 2857 -> B 9% = 257.13 -> 257
 * TEAM (differential, cut once per receiver):
 *   C: 6190*2% = 123.80 -> 123
 *   B: 6190*4% + 5332*6% + 2857*4% = 247.60 + 319.92 + 114.28 = 681.80 -> 681
 *   A: 6190*4% + 5332*4% + 2857*4% = 247.60 + 213.28 + 114.28 = 575.16 -> 575
 * GLOBAL: 2% of 14379 = 287.58 per fund; rank>=5: A,B -> 143 each; rank>=6 and >=7: A -> 287 each; funds 8,9,10 kept. A = 717, B = 143
 * DIVIDEND: 10% of 14379 = 1437.90; A 7 slots, D 3 slots -> A 1006, D 431, difference 0.90
 *
 * Wallets: A 575+717+1006 = 2298; B 299+257+681+143 = 1380; C 199+123 = 322; D 431; E 0
 */
test.describe.configure({ mode: "serial", timeout: 300_000 });
test.skip(!process.env.MONEY_RECONCILE, "money reconciliation needs a fresh database (see the header)");

let A: TestSeller, B: TestSeller, C: TestSeller, D: TestUser, E: TestUser;
const shops: Record<string, TestSeller> = {};
const orders: Record<string, { id: string; buyer: TestUser; seller: TestSeller }> = {};

const bal = async (id: string) => {
  const [w] = await sql<{ a: string; f: string }>(`SELECT available_balance::text a, frozen_balance::text f FROM wallets WHERE user_id=$1`, [id]);
  return { available: Number(w?.a ?? 0), frozen: Number(w?.f ?? 0) };
};
const wallets = async () => Object.fromEntries(await Promise.all(Object.entries({ A: A.user, B: B.user, C: C.user, D, E }).map(async ([k, u]) => [k, (await bal(u.id)).available])));
const key = () => ({ "idempotency-key": crypto.randomUUID() });
/** wallet balance must equal the sum of its own transaction lines (users without withdrawals) */
async function assertBooksBalance(ids: string[]) {
  for (const id of ids) {
    const [{ s }] = await sql<{ s: string }>(`SELECT COALESCE(SUM(CASE WHEN direction='IN' THEN amount ELSE -amount END),0)::text s FROM wallet_transactions WHERE user_id=$1`, [id]);
    expect(Number(s), `books of ${id}`).toBe((await bal(id)).available);
  }
}
const ranks = async () => {
  const keep = [A.user.id, B.user.id, C.user.id];
  await sql(`UPDATE users SET mlm_rank = 1 WHERE NOT (id = ANY($1::uuid[]))`, [keep]);
  await setRank(A.user.id, 7); await setRank(B.user.id, 5); await setRank(C.user.id, 3);
};

test("hand-calculated month and quarter: referral, team, global, dividend", async () => {
  A = await createSellerWithSku({ prefix: "recA" });
  B = await createSellerWithSku({ prefix: "recB", referrerCode: await referralCodeOf(A.user) });
  C = await createSellerWithSku({ prefix: "recC", referrerCode: await referralCodeOf(B.user) });
  D = await createUser({ prefix: "recD", referrerCode: await referralCodeOf(C.user) });
  E = await createUser({ prefix: "recE", referrerCode: await referralCodeOf(B.user) });
  for (const price of ["2857", "3333", "1999"]) shops[price] = await createSellerWithSku({ prefix: `shop${price}`, unitPrice: price });

  const plan: [string, TestUser, string][] = [["d1", D, "2857"], ["d2", D, "3333"], ["e1", E, "3333"], ["e2", E, "1999"], ["c1", C.user, "2857"]];
  for (const [name, buyer, price] of plan) {
    const seller = shops[price];
    const order = await placeOrder(buyer, seller);
    await deliverOrder(seller, order.id);
    await sql(`UPDATE orders SET paid_at='2026-08-09T04:00:00Z', delivered_at='2026-08-10T04:00:00Z' WHERE id=$1`, [order.id]);
    orders[name] = { id: order.id, buyer, seller };
    await ranks();
    await runEligibility(order.id);
  }
  await expect.poll(wallets).toEqual({ A: 0, B: 556, C: 199, D: 0, E: 0 });
  await ranks();

  const sa = await apiAs("SUPER_ADMIN");
  // 6 simultaneous runs of the same month / quarter must pay once
  await Promise.all(Array.from({ length: 6 }, () => sa.post("admin/mlm/commissions/run-monthly", { yearMonth: "2026-08" }, key())));
  await expect.poll(wallets).toEqual({ A: 575, B: 1237, C: 322, D: 0, E: 0 });
  // GLOBAL still records the exchange rates of the quarter: with none entered at all it refuses, pays nothing, and can be rerun
  await sql(`CREATE TABLE fx_backup AS SELECT * FROM fx_rates`);
  await sql(`DELETE FROM fx_rates`);
  const noRates = await sa.post("admin/mlm/commissions/run-quarterly", { periodKey: "2026Q3", acceptCurrentRanks: true }, key());
  expect(noRates.status(), await noRates.text()).toBeGreaterThanOrEqual(400);
  expect(await wallets()).toEqual({ A: 575, B: 1237, C: 322, D: 0, E: 0 });
  await sql(`INSERT INTO fx_rates SELECT * FROM fx_backup`);
  await Promise.all(Array.from({ length: 6 }, () => sa.post("admin/mlm/commissions/run-quarterly", { periodKey: "2026Q3", acceptCurrentRanks: true }, key())));
  await expect.poll(wallets).toEqual({ A: 1292, B: 1380, C: 322, D: 0, E: 0 });

  const [{ by }] = await sql<{ by: string }>(`SELECT id::text by FROM users WHERE email='superadmin@example.com'`);
  for (const [user, slots] of [[A.user, 7], [D, 3]] as const) {
    await sql(`INSERT INTO dividend_slot_entries (user_id, quarter, slots, kind, reason, created_by) VALUES ($1,'2026Q3',$2,'SET','reconcile',$3)`, [user.id, slots, by]);
  }
  await ok(await sa.put("admin/settings/dividendAutoCreditFromQuarter", { value: 20263, reason: "reconcile" }));
  await ok(await sa.put("admin/settings/dividendAutoCreditEnabled", { value: true, reason: "reconcile" }));
  await sql(`DELETE FROM fx_rates`); // the dividend needs no exchange rate at all
  await Promise.all(Array.from({ length: 6 }, () => sa.post("admin/dividend/settlements/2026Q3/run", {}, key())));
  await expect.poll(wallets).toEqual({ A: 2298, B: 1380, C: 322, D: 431, E: 0 });

  await sql(`INSERT INTO fx_rates SELECT * FROM fx_backup`);

  // run everything once more, one by one: not a single point moves
  await sa.post("admin/mlm/commissions/run-monthly", { yearMonth: "2026-08" }, key());
  await sa.post("admin/mlm/commissions/run-quarterly", { periodKey: "2026Q3", acceptCurrentRanks: true }, key());
  await sa.post("admin/dividend/settlements/2026Q3/run", {}, key());
  expect(await wallets()).toEqual({ A: 2298, B: 1380, C: 322, D: 431, E: 0 });
  await assertBooksBalance([A.user.id, B.user.id, C.user.id, D.id, E.id]);

  // the cut-off fractions are on record: referral .99+.97+.13, team .80+.80+.16, global .79+.79+.58+.58
  const diffs = await sql<{ type: string; cents: string }>(`SELECT type, SUM((meta->'rounding'->>'diffTwdCents')::bigint)::text cents FROM commission_ledger GROUP BY type`);
  expect(Object.fromEntries(diffs.map((d) => [d.type, Number(d.cents)]))).toEqual({ REFERRAL: 209, TEAM: 176, GLOBAL: 274 });
  expect((await sql<{ n: string }>(`SELECT COUNT(*)::text n FROM commission_ledger WHERE type='LOYALTY'`))[0].n).toBe("0");

  // the accountant's totals: commissions 755 referral + 1379 team + 860 global = 2994; dividend 1006 + 431, 0.90 left over
  const day = (n: number) => new Date(Date.now() + 8 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const range = `from=${day(-1)}&to=${day(1)}`;
  const ledger = await ok<any>(await sa.get(`admin/accounting-export/commission-ledger/summary?${range}`));
  expect([Number(ledger.walletNet.points), Number(ledger.walletNet.twd), Number(ledger.roundingDifference.twd)]).toEqual([2994, 2994, 6.59]);
  const div = await ok<any>(await sa.get(`admin/accounting-export/dividend-settlements/summary`));
  expect([Number(div.itemsTotalTwd), Number(div.poolTwd), Number(div.remainderTwd)]).toEqual([1437, 1437.9, 0.9]);
});

/** net points of the accountant's commission export (credits minus clawbacks) */
async function exportNet() {
  const day = (n: number) => new Date(Date.now() + 8 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const sa = await apiAs("SUPER_ADMIN");
  const s = await ok<any>(await sa.get(`admin/accounting-export/commission-ledger/summary?from=${day(-1)}&to=${day(1)}`));
  return Number(s.walletNet.points);
}

async function refund(name: string) {
  const { id, buyer, seller } = orders[name];
  await sql(`UPDATE orders SET delivered_at = now() WHERE id=$1`, [id]); // reopen the 7-day return window
  const rma = await openRma(buyer, id, "reconcile refund");
  await ok(await seller.user.api.post(`rma/${rma.id}/approve`, {}));
  await completeRmaAfterApproval(buyer, seller.user.api, rma.id);
}

test("refunds take back exactly what was paid; nothing is left behind", async ({ browser }) => {
  // d2 (3333, second order of D). By hand, the month and quarter recomputed WITHOUT it, then cut:
  //   TEAM   C 2857*2% = 57.14 -> 57; B 114.28 + 319.92 + 114.28 = 548.48 -> 548; A 114.28 + 213.28 + 114.28 = 441.84 -> 441
  //   GLOBAL 2% of 11046 = 220.92 per fund: A 110 + 220 + 220 = 550; B 110
  // Dividend stays (client: a locked quarter is never taken back).
  // A = 441 + 550 + 1006 = 1997; B = 556 + 548 + 110 = 1214; C = 199 + 57 = 256
  await refund("d2");
  await expect.poll(wallets).toEqual({ A: 1997, B: 1214, C: 256, D: 431, E: 0 });
  expect(await exportNet()).toBe(991 + 1214 + 256); // the export agrees with the wallets (A without the dividend)

  // the member's rewards page: clawback lines carry a minus, the original lines say what is left
  const { page, context } = await uiPageFor(browser, B.user);
  await page.goto("/wallet/commissions");
  for (const text of [/Taken back \(refund\)/, /−133 /, /−33 /, /Taken back 133 .* 114 .* left/, /Taken back 33 .* 110 .* left/]) {
    await expect(page.getByText(text).first()).toBeVisible();
  }
  await context.close();

  // every other order refunded: referral, team and global must come back to the last point
  for (const name of ["d1", "e1", "e2", "c1"]) await refund(name);
  await expect.poll(wallets).toEqual({ A: 1006, B: 0, C: 0, D: 431, E: 0 });
  expect(await exportNet()).toBe(0);
  await assertBooksBalance([A.user.id, B.user.id, C.user.id, D.id, E.id]);
});

test("withdraw and transfer under simultaneous clicks: no point is created or lost", async () => {
  const sa = await apiAs("SUPER_ADMIN");
  const M = await createUser({ prefix: "recM" });
  const N = await createUser({ prefix: "recN" });
  await setWalletPin(M);
  await adjustWallet(M.id, "5000");
  const bank = { bankName: "E2E Bank", accountNumber: "1", accountName: "REC M" };
  const withdraw = (amount: string, headers = key()) => M.api.post("wallet/withdraw", { amount, pin: "123456", bankInfo: bank }, headers);
  const send = (amount: string, headers = key()) => M.api.post("wallet/transfer", { email: N.email, amount, pin: "123456" }, headers);

  for (const bad of ["-1000", "0", "1500", "999", "1000.5", "1e3", "6000"]) {
    expect((await withdraw(bad)).status(), `withdraw ${bad}`).toBeGreaterThanOrEqual(400);
    expect((await send(bad)).status(), `transfer ${bad}`).toBeGreaterThanOrEqual(400);
  }
  expect(await bal(M.id)).toEqual({ available: 5000, frozen: 0 });

  // 5 at once, not more: a 6th check running at the same time locks the PIN for 15 minutes even when it is right
  // 5 withdrawals at once: only one may pass (14 days between two requests)
  const w = await Promise.all(Array.from({ length: 5 }, () => withdraw("1000")));
  expect(w.filter((r) => r.ok()).length).toBe(1);
  expect(await bal(M.id)).toEqual({ available: 4000, frozen: 1000 });

  // 5 transfers of 3000 at once with 4000 available: only one may pass
  const t = await Promise.all(Array.from({ length: 5 }, () => send("3000")));
  expect(t.filter((r) => r.ok()).length).toBe(1);
  expect(await bal(M.id)).toEqual({ available: 1000, frozen: 1000 });
  expect((await bal(N.id)).available).toBe(3000);

  // one key sent 5 times is one transfer
  const same = key();
  await Promise.all(Array.from({ length: 5 }, () => send("1000", same)));
  expect((await bal(M.id)).available).toBe(0);
  expect((await bal(N.id)).available).toBe(4000);

  // approve x5 and reject x5 at once: one single outcome
  const [{ id }] = await sql<{ id: string }>(`SELECT id::text id FROM payout_requests WHERE user_id=$1`, [M.id]);
  await Promise.all(Array.from({ length: 10 }, (_, i) => sa.post(`admin/wallet/payouts/${id}/${i % 2 ? "reject" : "approve"}`, i % 2 ? { reason: "race" } : {}, key())));
  const [{ status }] = await sql<{ status: string }>(`SELECT status FROM payout_requests WHERE id=$1`, [id]);
  expect(["APPROVED", "REJECTED"]).toContain(status);
  expect(await bal(M.id)).toEqual(status === "APPROVED" ? { available: 0, frozen: 1000 } : { available: 1000, frozen: 0 });

  if (status === "APPROVED") {
    await Promise.all(Array.from({ length: 5 }, () => sa.post(`admin/wallet/payouts/${id}/transfer-failed`, { reason: "race" }, key())));
    expect(await bal(M.id)).toEqual({ available: 1000, frozen: 0 });
  }
  expect((await bal(M.id)).available + (await bal(N.id)).available).toBe(5000);
});

test("confirm-paid against transfer-failed at the same moment: never both paid and given back", async () => {
  const sa = await apiAs("SUPER_ADMIN");
  for (let round = 0; round < 4; round++) {
    const P = await createUser({ prefix: "recP" });
    await setWalletPin(P);
    await adjustWallet(P.id, "1000");
    const body = { amount: "1000", pin: "123456", bankInfo: { bankName: "E2E Bank", accountNumber: "1", accountName: "REC P" } };
    const { id } = await ok<{ id: string }>(await P.api.post("wallet/withdraw", body, key()));
    await ok(await sa.post(`admin/wallet/payouts/${id}/approve`, {}, key()));
    const calls = [
      () => sa.post(`admin/wallet/payouts/${id}/process`, {}, key()),
      () => sa.post(`admin/wallet/payouts/${id}/transfer-failed`, { reason: "race" }, key()),
    ];
    if (round % 2) calls.reverse();
    await Promise.all(Array.from({ length: 10 }, (_, i) => calls[i % 2]()));
    const [{ status }] = await sql<{ status: string }>(`SELECT status FROM payout_requests WHERE id=$1`, [id]);
    const lines = (await sql<{ reason: string }>(`SELECT reason FROM wallet_transactions WHERE ref_id=$1 AND reason <> 'WITHDRAW_FREEZE'`, [id])).map((l) => l.reason);
    test.info().annotations.push({ type: "round", description: `${round}: ${status} ${lines.join(",")}` });
    console.log(`round ${round}: ${status} ${lines.join(",")}`);
    expect(["COMPLETED", "PAY_FAILED"]).toContain(status);
    expect(lines).toEqual([status === "COMPLETED" ? "WITHDRAW_COMPLETE" : "WITHDRAW_RELEASE"]);
    expect(await bal(P.id)).toEqual({ available: status === "COMPLETED" ? 0 : 1000, frozen: 0 });
  }
});
