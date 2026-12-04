import { test, expect, type Page } from "@playwright/test";
import { createUser, adjustWallet, walletOf, centsToDecimal } from "../support/factory";
import { sql } from "../support/db";
import { type MoneyValue,
  LOCALES, VALUES, expectMoney, rawFor, centsOf, moneyMsg, pageIn, watchRequests, setWalletPin, runInvalidValues, saveResults, row, tr,
  type Locale, type MoneyProfile, type ResultRow,
} from "../support/money-inputs";

/**
 * FLOW 14 - money inputs, WALLET cells (withdraw, P2P, admin wallet adjust). Other cells: 14c/14d specs, global cells: 14b serial.
 *
 * EXPECTATION MATRIX (from .forge/MONEY-INPUT-AUDIT.md + TEST-GUIDE 8; table lives in support/money-inputs.ts VALUES/expectMoney)
 *  Cell                      validator                    decimals  zero   negative  max                 error shown
 *  wallet withdraw           parseLocaleMoneyInput        0         NO     NO        999999999999        inline <p role=alert> under the field
 *  MQ-05 / MQ-06: withdraw and P2P also refuse amounts that are not multiples of 1000 (inline toast.wallet{Withdraw,Transfer}NotMultiple).
 *  wallet P2P (amount)       parseLocaleMoneyInput        0         NO     NO        999999999999        inline <p role=alert>
 *  admin wallet adjust       parseLocaleMoneyInput        0         NO     YES       -1e6..1e6           inline <p role=alert>
 *
 *  Typed value -> verdict (en = zh-TW; vi swaps the separators):
 *   MQ-07 whole numbers only: 100, 1,234 (en) / 1.234 (vi), 007, zero-width space, NBSP -> valid; anything with a fraction -> TOO_MANY_DECIMALS
 *   0, 0.00 -> ZERO_NOT_ALLOWED;  -5, -0 -> NEGATIVE_NOT_ALLOWED (adjust: -5 valid, -0 ZERO_NOT_ALLOWED)
 *   +5, 1e3, abc, 12abc, .5, 5., NaN, Infinity, "1 000", NT$100, $50, 100d -> INVALID_CHARS;  blank spaces -> EMPTY;  "" -> native `required` (no request)
 *   100.555, 0.001 -> TOO_MANY_DECIMALS;  1234.50 in vi / 1234,50 in en, swapped separators, 1,23,4 -> AMBIGUOUS_FORMAT
 *   13 digits, 1000000000000.00 -> TOO_LARGE; adjust only: 1000001 -> ABOVE_MAX, -1000001 -> BELOW_MIN
 *  For every rejected value: exact message of the UI language (locale json by key), text kept in the field, zero API requests.
 *  For every accepted value: request body amount, Idempotency-Key header, stored cents in the DB, wallet balance delta.
 */

test.describe.configure({ timeout: 240_000 });

const WITHDRAW: MoneyProfile = { maxDec: 0, allowZero: false, allowNeg: false, max: 999999999999 };
const ADJUST: MoneyProfile = { maxDec: 0, allowZero: false, allowNeg: true, min: -1000000, max: 1000000 };

const PIN = "123456";
const st = (s: number) => (s === 200 || s === 201 ? "2xx" : String(s));

async function fillWithdrawStatic(page: Page, locale: Locale) {
  await page.getByLabel(tr(locale, "wallet.pin")).fill(PIN);
  await page.getByLabel(tr(locale, "wallet.bankName")).fill("E2E Bank");
  await page.getByLabel(tr(locale, "wallet.accountNumber")).fill("123456789");
  await page.getByLabel(tr(locale, "wallet.accountName"), { exact: true }).fill("E2E Holder");
}

// ---------------------------------------------------------------------------------------------------------------------
// WITHDRAW
// ---------------------------------------------------------------------------------------------------------------------
// MQ-05 / MQ-06: only multiples of 1000 are sent. The matrix has few of those, so the accepted runs add their own.
const STEPS: MoneyValue[] = [
  { id: "1000", en: "1000", vi: "1000", int: "1000" },
  { id: "3000", en: "3000", vi: "3000", int: "3000" },
  { id: "13,000 grouped", en: "13,000", vi: "13.000", int: "13000" },
];
// MQ-05: at most 2 requests a month, 14 days apart. Push the earlier ones out of the way before the next value.
const ageWithdrawals = (userId: string) => sql("update payout_requests set created_at = created_at - interval '40 days' where user_id=$1", [userId]);

