import { describe, expect, it } from "vitest";
import { cutFraction, getMoneyInputErrorMessage, parseLocaleMoneyInput, stripZeroFraction } from "./money";
import { evaluateCurrencyInput, getCurrencyDecimals } from "./ui/currency";

describe("MQ-07 whole money and points", () => {
  it("a money field blocks a fraction with the whole-number message; a rate field keeps decimals", () => {
    const decimals = getCurrencyDecimals("TWD");
    const typed = evaluateCurrencyInput("2350.5", { locale: "en-US", decimals });
    expect(typed.value).toBeNull();
    expect(typed.error).toBe("TOO_MANY_DECIMALS");
    expect(getMoneyInputErrorMessage("TOO_MANY_DECIMALS", (k) => k, { maxDecimals: decimals })).toBe("moneyInput.wholeOnly");
    expect(parseLocaleMoneyInput("31.25", { locale: "en-US", maxDecimals: 8 })).toMatchObject({ ok: true, value: 31.25 });
  });
  it("cuts or tidies API text without touching anything else", () => {
    expect(cutFraction("2350.50")).toBe("2350");
    expect(cutFraction("abc 1.5")).toBe("abc 1.5");
    expect(stripZeroFraction("10.00")).toBe("10");
    expect(stripZeroFraction("12.50")).toBe("12.50");
  });
});
