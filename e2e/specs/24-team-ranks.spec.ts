import { test, expect } from "@playwright/test";
import { apiAs, ok } from "../support/api";
import { sql } from "../support/db";
import { createUser } from "../support/factory";
import { LOCALES, pageIn, tr } from "../support/money-inputs";

/**
 * MQ-09: the monthly commission report lists the ranks the TEAM settlement used, not the members' current ranks.
 * The stored snapshot is written by SQL for a month long past (running the real monthly job would settle a global batch);
 * the job itself (freeze, retry, no recalculation) is covered by monthly-rank-freeze.db.spec in the backend.
 */
const MONTH = "2001-03";

test("TEAM report: the rank used at settlement stays after the member's rank changes (en / vi / zh-TW)", async ({ browser }) => {
  const name = `Rank Used ${Date.now()}`;
  const member = await createUser({ prefix: "rank-used", fullName: name });
  await sql(
    `insert into monthly_volume_snapshots (user_id, year_month, personal_pv, downline_pv, mlm_rank, computed_at)
     values ($1, $2, 1000, 0, 5, now())`,
    [member.id, MONTH],
  );
  await sql("update users set mlm_rank = 3 where id = $1", [member.id]); // demoted after the settlement
  const admin = await apiAs("SUPER_ADMIN");
  const report = await ok(await admin.get(`admin/mlm/commissions/report?yearMonth=${MONTH}`));
  const used = (report.team.ranksUsed as Array<{ userId: string; mlmRank: number; rankName: string }>).find((r) => r.userId === member.id)!;
  expect(used.mlmRank).toBe(5);

  for (const locale of LOCALES) {
    const { page, context } = await pageIn(browser, { api: admin }, locale);
    await page.goto("/admin/mlm/commissions/report");
    await page.locator("#ym-input").fill(MONTH);
    await page.getByRole("button", { name: tr(locale, "admin.mlm.commissionReport.load") }).click();
    await page.locator("button.mq-admin-panel").filter({ hasText: tr(locale, "admin.mlm.commissionReport.team") }).first().click();
    const list = page.getByTestId("team-ranks-used");
    await list.getByText(tr(locale, "admin.mlm.commissionReport.teamRanksUsedTitle")).click();
    await expect(list.getByRole("columnheader", { name: tr(locale, "admin.mlm.commissionReport.colRankAtSettlement") })).toBeVisible();
    await expect(list.getByRole("row").filter({ hasText: name })).toContainText(used.rankName);
    await context.close();
  }
  await sql("delete from monthly_volume_snapshots where year_month = $1", [MONTH]);
});
