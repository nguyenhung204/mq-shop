"use client";

import { useCallback, useMemo } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useRegion } from "@/components/providers/RegionProvider";
import { useFxRates } from "@/lib/fx/useFxRates";
import { useActiveFinanceConfig } from "@/lib/queries/finance";
import { useWallet } from "@/lib/queries/wallet";
import {
  convertPointsToDisplay,
  convertPointsToTwd,
  convertTwdToDisplay,
  FX_BASE_CURRENCY,
  formatDisplayMoney,
  formatPointUsdValue,
  resolvePointUsdValue,
} from "@/lib/points";
import { formatMoneyExact, truncWhole } from "@/lib/fx/convert";

/** Region currency + FX helpers for PTS value notes and withdraw estimates. */
export function usePointsDisplayFx() {
  const { hasRole } = useAuth();
  const { currentRegion } = useRegion();
  const { rates, isRatesReady } = useFxRates();
  const canReadFeeConfig = hasRole("SUPER_ADMIN") || hasRole("ACCOUNTANT");
  const { data: activeConfig } = useActiveFinanceConfig({
    enabled: canReadFeeConfig,
  });
  const { data: wallet } = useWallet();
  const pointUsdValue = resolvePointUsdValue(
    activeConfig?.pointUsdValue ?? wallet?.pointUsdValue,
  );

  const displayCurrency = (
    currentRegion?.currency || FX_BASE_CURRENCY
  ).toUpperCase();
  const rateTwdToUsd = rates?.USD;

  const onePointDisplay = useMemo(() => {
    if (!(typeof rateTwdToUsd === "number" && rateTwdToUsd > 0)) return null;
    return convertPointsToDisplay(
      1,
      rateTwdToUsd,
      displayCurrency,
      rates,
      2,
      pointUsdValue,
    );
  }, [rateTwdToUsd, displayCurrency, rates, pointUsdValue]);

  const onePointTwd = useMemo(() => {
    if (!(typeof rateTwdToUsd === "number" && rateTwdToUsd > 0)) return null;
    return convertPointsToTwd(1, rateTwdToUsd, 2, pointUsdValue);
  }, [rateTwdToUsd, pointUsdValue]);

  const estimateWithdraw = useCallback(
    (points: number): { twd: number | null; display: number | null } => {
      if (
        !Number.isFinite(points) ||
        points <= 0 ||
        !(typeof rateTwdToUsd === "number" && rateTwdToUsd > 0)
      ) {
        return { twd: null, display: null };
      }
      // MQ-07: same as the server payout: whole TWD, cut not rounded
      const twd = truncWhole(convertPointsToTwd(points, rateTwdToUsd, 8, pointUsdValue));
      const display = truncWhole(convertTwdToDisplay(twd, displayCurrency, rates, 8));
      return { twd, display };
    },
    [rateTwdToUsd, displayCurrency, rates, pointUsdValue],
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
    rateTwdToUsd,
    rates,
    isRatesReady,
    onePointDisplay,
    onePointTwd,
    pointUsdLabel: formatPointUsdValue(pointUsdValue),
    isRegionTwd: displayCurrency === FX_BASE_CURRENCY,
    estimateWithdraw,
    formatRegion,
    formatTwd,
    formatRate,
    formatTwdAsRegion,
  };
}
