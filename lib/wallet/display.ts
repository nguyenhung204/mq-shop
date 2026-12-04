import { formatMoney, formatPoints } from "@/lib/api/utils";
import type { TransferPreviewResult } from "@/lib/api/wallet";

/**
 * Commission row amounts (M2): credited POINTS are the main figure, the TWD
 * ledger `payoutAmount` is secondary. `points == null` (legacy rows) -> "—".
 */
export function commissionAmounts(
  row: { points?: number | null; payoutAmount: string },
  pointUnit: string,
): { main: string; twd: string } {
  return {
    main: row.points == null ? "—" : formatPoints(row.points, pointUnit),
    twd: formatMoney(row.payoutAmount),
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
