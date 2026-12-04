import type { ManualOrderDateCheck } from "@/lib/api/orders";
import { wallClockGmt8 } from "@/lib/i18n/gmt8-calendar";

/** Today in Asia/Taipei as YYYY-MM-DD (the calendar the completion date is read in). */
export function todayTaipei(now = new Date()): string {
  const { y, m, day } = wallClockGmt8(now);
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The sentences the confirm popup shows before saving; none = save without asking. */
export function manualDateWarnings(
  check: ManualOrderDateCheck,
  t: (key: string, vars?: Record<string, string>) => string,
): string[] {
  const out: string[] = [];
  if (check.isFuture) out.push(t("admin.manualOrder.warnFuture", { date: check.completionDate }));
  if (check.closedTeamMonth) out.push(t("admin.manualOrder.warnTeam", { period: check.closedTeamMonth }));
  if (check.closedGlobalQuarter) out.push(t("admin.manualOrder.warnGlobal", { period: check.closedGlobalQuarter }));
  if (check.lockedDividendQuarter) {
    out.push(t("admin.manualOrder.warnDividend", { period: check.lockedDividendQuarter }));
  }
  return out;
}
