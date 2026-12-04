import { describe, expect, it } from "vitest";
import { canAdminForcePaid, canSellerReviewPayment } from "@/lib/api/orders";
import { manualDateWarnings, todayTaipei } from "@/lib/orders/manual-order";
import { isAwaitingUnpaidProof } from "@/lib/orders/unpaid-proof-deadline";

const clean = {
  completionDate: "2026-08-03",
  eligibleDate: "2026-08-10",
  isFuture: false,
  closedTeamMonth: null,
  closedGlobalQuarter: null,
  lockedDividendQuarter: null,
};
const t = (key: string, vars?: Record<string, string>) => `${key}|${vars?.date ?? vars?.period}`;

describe("manual order (MQ-01)", () => {
  it("asks nothing for an open past date, one sentence per problem otherwise", () => {
    expect(manualDateWarnings(clean, t)).toEqual([]);
    expect(manualDateWarnings({ ...clean, isFuture: true }, t)).toEqual(["admin.manualOrder.warnFuture|2026-08-03"]);
    expect(
      manualDateWarnings({ ...clean, closedTeamMonth: "2026-08", closedGlobalQuarter: "2026Q3", lockedDividendQuarter: "2026Q3" }, t),
    ).toEqual(["admin.manualOrder.warnTeam|2026-08", "admin.manualOrder.warnGlobal|2026Q3", "admin.manualOrder.warnDividend|2026Q3"]);
  });

  it("reads today in Taipei", () => {
    expect(todayTaipei(new Date("2026-12-03T16:00:00.000Z"))).toBe("2026-12-04");
    expect(todayTaipei(new Date("2026-12-03T15:59:00.000Z"))).toBe("2026-12-03");
  });

  it("a manual order is confirmed without a bill and never counts down to cancellation", () => {
    const order = { status: "PENDING" as const, paymentMethod: "OFF_PLATFORM" as const, paymentProofUrl: null };
    expect(canSellerReviewPayment(order)).toBe(false);
    expect(canSellerReviewPayment({ ...order, manual: true })).toBe(true);
    expect(canAdminForcePaid({ ...order, manual: true })).toBe(true);
    expect(canSellerReviewPayment({ ...order, status: "PAID", manual: true })).toBe(false);
    expect(isAwaitingUnpaidProof(order)).toBe(true);
    expect(isAwaitingUnpaidProof({ ...order, manual: true })).toBe(false);
  });
});
