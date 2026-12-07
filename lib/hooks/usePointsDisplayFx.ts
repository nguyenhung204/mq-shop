"use client";

import { useCallback, useMemo } from "react";
import { useRegion } from "@/components/providers/RegionProvider";
import { useFxRates } from "@/lib/fx/useFxRates";
import {
  convertTwdToDisplay,
  FX_BASE_CURRENCY,
  formatDisplayMoney,
} from "@/lib/points";
import { formatMoneyExact, truncWhole } from "@/lib/fx/convert";

/** Region currency + FX helpers for PTS value notes and withdraw estimates. */
export function usePointsDisplayFx() {
  const { currentRegion } = useRegion();
  const { rates, isRatesReady } = useFxRates();
  const displayCurrency = (
    currentRegion?.currency || FX_BASE_CURRENCY
  ).toUpperCase();

  /** What one point (1 TWD) is worth in the shopper's currency; null while the rates are not known. */
  const onePointDisplay = useMemo(() => {
    if (!(Number(rates?.[displayCurrency]) > 0)) return null;
    return convertTwdToDisplay(1, displayCurrency, rates, 8);
  }, [displayCurrency, rates]);

  const estimateWithdraw = useCallback(
    (points: number): { twd: number | null; display: number | null } => {
      if (!Number.isFinite(points) || points <= 0) return { twd: null, display: null };
      // MQ-07: whole TWD, cut not rounded
      const twd = truncWhole(points);
      const display = truncWhole(convertTwdToDisplay(twd, displayCurrency, rates, 8));
      return { twd, display };
    },
    [displayCurrency, rates],
  );

  const formatRegion = useCallback(
    (amount: number | null | undefined): string | null => {
      if (amount == null) return null;
      return formatDisplayMoney(amount, displayCurrency);
    },
    [displayCurrency],
  );

  const formatTwd = useCallback(
    (amount: number | string | null | undefined): string | null => {
      if (amount == null || amount === "") return null;
      return formatDisplayMoney(amount, FX_BASE_CURRENCY);
    },
    [],
  );

  /** The value of one point is a rate: it keeps its decimals. */
  const formatRate = useCallback(
    (amount: number, currency: string = displayCurrency): string =>
      formatMoneyExact(amount, currency),
    [displayCurrency],
  );

  const formatTwdAsRegion = useCallback(
    (amountTwd: number | string | null | undefined): string | null => {
      if (amountTwd == null || amountTwd === "") return null;
      const n = typeof amountTwd === "string" ? Number(amountTwd) : amountTwd;
      if (!Number.isFinite(n)) return null;
      return formatDisplayMoney(
        convertTwdToDisplay(n, displayCurrency, rates),
        displayCurrency,
      );
    },
    [displayCurrency, rates],
  );

  return {
    displayCurrency,
    rates,
    isRatesReady,
    onePointDisplay,
    isRegionTwd: displayCurrency === FX_BASE_CURRENCY,
    estimateWithdraw,
    formatRegion,
    formatTwd,
    formatRate,
    formatTwdAsRegion,
  };
}
