/** 1 point = 1 TWD. Display can convert that TWD amount into the shopper's region currency. */
export const FX_BASE_CURRENCY = "TWD";

import { formatMoneyForCurrency } from "@/lib/fx/convert";

/** Convert TWD ledger amount → display quote using FX map (TWD base). */
export function convertTwdToDisplay(
  amountTwd: number,
  displayCurrency: string,
  rates: Record<string, number> | null | undefined,
  decimalPlaces = 2,
): number {
  if (!(amountTwd > 0)) return 0;
  const currency = (displayCurrency || FX_BASE_CURRENCY).toUpperCase();
  if (currency === FX_BASE_CURRENCY) return roundMoney(amountTwd, decimalPlaces);
  const rate = rates?.[currency];
  if (!(typeof rate === "number" && rate > 0)) return roundMoney(amountTwd, decimalPlaces);
  return roundMoney(amountTwd * rate, decimalPlaces);
}

export function formatDisplayMoney(
  value: string | number | undefined | null,
  currency = FX_BASE_CURRENCY,
): string {
  const n = typeof value === "string" ? Number(value) : value ?? 0;
  return formatMoneyForCurrency(n, (currency || FX_BASE_CURRENCY).toUpperCase(), "en-US");
}

function roundMoney(n: number, decimalPlaces: number): number {
  const factor = 10 ** decimalPlaces;
  return Math.round(n * factor) / factor;
}
