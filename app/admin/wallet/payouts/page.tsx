"use client";

import Link from "next/link";
import { useState } from "react";
import { Ban, Check, Play, ShieldCheck, X } from "lucide-react";
import type { PayoutRequestStatus, UserPayoutRequest } from "@/lib/api/wallet";
import { formatMoney, formatPoints } from "@/lib/api/utils";
import {
  useAdminWalletPayouts,
  useApproveWalletPayout,
  useProcessWalletPayout,
  useRejectWalletPayout,
  useResolveWalletPayout,
  useTransferFailedWalletPayout,
} from "@/lib/queries/wallet";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminActions, AdminIconButton } from "@/components/admin/AdminIconButton";
import { AdminReasonModal } from "@/components/admin/AdminReasonModal";
import { AdminConfirmPayoutDialog } from "@/components/admin/AdminConfirmPayoutDialog";
import { AdminResolvePayoutModal } from "@/components/admin/AdminResolvePayoutModal";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { AdminCardListSkeleton } from "@/components/ui/Skeleton";
import { getErrorMessage } from "@/lib/queries/utils";
import { LedgerTwdNote } from "@/components/finance/LedgerTwdNote";
import { canShowPayoutResolve } from "@/lib/auth/payout-access";

const STATUSES: Array<PayoutRequestStatus | ""> = [
  "",
  "PENDING",
  "APPROVED",
  "COMPLETED",
  "REJECTED",
  "PAY_FAILED",
  "PROCESSING",
  "PAID_UNRECONCILED",
];

