import { describe, expect, it } from "vitest";
import { convertTwdToDisplay, formatDisplayMoney } from "./points";

describe("region display conversion", () => {
  const rates = { TWD: 1, USD: 0.031, VND: 800, MYR: 0.13, SGD: 0.04 };

  it("keeps TWD when display currency is TWD", () => {
    expect(convertTwdToDisplay(100, "TWD", rates)).toBe(100);
  });

  it("converts TWD → VND / MYR / SGD / USD via FX map", () => {
    expect(convertTwdToDisplay(32.26, "VND", rates)).toBe(
      Math.round(32.26 * 800 * 100) / 100,
    );
    expect(convertTwdToDisplay(32.26, "MYR", rates)).toBe(
      Math.round(32.26 * 0.13 * 100) / 100,
    );
    expect(convertTwdToDisplay(32.26, "SGD", rates)).toBe(
      Math.round(32.26 * 0.04 * 100) / 100,
    );
    expect(convertTwdToDisplay(32.26, "USD", rates)).toBe(
      Math.round(32.26 * 0.031 * 100) / 100,
    );
  });

  it("falls back to TWD amount when quote rate missing", () => {
    expect(convertTwdToDisplay(50, "EUR", { TWD: 1 })).toBe(50);
  });

  it("formats VND without fraction digits", () => {
    expect(formatDisplayMoney(25808, "VND")).toMatch(/25,?808/);
    expect(formatDisplayMoney(32.26, "TWD")).toBe("NT$32");
  });
});
