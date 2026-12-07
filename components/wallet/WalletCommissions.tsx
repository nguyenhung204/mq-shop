"use client";

import { useState } from "react";
import { formatMoney, formatPercent } from "@/lib/api/utils";
import { commissionAmounts } from "@/lib/wallet/display";
import type { CommissionType } from "@/lib/api/mlm";
import { useLoyaltyBonusEnabled, useCommissions } from "@/lib/queries/wallet";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { Container, PageHero } from "@/components/ui/shared";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { AdminCardListSkeleton } from "@/components/ui/Skeleton";
import { WalletRankProgress } from "@/components/wallet/WalletRankProgress";
import { WalletBonusGuide } from "@/components/wallet/WalletBonusGuide";
import { mlmRankLabel } from "@/lib/i18n/mlm-rank";
import { getErrorMessage } from "@/lib/queries/utils";
import { labelOrLegacy } from "@/lib/wallet/legacy-labels";


const TYPES: Array<CommissionType | "ALL"> = [
  "ALL",
  "REFERRAL",
  "TEAM",
  "GLOBAL",
  "LOYALTY",
];

function statusBadge(status: string): string {
  if (status === "CREDITED") return "mq-badge mq-badge-cyan";
  if (status === "VOID") return "mq-badge mq-badge-orange";
  return "mq-badge mq-badge-muted";
}

function CommissionsPanel({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLanguage();
  const { user, hasRole } = useAuth();
  const [type, setType] = useState<CommissionType | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, isFetching } = useCommissions({
    type: type === "ALL" ? undefined : type,
    page,
    pageSize: 20,
  });
  const items = data?.items ?? [];
  const meta = data?.meta;
  const loyaltyOn = useLoyaltyBonusEnabled();
  const showRank = hasRole("SELLER") && user?.mlmRank != null;

  const body = (
    <div className="space-y-5">
      <WalletBonusGuide />

      <p className="text-sm text-mq-text-muted leading-relaxed">
        {t("wallet.commissionsIntro")}
      </p>
      <p className="text-xs text-mq-text-muted -mt-3">
        {t("wallet.commissionsPayoutNote")}
      </p>

      <WalletRankProgress />

      {showRank ? (
        <p className="text-sm text-mq-text-muted">
          {t("wallet.rankLabel", {
            rank: String(user.mlmRank),
            name: mlmRankLabel(t, user.mlmRank),
          })}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("wallet.commissions")}>
        {TYPES.filter((tab) => tab !== "LOYALTY" || loyaltyOn).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={type === tab}
            className={`mq-btn text-xs ${
              type === tab ? "mq-btn-primary" : "mq-btn-outline"
            }`}
            onClick={() => {
              setType(tab);
              setPage(1);
            }}
          >
            {labelOrLegacy(t, "wallet.commissionTypes", tab)}
          </button>
        ))}
      </div>

      {isError ? (
        <div className="mq-alert mq-alert-error">
          {getErrorMessage(error, t("wallet.loadFailed"))}
        </div>
      ) : null}

      {(isLoading || isFetching) && items.length === 0 ? (
        <AdminCardListSkeleton count={5} />
      ) : null}

      {!isLoading && items.length === 0 && !isError ? (
        <p className="text-sm text-mq-text-muted text-center py-6">
          {t("wallet.commissionsEmpty")}
        </p>
      ) : null}

      {items.map((row) => {
        const { reversal, clawed } = commissionAmounts(row, t("common.pointUnit"));
        return (
        <div
          key={row.id}
          className="mq-card p-4 flex flex-wrap justify-between gap-3 text-sm"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mq-badge mq-badge-muted">
                {labelOrLegacy(t, "wallet.commissionTypes", row.type)}
              </span>
              <span className={statusBadge(row.status)}>
                {reversal ? t("wallet.commissionClawbackStatus") : t(`wallet.commissionStatus.${row.status}`)}
              </span>
              {row.periodYearMonth ? (
                <span className="text-xs text-mq-text-muted">{row.periodYearMonth}</span>
              ) : null}
            </div>
            <p className="text-xs text-mq-text-muted">
              {t("wallet.commissionRate")}: {formatPercent(row.ratePercent)} ·{" "}
              {t("wallet.commissionBase")}: {formatMoney(row.baseAmount)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] uppercase tracking-wide text-mq-text-muted">
              {t(reversal ? "wallet.commissionClawbackLabel" : "wallet.commissionPayout")}
            </p>
            <p className="tabular-nums font-medium">{commissionAmounts(row, t("common.pointUnit")).main}</p>
            <p className="text-xs text-mq-text-muted tabular-nums">
              {clawed
                ? t("wallet.commissionClawed", clawed)
                : `${t("wallet.commissionValueTwd")}: ${commissionAmounts(row, t("common.pointUnit")).twd}`}
            </p>
          </div>
        </div>
        );
      })}

      {meta ? <PaginationBar page={page} meta={meta} onPageChange={setPage} /> : null}
    </div>
  );

  if (embedded) return body;

  return (
    <>
      <PageHero
        title={t("wallet.commissions")}
        breadcrumb={[
          { label: t("wallet.title"), href: "/wallet" },
          { label: t("wallet.commissions") },
        ]}
      />
      <Container className="py-10 md:py-14 max-w-3xl mx-auto">{body}</Container>
    </>
  );
}

export function WalletCommissions({ embedded = false }: { embedded?: boolean }) {
  return (
    <AuthGuard
      roles={["BUYER", "SELLER", "SUPER_ADMIN"]}
      permissions={["VIEW_MLM_COMSN"]}
    >
      <CommissionsPanel embedded={embedded} />
    </AuthGuard>
  );
}
