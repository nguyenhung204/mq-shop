import { formatMoney, formatPoints } from "@/lib/api/utils";
import type { CommissionRow } from "@/lib/api/mlm";
import type { TransferPreviewResult } from "@/lib/api/wallet";

/**
 * Commission row amounts (M2): credited POINTS are the main figure, the TWD
 * ledger `payoutAmount` is secondary. `points == null` (legacy rows) -> "—".
 *
 * After a refund the API returns two kinds of row: the clawback line
 * (`meta.reversal`, shown with a minus) and the original line, which keeps the
 * points first credited; what was taken from it is in `meta.refund` (in cents).
 */
export function commissionAmounts(
  row: { points?: number | null; payoutAmount: string; meta?: CommissionRow["meta"] },
  pointUnit: string,
): { main: string; twd: string; reversal: boolean; clawed: { taken: string; left: string } | null } {
  const reversal = row.meta?.reversal === true;
  const sign = reversal ? "−" : "";
  const taken = Object.values(row.meta?.refund?.byOrder ?? {}).reduce((sum, o) => sum + (o.debitedPts ?? 0), 0) / 100;
  return {
    main: row.points == null ? "—" : sign + formatPoints(row.points, pointUnit),
    twd: sign + formatMoney(row.payoutAmount),
    reversal,
    clawed:
      !reversal && row.points != null && taken > 0
        ? { taken: formatPoints(taken, pointUnit), left: formatPoints(row.points - taken, pointUnit) }
        : null,
  };
}

/** P2P preview recipient (N9): API only returns masked values. */
export function transferPreviewLabel(preview: TransferPreviewResult): {
  primary: string;
  secondary: string | null;
} {
  return preview.maskedName
    ? { primary: preview.maskedName, secondary: preview.maskedEmail }
    : { primary: preview.maskedEmail, secondary: null };
}

/** MQ-04: a clawback can leave a wallet below zero; the API sends it as "-70.00". */
export function isNegativeBalance(value: string | null | undefined): boolean {
  return Number(value) < 0;
}

/** MQ-05 / MQ-06: members send and withdraw points in steps of 1000. */
export const WALLET_STEP = 1000;

export function isWalletStep(amount: string | number): boolean {
  return Number(amount) % WALLET_STEP === 0;
}

/** The largest amount that can be sent from `available`; 0 when it is below one step. */
export function maxTransferAmount(available: number): number {
  return available > 0 ? Math.floor(available / WALLET_STEP) * WALLET_STEP : 0;
}
