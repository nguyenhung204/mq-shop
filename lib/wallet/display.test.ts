import { describe, expect, it } from "vitest";
import { commissionAmounts, isWalletStep, maxTransferAmount, transferPreviewLabel } from "./display";

describe("commissionAmounts (M2)", () => {
  it("shows credited points as main and TWD as secondary, not TWD as points", () => {
    const r = commissionAmounts({ points: 31.5, payoutAmount: "1000.00" }, "pts");
    expect(r.main).toBe("31 pts");
    expect(r.twd).toContain("1,000");
    expect(r.main).not.toContain("1,000");
  });
  it("null/undefined points (legacy) -> em dash, still shows TWD", () => {
    expect(commissionAmounts({ points: null, payoutAmount: "50" }, "pts").main).toBe("—");
    expect(commissionAmounts({ payoutAmount: "50" }, "pts").main).toBe("—");
    expect(commissionAmounts({ points: null, payoutAmount: "50" }, "pts").twd).toContain("50");
  });
  it("0 points is a real value, not legacy", () => {
    expect(commissionAmounts({ points: 0, payoutAmount: "0.01" }, "pts").main).toBe("0 pts");
  });
});

describe("transferPreviewLabel (N9)", () => {
  const base = { userId: null, inNetwork: false };
  it("prefers masked name and keeps masked email as secondary", () => {
    expect(transferPreviewLabel({ ...base, maskedName: "N**n", maskedEmail: "a***@x.com" })).toEqual({
      primary: "N**n",
      secondary: "a***@x.com",
    });
  });
  it("falls back to masked email, never the user id", () => {
    const r = transferPreviewLabel({ userId: "u-1", inNetwork: true, maskedName: null, maskedEmail: "a***@x.com" });
    expect(r).toEqual({ primary: "a***@x.com", secondary: null });
  });
});

describe("MQ-06 transfer steps of 1000", () => {
  it("accepts only multiples of 1000", () => {
    for (const ok of ["1000", "3000", 6000, "13000"]) expect(isWalletStep(ok)).toBe(true);
    for (const bad of ["1", "999", "1500", 2500, "13001"]) expect(isWalletStep(bad)).toBe(false);
  });
  it("max amount is the balance cut down to a step; nothing below 1000 or when negative", () => {
    expect(maxTransferAmount(13999)).toBe(13000);
    expect(maxTransferAmount(1000)).toBe(1000);
    expect(maxTransferAmount(999)).toBe(0);
    expect(maxTransferAmount(-5000)).toBe(0);
  });
});

describe("commissionAmounts after a refund", () => {
  it("a clawback line is shown with a minus sign", () => {
    const r = commissionAmounts({ points: 133, payoutAmount: "133.00", meta: { reversal: true } }, "pts");
    expect([r.reversal, r.main, r.twd.startsWith("−"), r.clawed]).toEqual([true, "−133 pts", true, null]);
  });
  it("the original line says what was taken back (all orders) and what is left", () => {
    const r = commissionAmounts(
      { points: 247, payoutAmount: "74.00", meta: { refund: { byOrder: { a: { debitedPts: 13300 }, b: { debitedPts: 4000 } } } } },
      "pts",
    );
    expect([r.reversal, r.main, r.clawed]).toEqual([false, "247 pts", { taken: "173 pts", left: "74 pts" }]);
  });
  it("a line nothing was taken from is unchanged", () => {
    const r = commissionAmounts({ points: 247, payoutAmount: "247.00", meta: {} }, "pts");
    expect([r.reversal, r.main, r.clawed]).toEqual([false, "247 pts", null]);
  });
});
