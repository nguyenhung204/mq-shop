import type { MyDividendEstimate } from "@/lib/api/dividend-settlements";
import { formatDateTimeGmt8 } from "@/lib/i18n/gmt8-calendar";
import { cutFraction, formatCentsDisplay, formatWholeDisplay } from "@/lib/money";

const CURRENCY = "TWD";

export type MyEstimateView = {
  /** "settled" = a credited line exists; "final" = quarter locked, not credited yet; "estimate" = the quarter is still open */
  state: "settled" | "final" | "estimate";
  slots: number;
  expiry: string | null;
  expiredEarly: boolean;
  /** share with the orders that are eligible today */
  now: string;
  credited: { amount: string; points: string; done: boolean } | null;
  /** MQ-10: slots valid now, mine and my sub-accounts' */
  active: { slots: number; expiry: string | null };
  subAccounts: { total: number; rows: Array<{ id: string; name: string; slots: number; expiry: string | null }> };
};

/** Format only: every number comes from the server, whole NTD for the share and integer cents for the credited line. */
export function buildMyEstimateView(e: MyDividendEstimate, locale = "en-US"): MyEstimateView {
  const state: MyEstimateView["state"] = e.settlement ? "settled" : e.locked ? "final" : "estimate";
  const date = (iso: string | null) => (iso ? formatDateTimeGmt8(iso, locale) : null);
  return {
    active: { slots: e.active.slots, expiry: date(e.active.expiresAt) },
    subAccounts: {
      total: e.subAccounts.slots,
      rows: e.subAccounts.items.map((i) => ({ id: i.userId, name: i.fullName || i.email, slots: i.slots, expiry: date(i.expiresAt) })),
    },
    state,
    slots: e.slots,
    expiry: e.expiresAt ? formatDateTimeGmt8(e.expiresAt, locale) : null,
    expiredEarly: e.expiredBeforeQuarterEnd,
    now: formatWholeDisplay(e.estimate.currentNtd, locale, CURRENCY),
    credited: e.settlement
      ? { amount: formatCentsDisplay(e.settlement.amountTwdCents, locale, CURRENCY), points: cutFraction(e.settlement.points), done: e.settlement.status === "CREDITED" }
      : null,
  };
}
