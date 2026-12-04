"use client";

import type { UserPayoutRequest } from "@/lib/api/wallet";
import { formatPoints } from "@/lib/api/utils";
import { formatDisplayMoney, FX_BASE_CURRENCY } from "@/lib/points";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useLanguage } from "@/components/providers/LanguageProvider";

/** Asks before a withdrawal is marked as sent: the frozen points are deducted and it cannot be undone. */
export function AdminConfirmPayoutDialog({
  payout,
  busy,
  onClose,
  onConfirm,
}: {
  payout: UserPayoutRequest | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (id: string) => Promise<unknown>;
}) {
  const { t } = useLanguage();
  if (!payout) return null;

  const points = formatPoints(payout.amount, t("common.pointUnit"));
  return (
    <ConfirmDialog
      open
      tone="warn"
      busy={busy}
      title={t("admin.walletPayouts.processConfirmTitle")}
      description={t("admin.walletPayouts.processConfirmBody", {
        money: payout.fiatAmount
          ? formatDisplayMoney(payout.fiatAmount, FX_BASE_CURRENCY)
          : points,
        bank: payout.bankInfo?.bankName ?? "—",
        account: payout.bankInfo?.accountNumber ?? "—",
        name: payout.bankInfo?.accountName ?? "—",
        points,
      })}
      confirmLabel={t("admin.walletPayouts.process")}
      onClose={onClose}
      onConfirm={async () => {
        await onConfirm(payout.id);
        onClose();
      }}
    />
  );
}
