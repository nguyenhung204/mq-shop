import { test, expect, type Route } from "@playwright/test";
import { apiAs } from "../support/api";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/**
 * A quarter without a rank snapshot is paid on today's ranks only after the Super Admin confirms.
 * The overview and the run are mocked: a real run would pay GLOBAL across the shared database
 * (the backend side is covered by the run-quarterly and authz-audit specs).
 */
const KEY = "2026Q3";
const cors = { "access-control-allow-origin": "http://localhost:3000", "access-control-allow-credentials": "true" };
const reply = (route: Route, status: number, json: unknown) => route.fulfill({ status, headers: cors, json });

for (const locale of LOCALES) {
  test(`quarterly GLOBAL [${locale}]: a missing rank snapshot asks first; only the confirmation sends acceptCurrentRanks`, async ({ browser }) => {
    const { page, context } = await pageIn(browser, { api: await apiAs("SUPER_ADMIN") }, locale);
    await page.route(/\/mlm\/commissions\/quarterly-overview/, (route) =>
      reply(route, 200, {
        statusCode: 200,
        data: {
          quarters: [{ periodKey: KEY, deliveredOrderCount: 1, gmv: "1000.00", credited: { globalCount: 0, globalPayoutTotal: "0.00" }, suggestedAction: "RUN", skippedReason: null, fxAsOf: null, rankSnapshot: null }],
        },
      }),
    );
    const bodies: Array<{ periodKey?: string; acceptCurrentRanks?: boolean }> = [];
    await page.route(/\/mlm\/commissions\/run-quarterly/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const body = route.request().postDataJSON();
      bodies.push(body);
      return body.acceptCurrentRanks
        ? reply(route, 200, { statusCode: 200, data: { periodKey: KEY, timezone: "GMT+8", periodStart: "2026-06-30T16:00:00.000Z", periodEnd: "2026-09-30T16:00:00.000Z", status: "COMPLETED" } })
        : reply(route, 409, { statusCode: 409, message: "No rank snapshot", data: { code: "GLOBAL_RANK_SNAPSHOT_MISSING" } });
    });

    await page.goto("/admin/mlm");
    const run = page.getByRole("button", { name: tr(locale, "admin.mlm.runQuarterly"), exact: true });
    const dialog = page.getByRole("alertdialog", { name: tr(locale, "admin.mlm.lateRanks.title", { periodKey: KEY }) });

    await run.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: tr(locale, "confirm.dismiss"), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(bodies).toEqual([{ periodKey: KEY }]);

    await run.click();
    await dialog.getByRole("button", { name: tr(locale, "admin.mlm.lateRanks.confirm"), exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(bodies.at(-1)).toEqual({ periodKey: KEY, acceptCurrentRanks: true });
    expect(bodies.filter((b) => b.acceptCurrentRanks)).toHaveLength(1);
    await context.close();
  });
}

test("ADMIN has no quarterly run button", async ({ browser }) => {
  const { page, context } = await pageIn(browser, { api: await apiAs("ADMIN") }, "en");
  await page.goto("/admin/mlm");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: tr("en", "admin.mlm.runQuarterly"), exact: true })).toHaveCount(0);
  await context.close();
});