for (const locale of LOCALES) {
  test.describe(`withdraw [${locale}]`, () => {
    test(`rejected values: exact message, text kept, no API call`, async ({ browser }) => {
      const user = await createUser({ prefix: "wd-bad" });
      await setWalletPin(user, PIN);
      const { page, context } = await pageIn(browser, user, locale);
      const reqs = watchRequests(page, "POST", /\/wallet\/withdraw$/);
      await page.goto("/wallet/withdraw");
      const amount = page.getByLabel(tr(locale, "wallet.p2pAmount"));
      await expect(amount).toBeEnabled(); // wallet PIN known to the session
      await fillWithdrawStatic(page, locale);
      const submit = page.getByRole("button", { name: tr(locale, "wallet.withdrawSubmit") });
      await runInvalidValues({
        cell: "withdraw", locale, profile: WITHDRAW, page, input: amount, submit, alert: page.locator("form p[role=alert]"), reqs,
      });
      // MQ-05: well formed but not a multiple of 1000 -> the inline message, no request
      for (const raw of ["100", "999", "2500"]) {
        await amount.fill(raw);
        await submit.click();
        await expect(page.locator("form p[role=alert]"), raw).toHaveText(tr(locale, "toast.walletWithdrawNotMultiple"));
      }
      expect(reqs.count()).toBe(0);
      // empty: the browser's own `required` check blocks the submit (no inline message, no request)
      await amount.fill("");
      const n0 = reqs.count();
      await submit.click();
      expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
      expect(reqs.count()).toBe(n0);
      await context.close();
      expect((await sql("select count(*)::int c from payout_requests where user_id=$1", [user.id]))[0].c).toBe(0);
    });

    test(`accepted values are stored exactly (request, Idempotency-Key, DB cents, wallet)`, async ({ browser }) => {
      const user = await createUser({ prefix: "wd-ok" });
      await setWalletPin(user, PIN);
      await adjustWallet(user.id, "1000000.00", "e2e fund");
      const { page, context } = await pageIn(browser, user, locale);
      await page.goto("/wallet/withdraw");
      const amount = page.getByLabel(tr(locale, "wallet.p2pAmount"));
      await expect(amount).toBeEnabled();
      const submit = page.getByRole("button", { name: tr(locale, "wallet.withdrawSubmit") });
      const rows: ResultRow[] = [];
      for (const v of [...VALUES, ...STEPS]) {
        const exp = expectMoney(v, locale, WITHDRAW);
        if (!exp.ok || exp.value % 1000 !== 0) continue;
        const raw = rawFor(v, locale);
        await ageWithdrawals(user.id);
        await page.reload(); // the form reads the limits on load
        await expect(amount).toBeEnabled();
        const before = (await walletOf(user)).availableCents;
        await fillWithdrawStatic(page, locale);
        await amount.fill(raw);
        const resp = page.waitForResponse((r) => /\/wallet\/withdraw$/.test(r.url()) && r.request().method() === "POST");
        await submit.click();
        const r = await resp;
        const body = JSON.parse(r.request().postData() ?? "{}");
        const hdr = r.request().headers()["idempotency-key"];
        const after = (await walletOf(user)).availableCents;
        let actual: string;
        if (v.big || centsOf(exp.canonical) > before) {
          // larger than the test wallet: the request must still carry the exact amount and the server refuses (balance), nothing debited
          actual = `amount=${body.amount} status4xx=${r.status() >= 400 && r.status() < 500} debited=${before - after}`;
          if (!(r.status() >= 400 && r.status() < 500)) actual += ` [status ${r.status()} ${(await r.text()).slice(0, 160)}]`;
          row(rows, v.id, raw, `amount=${exp.value} status4xx=true debited=0`, actual);
          await page.reload();
          await expect(amount).toBeEnabled();
          continue;
        }
        const stored = await sql("select amount::text a from payout_requests where user_id=$1 order by created_at desc limit 1", [user.id]);
        actual = `status=${st(r.status())} amount=${body.amount} key=${!!hdr} stored=${stored[0] ? centsOf(stored[0].a) : "none"} debited=${before - after}`;
        row(rows, v.id, raw, `status=2xx amount=${exp.value} key=true stored=${centsOf(exp.canonical)} debited=${centsOf(exp.canonical)}`, actual);
        await expect(page.getByLabel(tr(locale, "wallet.pin"))).toHaveValue(""); // form cleared after success
      }
      saveResults("withdraw/valid", locale, rows);
      await context.close();
    });
  });
}

