import { describe, expect, it } from "vitest";
import { formatMoneyDisplay, formatMoneyExact, formatMoneyForCurrency, truncWhole } from "./convert";

// MQ-07: money is shown as a whole number in every currency; the fraction is cut toward zero, never rounded.
const twd = (n: number) => formatMoneyForCurrency(n, "TWD", "en-US");

describe("formatMoneyForCurrency TWD", () => {
  it.each([
    [99.95, "NT$99"],
    [2350.5, "NT$2,350"],
    [2350, "NT$2,350"],
    [0, "NT$0"],
    [9999999999.99, "NT$9,999,999,999"],
    [-70, "-NT$70"],
    [-2350.5, "-NT$2,350"],
  ])("%s -> %s", (n, want) => {
    expect(twd(n)).toBe(want);
  });

  it("renders in vi and zh-TW with the locale separators", () => {
    expect(formatMoneyForCurrency(2350.5, "TWD", "vi-VN")).toBe("2.350\u00a0NT$");
    expect(formatMoneyForCurrency(2350.5, "TWD", "zh-TW")).toBe("NT$2,350"); // UI-12: never a bare "$"
    expect(formatMoneyForCurrency(-70, "TWD", "zh-TW")).toBe("-NT$70");
    expect(formatMoneyForCurrency(70, "USD", "zh-TW")).toBe("US$70");
  });

  it("formatMoneyDisplay cuts a converted amount", () => {
    expect(formatMoneyDisplay(2355.5, "TWD", {}, "en-US")).toBe("NT$2,355");
    expect(formatMoneyDisplay(100, "MYR", { MYR: 0.12345 }, "en-US")).toBe("MYR\u00a012");
  });
});

describe("formatMoneyForCurrency every currency is whole", () => {
  it("VND / USD / MYR / SGD", () => {
    expect(formatMoneyForCurrency(12345.6, "VND", "en-US")).toBe("₫12,345");
    expect(formatMoneyForCurrency(12.5, "USD", "en-US")).toBe("$12");
    expect(formatMoneyForCurrency(123.45, "MYR", "en-US")).toBe("MYR\u00a0123");
    expect(formatMoneyForCurrency(0.5, "SGD", "en-US")).toBe("SGD\u00a00");
  });
});

describe("truncWhole", () => {
  it("is not fooled by binary noise and never returns -0 or NaN", () => {
    expect(truncWhole(100 * 0.29)).toBe(29); // 28.999999999999996
    expect(truncWhole(99.999999)).toBe(99);
    expect(Object.is(truncWhole(-0.4), 0)).toBe(true);
    expect(truncWhole(Number.NaN)).toBe(0);
    expect(truncWhole(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("formatMoneyExact (rate of one point, report remainders)", () => {
  it("keeps a real fraction and drops .00", () => {
    expect(formatMoneyExact(31.25)).toBe("NT$31.25");
    expect(formatMoneyExact("1428.57")).toBe("NT$1,428.57");
    expect(formatMoneyExact("100.00")).toBe("NT$100");
    expect(formatMoneyExact("abc")).toBe("NT$0");
  });
});

describe("the other TWD formatters follow the same rule", () => {
  it("formatMoney / formatMoneyLocale / formatPrice / formatDisplayMoney", async () => {
    const { formatMoney } = await import("@/lib/api/utils");
    const { formatMoneyLocale } = await import("@/lib/i18n/locale-format");
    const { formatPrice } = await import("@/lib/data/products");
    const { formatDisplayMoney } = await import("@/lib/points");
    expect(formatMoney("2350.50")).toBe("NT$2,350");
    expect(formatMoney("abc")).toBe("NT$0");
    expect(formatMoneyLocale(2350.5, "vi")).toBe("2.350\u00a0NT$");
    expect(formatPrice(2350.5)).toBe("NT$2,350");
    expect(formatDisplayMoney("2355.50", "TWD")).toBe("NT$2,355");
  });
});
