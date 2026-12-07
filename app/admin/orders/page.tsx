"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, CircleDollarSign, X } from "lucide-react";
import { canAdminForcePaid, isPaymentProofRejected, type OrderStatus } from "@/lib/api/orders";
import { formatMoney } from "@/lib/api/utils";
import {
  useAdminCancelOrder,
  useAdminForcePaid,
  useAdminOrders,
  useAdminRejectPayment,
} from "@/lib/queries/orders";
import { useAdminShops } from "@/lib/queries/admin";
import { LedgerTwdNote } from "@/components/finance/LedgerTwdNote";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminActions, AdminIconButton } from "@/components/admin/AdminIconButton";
import { NeedsHandlingBadge } from "@/components/orders/NeedsHandlingBadge";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { translateStatus } from "@/lib/i18n/status";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { AdminCardListSkeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AdminReasonModal } from "@/components/admin/AdminReasonModal";
import { ProofFilePreview, ProofRetentionBadge } from "@/components/orders/ProofRetention";
import { useAuth } from "@/components/providers/AuthProvider";
import { getErrorMessage } from "@/lib/queries/utils";

function OrdersInner() {
  const { t, locale } = useLanguage();
  const { hasRole } = useAuth();
  const searchParams = useSearchParams();
  const highlightOrderId = searchParams.get("orderId");
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [shopId, setShopId] = useState("");
  const [escalatedOnly, setEscalatedOnly] = useState(
    () => searchParams.get("paymentEscalated") === "true",
  );
  const [page, setPage] = useState(1);
  const [manualOnly, setManualOnly] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("paymentEscalated") === "true") {
      setEscalatedOnly(true);
    }
  }, [searchParams]);

  const { data: shopsPage } = useAdminShops("APPROVED", 1, 100);
  const shops = shopsPage?.items ?? [];

  const { data, isLoading, isError, error } = useAdminOrders({
    status: status || undefined,
    shopId: shopId || undefined,
    paymentEscalated: escalatedOnly || undefined,
    manual: manualOnly || undefined,
    page,
    pageSize: 20,
  });
  const cancelOrder = useAdminCancelOrder();
  const forcePaid = useAdminForcePaid();
  const rejectPayment = useAdminRejectPayment();
  const [cancelTarget, setCancelTarget] = useState<{ id: string; code: string; displayName: string } | null>(null);
  const [forcePaidTarget, setForcePaidTarget] = useState<{ id: string; displayName: string } | null>(null);
  const [rejectPaymentTarget, setRejectPaymentTarget] = useState<{ id: string; displayName: string } | null>(null);
  const canReviewPayment = hasRole("ADMIN") || hasRole("SUPER_ADMIN");
  const rawItems = data?.items ?? [];
  const items = escalatedOnly
    ? rawItems.filter((o) => Boolean(o.paymentEscalatedAt))
    : rawItems;
  const meta = data?.meta;

  return (
    <>
      <AdminPageHeader
        title={t("admin.orders.title")}
        description={t("admin.orders.description")}
        actions={
          <div className="flex flex-wrap gap-2">
            {canReviewPayment ? (
              <Link href="/admin/orders/manual" className="mq-btn mq-btn-primary text-xs">
                {t("admin.nav.manualOrder")}
              </Link>
            ) : null}
          </div>
        }
      />

      <LedgerTwdNote className="mb-4" />

      <div className="flex flex-wrap gap-3 mb-4">
        <select
          className="mq-input max-w-[12rem]"
          value={status}
          aria-label={t("admin.common.filterStatus")}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | "");
            setPage(1);
          }}
        >
          <option value="">{t("admin.common.all")}</option>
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
        <select
          className="mq-input max-w-[16rem]"
          value={shopId}
          aria-label={t("admin.common.shop")}
          onChange={(e) => {
            setShopId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t("admin.common.allShops")}</option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`mq-btn text-xs ${
            escalatedOnly ? "mq-btn-primary" : "mq-btn-outline"
          }`}
          onClick={() => {
            setEscalatedOnly((v) => !v);
            setPage(1);
          }}
        >
          {t("admin.ordersPage.escalatedPayments")}
        </button>
        <button
          type="button"
          className={`mq-btn text-xs ${manualOnly ? "mq-btn-primary" : "mq-btn-outline"}`}
          aria-pressed={manualOnly}
          onClick={() => {
            setManualOnly((v) => !v);
            setPage(1);
          }}
        >
          {t("admin.manualOrder.filter")}
        </button>
      </div>

      <div className="space-y-2.5">
        {isError && (
          <div className="mq-alert mq-alert-error">
            {getErrorMessage(error, t("admin.common.failed"))}
          </div>
        )}
        {isLoading ? <AdminCardListSkeleton count={4} /> : null}
        {!isLoading && items.length === 0 ? (
          <p className="text-sm text-mq-text-muted">{t("admin.ordersPage.empty")}</p>
        ) : null}
        {items.map((o) => (
          <div
            key={o.id}
            className={`mq-card p-3 sm:p-3.5 flex flex-wrap justify-between gap-2.5 text-sm ${
              highlightOrderId === o.id ? "ring-2 ring-mq-gold" : ""
            }`}
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <Link href={`/orders/${o.id}`} className="font-medium hover:underline">
                  {o.displayName}
                </Link>
                <span className="mq-badge mq-badge-cyan ml-2">{translateStatus(t, "order", o.status)}</span>
                {o.manual ? <span className="mq-badge mq-badge-teal ml-2">{t("admin.manualOrder.badge")}</span> : null}
                {isPaymentProofRejected(o) ? (
                  <span className="mq-badge mq-badge-orange ml-2">
                    {t("orders.payment.rejectedBadge")}
                  </span>
                ) : null}
                {o.paymentEscalatedAt ? (
                  <span className="mq-badge mq-badge-orange ml-2">
                    {t("orders.payment.escalatedBadge")}
                  </span>
                ) : null}
                <NeedsHandlingBadge order={o} className="ml-2" />
                <span className="ml-2 inline-flex align-middle">
                  <ProofRetentionBadge retention={o.paymentProofRetention} compact />
                </span>
              </div>
              <p className="text-xs text-mq-text-muted">
                {o.code} · {o.shopName ?? t("admin.common.shop")} · {o.buyerName ?? t("admin.ordersPage.buyer")} ·{" "}
                {formatMoney(o.total)} {o.currency}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="text-xs text-mq-text-secondary hover:text-mq-text"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(o.code);
                      setCopiedCode(o.code);
                      window.setTimeout(() => setCopiedCode(null), 2000);
                    } catch {
                      setCopiedCode(null);
                    }
                  }}
                >
                  {copiedCode === o.code
                    ? t("admin.ordersPage.orderCodeCopied")
                    : t("admin.ordersPage.copyOrderCode")}
                </button>
                {(o.paymentRejectCount ?? 0) > 0 ? (
                  <span className="text-xs text-mq-text-muted">
                    {t("admin.ordersPage.rejectCount", {
                      count: String(o.paymentRejectCount ?? 0),
                    })}
                  </span>
                ) : null}
              </div>
              {o.paymentDisputeReason ? (
                <p className="text-xs text-mq-text">
                  {t("admin.ordersPage.disputeReason", {
                    reason: o.paymentDisputeReason,
                  })}
                </p>
              ) : null}
              {o.paymentProofUrl || o.paymentProofPurgedAt ? (
                <ProofFilePreview
                  url={o.paymentProofUrl}
                  alt={t("orders.payment.proofAlt")}
                  retention={o.paymentProofRetention}
                  imgClassName="max-h-32 w-auto rounded border border-mq-border bg-white object-contain"
                />
              ) : null}
              {(o.paymentProofHistory ?? []).length > 0 ? (
                <div>
                  <p className="text-xs text-mq-text-muted mb-1">
                    {t("admin.ordersPage.proofHistory")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(o.paymentProofHistory ?? []).map((entry) =>
                      entry.url ? (
                        <a
                          key={`${entry.url}-${entry.uploadedAt}`}
                          href={entry.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={entry.url}
                            alt=""
                            className="max-h-20 w-auto rounded border border-mq-border bg-white object-contain"
                          />
                        </a>
                      ) : (
                        <p
                          key={`purged-${entry.uploadedAt}`}
                          className="text-xs text-mq-text-muted max-w-[10rem]"
                        >
                          {t("orders.payment.purgedPlaceholder")}
                        </p>
                      ),
                    )}
                  </div>
                </div>
              ) : null}
              <p className="text-xs text-mq-text-muted">{t("orders.payment.bankOutsideNote")}</p>
            </div>
            {o.status !== "CANCELLED" && o.status !== "DELIVERED" && o.status !== "REFUND_APPROVED" ? (
              <AdminActions>
                {canReviewPayment && canAdminForcePaid(o) ? (
                  <AdminIconButton
                    label={
                      o.paymentEscalatedAt
                        ? t("admin.ordersPage.forcePaidEscalated")
                        : t("admin.ordersPage.forcePaid")
                    }
                    icon={CircleDollarSign}
                    disabled={forcePaid.isPending}
                    onClick={() =>
                      setForcePaidTarget({ id: o.id, displayName: o.displayName })
                    }
                  />
                ) : null}
                {canReviewPayment && canAdminForcePaid(o) && o.paymentProofUrl ? (
                  <AdminIconButton
                    label={t("orders.payment.rejectBtn")}
                    icon={X}
                    tone="reject"
                    disabled={rejectPayment.isPending}
                    onClick={() =>
                      setRejectPaymentTarget({ id: o.id, displayName: o.displayName })
                    }
                  />
                ) : null}
                <AdminIconButton
                  label={t("admin.common.cancel")}
                  icon={Ban}
                  tone="danger"
                  disabled={cancelOrder.isPending}
                  onClick={() => setCancelTarget({ id: o.id, code: o.code, displayName: o.displayName })}
                />
              </AdminActions>
            ) : null}
          </div>
        ))}
        <PaginationBar page={page} meta={meta} onPageChange={setPage} />
      </div>
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={t("confirm.orderAdminCancelTitle")}
        description={
          cancelTarget
            ? t("confirm.orderAdminCancelDesc", { code: cancelTarget.displayName })
            : undefined
        }
        confirmLabel={t("confirm.orderAdminCancelBtn")}
        tone="danger"
        busy={cancelOrder.isPending}
        onClose={() => setCancelTarget(null)}
        onConfirm={async () => {
          if (!cancelTarget) return;
          await cancelOrder.mutateAsync({
            orderId: cancelTarget.id,
            reason: "Admin force cancel",
          });
          setCancelTarget(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(forcePaidTarget)}
        title={t("admin.ordersPage.forcePaidTitle")}
        description={
          forcePaidTarget
            ? t("admin.ordersPage.forcePaidDesc", { name: forcePaidTarget.displayName })
            : undefined
        }
        confirmLabel={t("admin.ordersPage.forcePaid")}
        busy={forcePaid.isPending}
        onClose={() => setForcePaidTarget(null)}
        onConfirm={async () => {
          if (!forcePaidTarget) return;
          await forcePaid.mutateAsync({ orderId: forcePaidTarget.id });
          setForcePaidTarget(null);
        }}
      />
      <AdminReasonModal
        open={Boolean(rejectPaymentTarget)}
        title={t("orders.payment.rejectTitle")}
        description={
          rejectPaymentTarget
            ? t("admin.ordersPage.rejectPaymentDesc", {
                name: rejectPaymentTarget.displayName,
              })
            : t("orders.payment.rejectDesc")
        }
        confirmLabel={t("orders.payment.rejectBtn")}
        maxLength={500}
        busy={rejectPayment.isPending}
        onClose={() => setRejectPaymentTarget(null)}
        onConfirm={async (reason) => {
          if (!rejectPaymentTarget) return;
          await rejectPayment.mutateAsync({ orderId: rejectPaymentTarget.id, reason });
          setRejectPaymentTarget(null);
        }}
      />
    </>
  );
}

export default function AdminOrdersPage() {
  return (
    <AuthGuard roles={["ADMIN", "SUPER_ADMIN", "CS", "WAREHOUSE"]} permissions={["VIEW_ORDER", "CREATE_ORDER"]}>
      <Suspense fallback={<AdminCardListSkeleton count={4} />}>
        <OrdersInner />
      </Suspense>
    </AuthGuard>
  );
}