function statusBadgeClass(status: PayoutRequestStatus): string {
  switch (status) {
    case "PENDING":
      return "mq-badge mq-badge-cyan";
    case "APPROVED":
    case "PROCESSING":
      return "mq-badge mq-badge-teal";
    case "COMPLETED":
      return "mq-badge mq-badge-muted";
    case "REJECTED":
    case "PAY_FAILED":
    case "PAID_UNRECONCILED":
      return "mq-badge mq-badge-pink";
    default:
      return "mq-badge mq-badge-muted";
  }
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function WalletPayoutsInner() {
  const { t } = useLanguage();
  const { user, canMutatePermission, canApprovePermission } = useAuth();
  const canApproveWallet = canApprovePermission("APPROVE_PAYOUT");
  const canProcess = canMutatePermission("PROCESS_PAYOUT");

  const [status, setStatus] = useState<PayoutRequestStatus | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [processTarget, setProcessTarget] = useState<UserPayoutRequest | null>(null);
  const [resolveTarget, setResolveTarget] = useState<{
    id: string;
    status: PayoutRequestStatus;
    gatewayRef?: string | null;
  } | null>(null);

  const { data, isLoading, isError, error, isFetching } = useAdminWalletPayouts({
    status: status || undefined,
    q: search.trim() || undefined,
    page,
    pageSize: 20,
  });
  const items = data?.items ?? [];
  const meta = data?.meta;

  const approve = useApproveWalletPayout();
  const reject = useRejectWalletPayout();
  const process = useProcessWalletPayout();
  const resolve = useResolveWalletPayout();
  const transferFailed = useTransferFailedWalletPayout();

  return (
    <>
      <AdminPageHeader
        title={t("admin.walletPayouts.title")}
        description={t("admin.walletPayouts.description")}
      />

      <LedgerTwdNote className="mb-2" />

      <div className="space-y-4">
        <p className="text-sm text-mq-text-muted">{t("admin.walletPayouts.hint")}</p>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-mq-text-muted text-xs">{t("admin.common.filterStatus")}</span>
            <select
              className="mq-input !w-[11rem] max-w-full"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as PayoutRequestStatus | "");
                setPage(1);
              }}
            >
              <option value="">{t("admin.common.allStatuses")}</option>
              {STATUSES.filter(Boolean).map((s) => (
                <option key={s} value={s}>
                  {t(`wallet.payoutStatus.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-mq-text-muted text-xs">{t("admin.walletPayouts.search")}</span>
            <input
              className="mq-input min-w-[14rem]"
              value={search}
              placeholder={t("admin.walletPayouts.searchPlaceholder")}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        {isError ? (
          <div className="mq-alert mq-alert-error">
            {getErrorMessage(error, t("admin.common.failed"))}
          </div>
        ) : null}

        {(isLoading || isFetching) && items.length === 0 ? (
          <AdminCardListSkeleton count={5} />
        ) : null}

        {!isLoading && items.length === 0 && !isError ? (
          <p className="text-sm text-mq-text-muted py-6 text-center">
            {t("admin.walletPayouts.empty")}
          </p>
        ) : null}

        {items.map((row) => (
          <div
            key={row.id}
            className="mq-card p-4 flex flex-wrap justify-between gap-3 text-sm"
          >
            <Link
              href={`/admin/wallet/payouts/${row.id}`}
              className="space-y-1 min-w-0 flex-1 hover:opacity-90"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className={statusBadgeClass(row.status)}>
                  {t(`wallet.payoutStatus.${row.status}`)}
                </span>
                <span className="tabular-nums font-medium">{formatPoints(row.amount, t("common.pointUnit"))}</span>
                {row.fiatAmount ? (
                  <span className="text-xs text-mq-text-muted">
                    {t("wallet.fiatApprox", {
                      amount: formatMoney(row.fiatAmount),
                    })}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-mq-text-muted">{formatWhen(row.createdAt)}</p>
              {row.bankInfo ? (
                <p className="text-xs text-mq-text-muted">
                  {row.bankInfo.bankName} · {row.bankInfo.accountNumber} ·{" "}
                  {row.bankInfo.accountName}
                </p>
              ) : null}
              {(row.status === "PENDING" || row.status === "APPROVED") && row.walletBalance?.startsWith("-") ? (
                <p className="mq-alert mq-alert-error">
                  {t("admin.walletPayouts.negativeWallet", { balance: formatPoints(row.walletBalance, t("common.pointUnit")) })}
                </p>
              ) : null}
              {row.rejectionReason ? (
                <p className="text-xs text-mq-text-muted">
                  {t("admin.common.reason")}: {row.rejectionReason}
                </p>
              ) : null}
              <p className="text-xs text-mq-accent mt-1">{t("admin.walletPayouts.viewDetail")}</p>
            </Link>
            <AdminActions>
              {row.status === "PENDING" && canApproveWallet ? (
                <>
                  <AdminIconButton
                    label={t("admin.common.approve")}
                    icon={Check}
                    tone="approve"
                    onClick={() => void approve.mutateAsync(row.id)}
                    disabled={approve.isPending}
                  />
                  <AdminIconButton
                    label={t("admin.common.reject")}
                    icon={X}
                    tone="reject"
                    onClick={() => setRejectId(row.id)}
                    disabled={reject.isPending}
                  />
                </>
              ) : null}
              {row.status === "APPROVED" && canProcess ? (
                <>
                  <AdminIconButton
                    label={t("admin.walletPayouts.process")}
                    icon={Play}
                    tone="secondary"
                    onClick={() => setProcessTarget(row)}
                    disabled={process.isPending}
                  />
                  <AdminIconButton
                    label={t("admin.walletPayouts.transferFailed")}
                    icon={Ban}
                    tone="reject"
                    onClick={() => setFailedId(row.id)}
                    disabled={transferFailed.isPending}
                  />
                </>
              ) : null}
              {canShowPayoutResolve(user, row.status) ? (
                <AdminIconButton
                  label={t("admin.walletPayouts.resolve")}
                  icon={ShieldCheck}
                  tone="secondary"
                  onClick={() => setResolveTarget({ id: row.id, status: row.status, gatewayRef: row.gatewayRef })}
                  disabled={resolve.isPending}
                />
              ) : null}
            </AdminActions>
          </div>
        ))}

        {meta ? <PaginationBar page={page} meta={meta} onPageChange={setPage} /> : null}
      </div>

      <AdminReasonModal
        open={Boolean(rejectId)}
        title={t("admin.walletPayouts.rejectTitle")}
        confirmLabel={t("admin.common.reject")}
        maxLength={500}
        busy={reject.isPending}
        onClose={() => setRejectId(null)}
        onConfirm={async (reason) => {
          if (!rejectId) return;
          await reject.mutateAsync({ id: rejectId, reason });
          setRejectId(null);
        }}
      />
      <AdminReasonModal
        open={Boolean(failedId)}
        title={t("admin.walletPayouts.transferFailedTitle")}
        confirmLabel={t("admin.walletPayouts.transferFailed")}
        maxLength={500}
        busy={transferFailed.isPending}
        onClose={() => setFailedId(null)}
        onConfirm={async (reason) => {
          if (!failedId) return;
          await transferFailed.mutateAsync({ id: failedId, reason });
          setFailedId(null);
        }}
      />
      <AdminConfirmPayoutDialog
        payout={processTarget}
        busy={process.isPending}
        onClose={() => setProcessTarget(null)}
        onConfirm={(id) => process.mutateAsync(id)}
      />
      {resolveTarget ? (
        <AdminResolvePayoutModal
          open
          status={resolveTarget.status}
          payoutGatewayRef={resolveTarget.gatewayRef}
          busy={resolve.isPending}
          onClose={() => setResolveTarget(null)}
          onConfirm={async (body) => {
            try {
              await resolve.mutateAsync({ id: resolveTarget.id, ...body });
              setResolveTarget(null);
            } catch {
              // toast shown by the mutation; keep the dialog open to retry
            }
          }}
        />
      ) : null}
    </>
  );
}

export default function AdminWalletPayoutsPage() {
  return (
    <AuthGuard
      roles={["ACCOUNTANT", "ADMIN", "SUPER_ADMIN"]}
      permissions={["APPROVE_PAYOUT"]}
    >
      <WalletPayoutsInner />
    </AuthGuard>
  );
}
