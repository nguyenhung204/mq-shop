"use client";

import Link from "next/link";
import { useState } from "react";
import type { OrderStatus } from "@/lib/api/orders";
import {
  canSellerReviewPayment,
  isPaymentProofRejected,
  nextFulfillmentStatus,
} from "@/lib/api/orders";
import { translateStatus } from "@/lib/i18n/status";
import { formatMoney } from "@/lib/api/utils";
import { useSellerOrders } from "@/lib/queries/seller";
import {
  useConfirmPayment,
  useRejectPayment,
  useUpdateOrderStatus,
} from "@/lib/queries/orders";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { AdminReasonModal } from "@/components/admin/AdminReasonModal";
import { OrderListSkeleton } from "@/components/ui/Skeleton";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { getErrorMessage } from "@/lib/queries/utils";
import { LedgerTwdNote } from "@/components/finance/LedgerTwdNote";
import { UnpaidProofCountdown } from "@/components/orders/UnpaidProofCountdown";
import { ProofRetentionBadge } from "@/components/orders/ProofRetention";
import { NeedsHandlingBadge } from "@/components/orders/NeedsHandlingBadge";

function SellerOrdersInner() {
  const { t } = useLanguage();
  const { hasRole } = useAuth();
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error } = useSellerOrders({
    status: status || undefined,
    page,
    pageSize: 20,
  });
  const updateStatus = useUpdateOrderStatus();
  const confirmPayment = useConfirmPayment();
  const rejectPayment = useRejectPayment();
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const orders = data?.items ?? [];
  const meta = data?.meta;
  const canReviewPaymentRole =
    hasRole("SELLER") || hasRole("ADMIN") || hasRole("SUPER_ADMIN");

  return (
    <div className="space-y-4">
      <LedgerTwdNote />
      <p className="text-sm text-mq-text-muted">
        {t("seller.ordersPage.help")}{" "}
        <Link href="/seller/inventory" className="underline">
          {t("seller.ordersPage.inventorySlips")}
        </Link>
      </p>
      <select
        className="mq-input max-w-[14rem]"
        value={status}
        aria-label={t("seller.ordersPage.filterStatus")}
        onChange={(e) => {
          setStatus(e.target.value as OrderStatus | "");
          setPage(1);
        }}
      >
        <option value="">{t("seller.common.all")}</option>
        {(
          [
            "PENDING",
            "PAID",
            "CONFIRMED",
            "PACKED",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED",
            "REFUND_APPROVED",
          ] as OrderStatus[]
        ).map((s) => (
          <option key={s} value={s}>
            {translateStatus(t, "order", s)}
          </option>
        ))}
      </select>

      {isLoading && <OrderListSkeleton />}
      {isError && (
        <div className="mq-alert mq-alert-error">
          {getErrorMessage(error, t("admin.common.failed"))}
        </div>
      )}
      {!isLoading && !isError && orders.length === 0 ? (
        <p className="text-sm text-mq-text-muted">{t("seller.ordersPage.empty")}</p>
      ) : null}
      {orders.map((o) => {
        const next = nextFulfillmentStatus(o.status);
        const canReviewPay = canReviewPaymentRole && canSellerReviewPayment(o);
        return (
          <div
            key={o.id}
            className="mq-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <Link href={`/orders/${o.id}`} className="hover:underline min-w-0">
              <span className="font-medium">{o.displayName}</span>
              <span className="mq-badge mq-badge-cyan ml-2">{translateStatus(t, "order", o.status)}</span>
              <NeedsHandlingBadge order={o} className="ml-2" />
              {isPaymentProofRejected(o) ? (
                <span className="mq-badge mq-badge-orange ml-2">
                  {t("orders.payment.rejectedBadge")}
                </span>
              ) : canReviewPay && o.paymentProofUrl ? (
                <span className="mq-badge mq-badge-orange ml-2">
                  {t("orders.payment.proofPending")}
                </span>
              ) : null}
              <span className="block text-xs text-mq-text-muted mt-1">
                {new Date(o.createdAt).toLocaleString()}
              </span>
              <UnpaidProofCountdown order={o} compact />
              <div className="mt-1">
                <ProofRetentionBadge retention={o.paymentProofRetention} compact />
              </div>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <span>{formatMoney(o.total)}</span>
              {canReviewPay ? (
                <>
                  <button
                    type="button"
                    className="mq-btn mq-btn-primary text-xs"
                    disabled={confirmPayment.isPending || rejectPayment.isPending}
                    onClick={() => void confirmPayment.mutateAsync(o.id)}
                  >
                    {t("orders.payment.confirmBtn")}
                  </button>
                  {o.paymentProofUrl ? (
                    <button
                      type="button"
                      className="mq-btn mq-btn-outline text-xs"
                      disabled={confirmPayment.isPending || rejectPayment.isPending}
                      onClick={() => setRejectTarget(o.id)}
                    >
                      {t("orders.payment.rejectBtn")}
                    </button>
                  ) : null}
                </>
              ) : null}
              {next ? (
                <button
                  type="button"
                  className="mq-btn mq-btn-outline text-xs"
                  disabled={updateStatus.isPending}
                  onClick={() =>
                    void updateStatus.mutateAsync({
                      orderId: o.id,
                      body: { status: next },
                    })
                  }
                >
                  → {translateStatus(t, "order", next)}
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
      <PaginationBar page={page} meta={meta} onPageChange={setPage} />
      <AdminReasonModal
        open={Boolean(rejectTarget)}
        title={t("orders.payment.rejectTitle")}
        description={t("orders.payment.rejectDesc")}
        confirmLabel={t("orders.payment.rejectBtn")}
        maxLength={500}
        busy={rejectPayment.isPending}
        onClose={() => setRejectTarget(null)}
        onConfirm={(reason) => {
          if (!rejectTarget) return;
          void rejectPayment.mutateAsync({ orderId: rejectTarget, reason }).then(() => {
            setRejectTarget(null);
          });
        }}
      />
    </div>
  );
}

export default function SellerOrdersPage() {
  return (
    <AuthGuard roles={["SELLER", "WAREHOUSE", "CS"]}>
      <SellerOrdersInner />
    </AuthGuard>
  );
}
