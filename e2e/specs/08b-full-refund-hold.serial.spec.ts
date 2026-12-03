import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { apiAs, ok } from "../support/api";
import {
  clawedBackCents, commissionRowsOfOrder, completeRmaAfterApproval, createCreditedReferralOrder,
  decimalToCents, getOrder, openRma, walletOf, type CommissionRow,
} from "../support/factory";

/**
 * DEFAULT production path COMMISSION_PAYOUT_HOLD=true: a REFERRAL commission stays PENDING (TWD, ledger only) and the wallet is NOT credited.
 * This spec flips the backend env to hold=true (only the backend is restarted) and ALWAYS restores hold=false in afterAll
 * (every other spec depends on =false).
 *
 * Expected values come from an independent BigInt oracle (no product import), cents everywhere:
 *   G = commission TWD cents (10000.00 TWD = 1000000)
 *   points at flush = round-half-up(twdCents * 0.031 / 0.99999) = (2*n + d) / (2*d), n = twdCents*3100, d = 99999   (FX 0.031, peg 0.99999)
 * MQ-02: only whole-order refunds, so a held commission is cancelled in full and a released one is debited in full.
 */
test.describe.configure({ mode: "serial", timeout: 240_000 });

const ENV_FILE = path.join(__dirname, "..", "env", "backend.env");
const STACK = path.join(__dirname, "..", "scripts", "stack.sh");
const OUT = path.join(__dirname, "..", ".run", "hold.out");

function setHold(hold: boolean) {
  const text = fs.readFileSync(ENV_FILE, "utf8");
  const next = /^COMMISSION_PAYOUT_HOLD=.*$/m.test(text)
    ? text.replace(/^COMMISSION_PAYOUT_HOLD=.*$/m, `COMMISSION_PAYOUT_HOLD=${hold}`)
    : `${text}\nCOMMISSION_PAYOUT_HOLD=${hold}\n`;
  fs.writeFileSync(ENV_FILE, next);
  // restart ONLY the backend (DB/Redis kept); output to a file because the background node keeps pipes open
  const fd = fs.openSync(OUT, "w");
  execFileSync("bash", [STACK, "backend"], { stdio: ["ignore", fd, fd], timeout: 180_000 });
  fs.closeSync(fd);
}

test.beforeAll(() => setHold(true));
test.afterAll(() => setHold(false));

const G = 1000000n; // 10000.00 TWD commission
const pointsOf = (twdCents: bigint) => { const n = twdCents * 3100n, d = 99999n; return (2n * n + d) / (2n * d); };
const referral = async (orderId: string): Promise<CommissionRow> => (await commissionRowsOfOrder(orderId)).find((r) => r.type === "REFERRAL")!;
const cents = (v: string | number) => decimalToCents(String(v));

async function refundVia(s: { buyer: any; referrer: any; order: any }) {
  const rma = await openRma(s.buyer, s.order.id, "e2e hold refund");
  await ok(await s.referrer.user.api.post(`rma/${rma.id}/approve`, {}));
  await completeRmaAfterApproval(s.buyer, s.referrer.user.api, rma.id);
}

async function expectWalletUntouched(s: { referrer: any }) {
  const w = await walletOf(s.referrer.user);
  expect(w.availableCents).toBe(0n);
  expect(cents(w.raw.frozenBalance)).toBe(0n);
}

test("hold=true: referral commission is PENDING and the referrer's wallet is not credited", async () => {
  const s = await createCreditedReferralOrder({ expectStatus: "PENDING" });
  const row = await referral(s.order.id);
  expect(row.status).toBe("PENDING");
  expect(row.wallet_tx_id).toBeNull();
  expect(row.meta.payoutHold).toBe(true);
  expect(cents(row.payout_amount)).toBe(G);
  expect(row.meta.points).toBe(310); // what a later flush would credit
  await expectWalletUntouched(s);
});

test("hold=true: a refund cancels the PENDING commission, the wallet never moves", async () => {
  const s = await createCreditedReferralOrder({ expectStatus: "PENDING" });
  const id = s.order.id;
  await refundVia(s);
  await expect.poll(async () => (await referral(id)).status, { timeout: 15_000 }).toBe("VOID");
  expect((await referral(id)).wallet_tx_id).toBeNull();
  expect(await clawedBackCents(id)).toBe(0n); // held rows move no points
  await expectWalletUntouched(s);
  await expect.poll(async () => (await getOrder(s.buyer.api, id)).status).toBe("REFUNDED");
});

test("hold=true then released: the flush credits the commission; the refund debits exactly what was credited", async () => {
  const s = await createCreditedReferralOrder({ expectStatus: "PENDING" });
  const id = s.order.id;

  setHold(false); // release: flush only works when hold is off
  try {
    const sa = await apiAs("SUPER_ADMIN");
    const flushed = await ok<any>(await sa.post("admin/mlm/commissions/flush-pending", {}));
    expect(flushed.flushed).toBeGreaterThanOrEqual(1);
    const row = await referral(id);
    expect(row.status).toBe("CREDITED");
    const expectedPts = pointsOf(G);
    expect(decimalToCents(String(row.meta.points))).toBe(expectedPts);
    expect((await walletOf(s.referrer.user)).availableCents).toBe(expectedPts);

    await refundVia(s);
    await expect.poll(async () => (await referral(id)).status, { timeout: 15_000 }).toBe("VOID");
    await expect.poll(() => clawedBackCents(id), { timeout: 15_000 }).toBe(expectedPts);
    expect((await walletOf(s.referrer.user)).availableCents).toBe(0n);
  } finally {
    setHold(true); // keep hold=true until afterAll restores false (all tests in this file assume the flipped state)
  }
});