for (const locale of LOCALES) {
  test(`withdraw [${locale}]: after a request the form says when the next one is allowed and blocks submit; the API refuses too (MQ-05)`, async ({ browser }) => {
    const user = await createUser({ prefix: "wd-gap" });
    await setWalletPin(user, PIN);
    await adjustWallet(user.id, "5000.00", "e2e fund");
    const body = { amount: "1000", pin: PIN, bankInfo: { bankName: "B", accountNumber: "1", accountName: "N" } };
    expect((await user.api.post("wallet/withdraw", body, { "idempotency-key": crypto.randomUUID() })).status()).toBe(201);
    const again = await user.api.post("wallet/withdraw", body, { "idempotency-key": crypto.randomUUID() });
    expect(again.status()).toBe(400);
    expect(await again.text()).toContain("WALLET_WITHDRAW_TOO_SOON");

    const rules = (await (await user.api.get("wallet/withdraw/rules")).json()).data;
    expect(rules).toMatchObject({ minPoints: 1000, maxPerMonth: 2, minGapDays: 14, blockedBy: "GAP" });
    const { page, context } = await pageIn(browser, user, locale);
    await page.goto("/wallet/withdraw");
    await expect(page.getByText(tr(locale, "wallet.withdrawBlockedGap", { days: "14", date: rules.nextAllowedDate }))).toBeVisible();
    await expect(page.getByRole("button", { name: tr(locale, "wallet.withdrawSubmit") })).toBeDisabled();
    await context.close();
    expect((await walletOf(user)).availableCents).toBe(400000n);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// P2P TRANSFER
// ---------------------------------------------------------------------------------------------------------------------
async function p2pToPreview(page: Page, locale: Locale, recipientEmail: string) {
  await page.getByLabel(tr(locale, "wallet.p2pEmail")).fill(recipientEmail);
  await page.getByRole("button", { name: tr(locale, "wallet.p2pLookup") }).click();
  await expect(page.getByLabel(tr(locale, "wallet.p2pAmount"))).toBeVisible();
  await page.getByLabel(tr(locale, "wallet.pin")).fill(PIN);
}

for (const locale of LOCALES) {
  test.describe(`P2P [${locale}]`, () => {
    test(`rejected values: exact message, text kept, no API call`, async ({ browser }) => {
      const sender = await createUser({ prefix: "p2p-bad" });
      const rcpt = await createUser({ prefix: "p2p-rcpt" });
      await setWalletPin(sender, PIN);
      await adjustWallet(sender.id, "1000.00", "e2e fund");
      const { page, context } = await pageIn(browser, sender, locale);
      const reqs = watchRequests(page, "POST", /\/wallet\/transfer$/);
      await page.goto("/wallet/p2p");
      await expect(page.getByLabel(tr(locale, "wallet.p2pEmail"))).toBeEnabled();
      await p2pToPreview(page, locale, rcpt.email);
      const amount = page.getByLabel(tr(locale, "wallet.p2pAmount"));
      const submit = page.getByRole("button", { name: tr(locale, "wallet.p2pConfirm") });
      await runInvalidValues({ cell: "p2p", locale, profile: WITHDRAW, page, input: amount, submit, alert: page.locator("form p[role=alert]"), reqs });
      // MQ-06: well formed but not a multiple of 1000 -> the inline message, no request
      for (const raw of ["100", "999", "2500"]) {
        await amount.fill(raw);
        await submit.click();
        await expect(page.locator("form p[role=alert]"), raw).toHaveText(tr(locale, "toast.walletTransferNotMultiple"));
      }
      expect(reqs.count()).toBe(0);
      await amount.fill("");
      const n0 = reqs.count();
      await submit.click();
      expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
      expect(reqs.count()).toBe(n0);
      await context.close();
      expect((await walletOf(sender)).availableCents).toBe(100000n);
      expect((await walletOf(rcpt)).availableCents).toBe(0n);
    });

    test(`accepted values: request, Idempotency-Key, sender debited and receiver credited by the exact cents`, async ({ browser }) => {
      const sender = await createUser({ prefix: "p2p-ok" });
      const rcpt = await createUser({ prefix: "p2p-rcpt" });
      await setWalletPin(sender, PIN);
      await adjustWallet(sender.id, "1000000.00", "e2e fund");
      const { page, context } = await pageIn(browser, sender, locale);
      await page.goto("/wallet/p2p");
      await expect(page.getByLabel(tr(locale, "wallet.p2pEmail"))).toBeEnabled();
      const rows: ResultRow[] = [];
      for (const v of [...VALUES, ...STEPS]) {
        const exp = expectMoney(v, locale, WITHDRAW);
        if (!exp.ok || exp.value % 1000 !== 0) continue;
        const raw = rawFor(v, locale);
        const s0 = (await walletOf(sender)).availableCents, r0 = (await walletOf(rcpt)).availableCents;
        await p2pToPreview(page, locale, rcpt.email);
        await page.getByLabel(tr(locale, "wallet.p2pAmount")).fill(raw);
        const resp = page.waitForResponse((r) => /\/wallet\/transfer$/.test(r.url()) && r.request().method() === "POST");
        await page.getByRole("button", { name: tr(locale, "wallet.p2pConfirm") }).click();
        const r = await resp;
        const body = JSON.parse(r.request().postData() ?? "{}");
        const s1 = (await walletOf(sender)).availableCents, r1 = (await walletOf(rcpt)).availableCents;
        if (v.big || centsOf(exp.canonical) > s0) {
          let actual = `amount=${body.amount} status4xx=${r.status() >= 400 && r.status() < 500} moved=${s0 - s1}/${r1 - r0}`;
          if (!(r.status() >= 400 && r.status() < 500)) actual += ` [status ${r.status()} ${(await r.text()).slice(0, 160)}]`;
          row(rows, v.id, raw, `amount=${exp.value} status4xx=true moved=0/0`, actual);
          await page.reload();
          await expect(page.getByLabel(tr(locale, "wallet.p2pEmail"))).toBeEnabled();
          continue;
        }
        const c = centsOf(exp.canonical);
        const actual = `status=${st(r.status())} amount=${body.amount} key=${!!r.request().headers()["idempotency-key"]} moved=${s0 - s1}/${r1 - r0}`;
        row(rows, v.id, raw, `status=2xx amount=${exp.value} key=true moved=${c}/${c}`, actual);
        await expect(page.getByLabel(tr(locale, "wallet.p2pEmail"))).toBeVisible(); // back to the lookup step
      }
      saveResults("p2p/valid", locale, rows);
      await context.close();
    });
  });
}

test("P2P double submit: two quick UI clicks and two API calls with one Idempotency-Key move the amount once", async ({ browser }) => {
  const sender = await createUser({ prefix: "p2p-dbl" });
  const rcpt = await createUser({ prefix: "p2p-dbl-r" });
  await setWalletPin(sender, PIN);
  await adjustWallet(sender.id, "5000.00", "e2e fund");
  // 1. UI: double click on the confirm button
  const { page, context } = await pageIn(browser, sender, "en");
  const reqs = watchRequests(page, "POST", /\/wallet\/transfer$/);
  await page.goto("/wallet/p2p");
  await p2pToPreview(page, "en", rcpt.email);
  await page.getByLabel(tr("en", "wallet.p2pAmount")).fill("1000");
  await page.getByRole("button", { name: tr("en", "wallet.p2pConfirm") }).dblclick();
  await expect(page.getByText(tr("en", "wallet.p2pSuccess"))).toBeVisible();
  const keys = new Set(reqs.all.map((r) => r.headers()["idempotency-key"]));
  expect(keys.size).toBe(1); // every request the UI made carried the same key
  expect((await walletOf(sender)).availableCents).toBe(500000n - 100000n);
  expect((await walletOf(rcpt)).availableCents).toBe(100000n);
  await context.close();
  // 2. API: two concurrent POSTs with the same key and body
  const key = crypto.randomUUID();
  const body = { email: rcpt.email, amount: "2000", pin: PIN };
  const [a, b] = await Promise.all([
    sender.api.post("wallet/transfer", body, { "idempotency-key": key }),
    sender.api.post("wallet/transfer", body, { "idempotency-key": key }),
  ]);
  const sts = [a.status(), b.status()];
  expect(sts.every((s) => s === 200 || s === 201 || s === 409), `statuses ${sts} ${await a.text()} ${await b.text()}`).toBe(true);
  expect([a.status(), b.status()].some((s) => s === 200 || s === 201)).toBe(true);
  expect((await walletOf(sender)).availableCents).toBe(500000n - 100000n - 200000n);
  expect((await walletOf(rcpt)).availableCents).toBe(100000n + 200000n);
  const txs = await sql("select count(*)::int c from wallet_transactions where user_id=$1 and direction='OUT' and amount=2000", [sender.id]);
  expect(txs[0].c).toBe(1);
});

// ---------------------------------------------------------------------------------------------------------------------
// ADMIN WALLET ADJUST (SUPER_ADMIN, signed, +-1e6)
// ---------------------------------------------------------------------------------------------------------------------
import { apiAs } from "../support/api";

async function pickUser(page: Page, locale: Locale, email: string) {
  await page.getByRole("button", { name: tr(locale, "admin.walletAdjust.user") }).click();
  await page.getByPlaceholder(tr(locale, "admin.walletAdjust.userPh")).last().fill(email);
  await page.getByRole("option", { name: new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
}

for (const locale of LOCALES) {
  test.describe(`admin wallet adjust [${locale}]`, () => {
    test(`rejected values: exact message, text kept, no API call`, async ({ browser }) => {
      const target = await createUser({ prefix: "adj-bad" });
      const admin = await apiAs("SUPER_ADMIN");
      const { page, context } = await pageIn(browser, { api: admin }, locale);
      const reqs = watchRequests(page, "POST", /\/admin\/wallet\/adjust$/);
      await page.goto("/admin/wallet/adjust");
      await pickUser(page, locale, target.email);
      const amount = page.getByLabel(tr(locale, "admin.walletAdjust.amount"));
      const submit = page.getByRole("button", { name: tr(locale, "admin.walletAdjust.submit") });
      await runInvalidValues({ cell: "admin-adjust", locale, profile: ADJUST, page, input: amount, submit, alert: page.locator("form p[role=alert]"), reqs });
      await amount.fill("");
      const n0 = reqs.count();
      await submit.click();
      expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
      expect(reqs.count()).toBe(n0);
      await context.close();
      expect((await walletOf(target)).availableCents).toBe(0n);
    });

    test(`accepted values: request, DB cents, wallet delta (credit and debit)`, async ({ browser }) => {
      const target = await createUser({ prefix: "adj-ok" });
      await adjustWallet(target.id, "1000000.00", "e2e fund");
      await adjustWallet(target.id, "1000000.00", "e2e fund (2/2): the -1000000 debit needs the balance");
      const admin = await apiAs("SUPER_ADMIN");
      const { page, context } = await pageIn(browser, { api: admin }, locale);
      await page.goto("/admin/wallet/adjust");
      await pickUser(page, locale, target.email);
      const amount = page.getByLabel(tr(locale, "admin.walletAdjust.amount"));
      const rows: ResultRow[] = [];
      for (const v of VALUES) {
        const exp = expectMoney(v, locale, ADJUST);
        if (!exp.ok) continue;
        const raw = rawFor(v, locale);
        const w0 = (await walletOf(target)).availableCents;
        await amount.fill(raw);
        const resp = page.waitForResponse((r) => /\/admin\/wallet\/adjust$/.test(r.url()) && r.request().method() === "POST");
        await page.getByRole("button", { name: tr(locale, "admin.walletAdjust.submit") }).click();
        const r = await resp;
        const body = JSON.parse(r.request().postData() ?? "{}");
        const w1 = (await walletOf(target)).availableCents;
        const tx = await sql("select direction, amount::text a from wallet_transactions where user_id=$1 order by created_at desc, id desc limit 1", [target.id]);
        const c = centsOf(exp.canonical);
        const actual = `status=${st(r.status())} amount=${body.amount} key=${!!r.request().headers()["idempotency-key"]} delta=${w1 - w0} tx=${tx[0]?.direction}:${tx[0] ? centsOf(tx[0].a) : "none"}`;
        row(rows, v.id, raw, `status=2xx amount=${exp.value} key=true delta=${c} tx=${c < 0n ? "OUT" : "IN"}:${c < 0n ? -c : c}`, actual);
        await expect(amount).toHaveValue(""); // cleared after success
      }
      saveResults("admin-adjust/valid", locale, rows);
      await context.close();
      void centsToDecimal;
    });
  });
}
