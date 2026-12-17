export type DisplayCurrency = "TWD" | "MYR" | "VND" | "SGD" | "USD";

export const DISPLAY_CURRENCIES: DisplayCurrency[] = [
  "TWD",
  "MYR",
  "VND",
  "SGD",
  "USD",
];

export function convertFromTwd(
  amountTwd: number,
  currency: string,
  rates: Record<string, number>,
): number {
  if (!Number.isFinite(amountTwd)) return 0;
  if (currency === "TWD") return amountTwd;
  const rate = rates[currency];
  if (rate == null || !Number.isFinite(rate)) return amountTwd;
  return amountTwd * rate;
}

export function convertToTwd(
  amountInCurrency: number,
  currency: string,
  rates: Record<string, number>,
): number {
  if (!Number.isFinite(amountInCurrency)) return 0;
  if (currency === "TWD") return amountInCurrency;
  const rate = rates[currency];
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return amountInCurrency;
  return amountInCurrency / rate;
}

/** MQ-07: money and points are whole numbers in every currency (rates and percentages are not money). */
export const getFxDecimals: (currency: string) => number = () => 0;

/** MQ-07: cut the fraction toward zero (never round). toPrecision drops binary noise (28.999999999999996 -> 29). */
export function truncWhole(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.trunc(Number(n.toPrecision(15))) || 0;
}

/** UI-12: Intl writes TWD as a bare "$" in zh-TW, which reads as USD. The site shows NT$ in every language. */
export const currencySymbol = (intlSymbol: string, currency: string): string =>
  currency === "TWD" ? "NT$" : intlSymbol;

function formatCurrency(n: number, currency: string, locale: string, minDecimals: number, maxDecimals: number): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: minDecimals,
      maximumFractionDigits: maxDecimals,
    })
      .formatToParts(n)
      .map((p) => (p.type === "currency" ? currencySymbol(p.value, currency) : p.value))
      .join("");
  } catch {
    return `${currency} ${n.toFixed(maxDecimals)}`;
  }
}

export function formatMoneyForCurrency(
  amount: number,
  currency: string,
  locale = "en-US",
): string {
  return formatCurrency(truncWhole(amount), currency, locale, 0, 0);
}

/**
 * Keeps a real fraction (2 places), none when whole. Only for values that must not be cut: the value of one
 * point (a rate) and report figures whose remainder makes the totals add up.
 */
export function formatMoneyExact(
  amount: number | string,
  currency = "TWD",
  locale = "en-US",
): string {
  const n = Number.isFinite(Number(amount)) ? Number(Number(amount).toFixed(2)) : 0;
  const decimals = Number.isInteger(n) || currency === "VND" ? 0 : 2;
  return formatCurrency(n, currency, locale, decimals, decimals);
}

export function formatMoneyDisplay(
  amountTwd: number,
  currency: string,
  rates: Record<string, number>,
  locale = "en-US",
): string {
  const converted = convertFromTwd(amountTwd, currency, rates);
  return formatMoneyForCurrency(converted, currency, locale);
}
