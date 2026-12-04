"use client";

import { Fragment, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Gift,
  Globe,
  Search,
  Users,
} from "lucide-react";
import {
  useCommissionReport,
  useLoyaltyHistory,
  useMarkCommissionPeriodPaid,
  useMlmRanks,
} from "@/lib/queries/wallet";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { ReleaseHeldPanel } from "@/components/commission/ReleaseHeldPanel";
import { AdminCardListSkeleton } from "@/components/ui/Skeleton";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { formatMoney, formatPercent } from "@/lib/api/utils";
import { mlmRankLabel } from "@/lib/i18n/mlm-rank";
import type { Locale } from "@/lib/i18n/types";
import { getErrorMessage } from "@/lib/queries/utils";
import type {
  CommissionReportBatchStatus,
  CommissionTypeSummary,
  GlobalFundTierReport,
  GlobalFundTierStatus,
  LoyaltyCommissionEntry,
  MlmRankConfig,
  ReferralCommissionEntry,
  CommissionReport,
} from "@/lib/api/mlm";
import { formatMoneyExact } from "@/lib/fx/convert";
import { stripZeroFraction } from "@/lib/money";

// ─── Badge helpers ────────────────────────────────────────────────────────────

function batchBadge(status: CommissionReportBatchStatus): string {
  if (status === "COMPLETED") return "mq-badge mq-badge-teal";
  if (status === "FAILED") return "mq-badge mq-badge-pink";
  if (status === "RUNNING") return "mq-badge mq-badge-cyan";
  return "mq-badge mq-badge-muted";
}

function tierStatusBadge(status: GlobalFundTierStatus): string {
  if (status === "PAID") return "mq-badge mq-badge-teal";
  if (status === "COMPANY_KEPT") return "mq-badge mq-badge-orange";
  return "mq-badge mq-badge-muted";
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

function isYearMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value.trim());
}

// ─── Primitives ───────────────────────────────────────────────────────────────

/** Section card with sticky header */
function SectionCard({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mq-admin-panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-mq-border bg-mq-surface-subtle">
        <div>
          <h2 className="text-sm font-semibold text-mq-text leading-snug">{title}</h2>
          {subtitle && <p className="text-xs text-mq-text-muted mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

/** Scrollable table with sticky thead */
function ReportTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="mq-table-wrap overflow-x-auto">
      <table className="w-full text-xs tabular-nums">{children}</table>
    </div>
  );
}

function Th({
  children,
  right,
  center,
}: {
  children?: React.ReactNode;
  right?: boolean;
  center?: boolean;
}) {
  return (
    <th
      className={`px-3 py-2.5 font-semibold text-[11px] uppercase tracking-wide text-mq-text-muted whitespace-nowrap bg-mq-surface-subtle border-b border-mq-border${right ? " text-right" : center ? " text-center" : ""}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  right,
  muted,
  center,
  mono,
}: {
  children: React.ReactNode;
  right?: boolean;
  muted?: boolean;
  center?: boolean;
  mono?: boolean;
}) {
  return (
    <td
      className={`px-3 py-2.5 align-middle border-b border-mq-border${right ? " text-right" : center ? " text-center" : ""}${muted ? " text-mq-text-muted" : " text-mq-text"}${mono ? " tabular-nums font-mono text-[11px]" : ""}`}
    >
      {children}
    </td>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  sub,
  accent,
  badge,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  accent?: boolean;
  badge?: React.ReactNode;
}) {
  return (
    <div className="mq-admin-panel p-4 flex flex-col gap-1 min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-mq-text-muted truncate">
        {label}
      </p>
      <p
        className={`text-xl font-bold tabular-nums leading-tight${accent ? " text-mq-accent-teal" : " text-mq-text"}`}
      >
        {value}
      </p>
      {badge && <div>{badge}</div>}
      {sub && <p className="text-[11px] text-mq-text-muted">{sub}</p>}
    </div>
  );
}

// ─── Commission type tab cards ────────────────────────────────────────────────

type CommissionSection = "referral" | "team" | "global" | "loyalty";

const SECTION_ICONS: Record<CommissionSection, React.ElementType> = {
  referral: ArrowUpRight,
  team: Users,
  global: Globe,
  loyalty: Gift,
};

function CommissionTabs({
  referralCount, referralPayout,
  teamCount, teamPayout,
  globalCount, globalPayout,
  loyaltyCount, loyaltyPayout,
  active,
  onToggle,
  t,
}: {
  referralCount: number; referralPayout: string;
  teamCount: number; teamPayout: string;
  globalCount: number; globalPayout: string;
  /** undefined = the bonus is off and the period has none: no card */
  loyaltyCount?: number; loyaltyPayout: string;
  active: CommissionSection | null;
  onToggle: (s: CommissionSection) => void;
  t: (key: string, vars?: Record<string, string>) => string;
}) {
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const cards: { key: CommissionSection; count: number; payout: string }[] = [
    { key: "referral", count: referralCount, payout: referralPayout },
    { key: "team", count: teamCount, payout: teamPayout },
    { key: "global", count: globalCount, payout: globalPayout },
    ...(loyaltyCount === undefined ? [] : [{ key: "loyalty" as const, count: loyaltyCount, payout: loyaltyPayout }]),
  ];

  return (
    <div className={`grid grid-cols-2 gap-3 ${cards.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
      {cards.map((c) => {
        const Icon = SECTION_ICONS[c.key];
        const isActive = active === c.key;
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => onToggle(c.key)}
            className={`mq-admin-panel p-4 text-left transition-all hover:shadow-md ${isActive ? "ring-2 ring-[var(--mq-accent-teal)] shadow-md" : ""}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${isActive ? "bg-[rgba(25,149,136,0.18)]" : "bg-mq-surface-subtle"}`}>
                <Icon size={14} className={isActive ? "text-[var(--mq-accent-teal)]" : "text-mq-text-muted"} />
              </span>
              <ChevronDown
                size={13}
                className={`text-mq-text-muted transition-transform ${isActive ? "rotate-180 text-[var(--mq-accent-teal)]" : ""}`}
              />
            </div>
            <p className="text-xs font-semibold text-mq-text leading-tight">{tr(c.key)}</p>
            <p className="text-[11px] text-mq-text-muted mt-0.5">
              {tr("recipients").replace("{count}", String(c.count))}
            </p>
            <p className="text-lg font-bold tabular-nums text-mq-text mt-1">{formatMoney(c.payout)}</p>
          </button>
        );
      })}
    </div>
  );
}

// ─── Referral section ─────────────────────────────────────────────────────────

function ReferralSection({ summary }: { summary: CommissionTypeSummary<ReferralCommissionEntry> }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const [expanded, setExpanded] = useState<string | null>(null);

  if (summary.users.length === 0) {
    return <p className="text-xs text-mq-text-muted py-2">{tr("empty")}</p>;
  }

  return (
    <ReportTable>
      <thead>
        <tr>
          <Th>{tr("colRecipient")}</Th>
          <Th>{tr("colRank")}</Th>
          <Th right>{tr("colTotalPayout")}</Th>
          <Th center> </Th>
        </tr>
      </thead>
      <tbody>
        {summary.users.map((r) => (
          <Fragment key={r.userId}>
            <tr
              className="hover:bg-mq-surface-subtle/60 cursor-pointer"
              onClick={() => setExpanded((p) => (p === r.userId ? null : r.userId))}
            >
              <Td>
                <span className="font-medium">{r.fullName?.trim() || r.email}</span>
                <span className="block text-[11px] text-mq-text-muted">{r.email}</span>
              </Td>
              <Td muted>{r.rankName || mlmRankLabel(t, r.mlmRank)}</Td>
              <Td right>
                <span className="font-semibold text-sm">{formatMoney(r.totalPayout)}</span>
              </Td>
              <Td center>
                {expanded === r.userId
                  ? <ChevronDown size={14} className="text-mq-text-muted mx-auto" />
                  : <ChevronRight size={14} className="text-mq-text-muted mx-auto" />}
              </Td>
            </tr>
            {expanded === r.userId && (
              <tr>
                <td colSpan={4} className="p-0 border-b border-mq-border">
                  <div className="bg-mq-surface-subtle/50 px-4 py-3 space-y-3">
                    <p className="text-[11px] font-semibold text-mq-text-muted uppercase tracking-wide">
                      {tr("referrerLabel")}: <span className="text-mq-text normal-case font-medium">{r.fullName?.trim() || r.email}</span>
                    </p>
                    <ReportTable>
                      <thead>
                        <tr>
                          <Th>{tr("colBuyer")}</Th>
                          <Th>{tr("colOrder")}</Th>
                          <Th center>{tr("colJoining")}</Th>
                          <Th>{tr("colPolicyVersion")}</Th>
                          <Th right>{tr("colOrderTotal")}</Th>
                          <Th>{tr("colDeliveredAt")}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.entries.map((e, i) => (
                          <tr key={`${r.userId}-${e.orderCode}-${i}`} className="last:border-0">
                            <Td muted>{e.buyerEmail}</Td>
                            <Td>
                              <Link href={`/admin/orders?q=${e.orderCode}`} className="inline-flex items-center gap-1 text-[var(--mq-accent-teal)] hover:underline font-medium">
                                {e.orderCode}<ExternalLink size={10} />
                              </Link>
                            </Td>
                            <Td center>
                              {e.isJoining ? (
                                <span className="mq-badge mq-badge-teal">{tr("joiningYes")}</span>
                              ) : (
                                <span className="mq-badge mq-badge-muted">{tr("joiningNo")}</span>
                              )}
                            </Td>
                            <Td muted>{e.policyVersion ?? "—"}</Td>
                            <Td right>{formatMoney(e.orderTotal)}</Td>
                            <Td muted>{fmtDate(e.deliveredAt)}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </ReportTable>
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </ReportTable>
  );
}

// ─── Team section ─────────────────────────────────────────────────────────────

function TeamSection({ summary }: { summary: CommissionReport["team"] }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const [expanded, setExpanded] = useState<string | null>(null);

  // MQ-09: the ranks the month was settled with, kept even when a member's rank changes later
  const ranksUsed = summary.ranksUsed?.length ? (
    <details className="text-sm" data-testid="team-ranks-used">
      <summary className="cursor-pointer py-2 font-medium">
        {tr("teamRanksUsedTitle")} ({summary.ranksUsed.length})
      </summary>
      <div className="max-h-80 overflow-y-auto">
        <ReportTable>
          <thead>
            <tr>
              <Th>{tr("colMember")}</Th>
              <Th>{tr("colRankAtSettlement")}</Th>
            </tr>
          </thead>
          <tbody>
            {summary.ranksUsed.map((m) => (
              <tr key={m.userId}>
                <Td>{m.fullName?.trim() || m.email}</Td>
                <Td muted>{m.rankName || mlmRankLabel(t, m.mlmRank)}</Td>
              </tr>
            ))}
          </tbody>
        </ReportTable>
      </div>
    </details>
  ) : null;

  if (summary.users.length === 0) {
    return (
      <>
        <p className="text-xs text-mq-text-muted py-2">{tr("empty")}</p>
        {ranksUsed}
      </>
    );
  }

  return (
    <>
    <ReportTable>
      <thead>
        <tr>
          <Th>{tr("colRecipient")}</Th>
          <Th>{tr("colRankAtSettlement")}</Th>
          <Th right>{tr("colTotalPayout")}</Th>
          <Th center> </Th>
        </tr>
      </thead>
      <tbody>
        {summary.users.map((r) => (
          <Fragment key={r.userId}>
            <tr
              className="hover:bg-mq-surface-subtle/60 cursor-pointer"
              onClick={() => setExpanded((p) => (p === r.userId ? null : r.userId))}
            >
              <Td><span className="font-medium">{r.fullName?.trim() || r.email}</span></Td>
              <Td muted>{r.rankName || mlmRankLabel(t, r.mlmRank)}</Td>
              <Td right><span className="font-semibold text-sm">{formatMoney(r.totalPayout)}</span></Td>
              <Td center>
                {expanded === r.userId
                  ? <ChevronDown size={14} className="text-mq-text-muted mx-auto" />
                  : <ChevronRight size={14} className="text-mq-text-muted mx-auto" />}
              </Td>
            </tr>
            {expanded === r.userId && (
              <tr>
                <td colSpan={4} className="p-0 border-b border-mq-border">
                  <div className="bg-mq-surface-subtle/50 px-4 py-3 space-y-3">
                    <ReportTable>
                      <thead>
                        <tr>
                          <Th>{tr("colBranchRoot")}</Th>
                          <Th right>{tr("colVolume")}</Th>
                          <Th right>{tr("colCommission")}</Th>
                          <Th right>{tr("colTeamPercent")}</Th>
                          <Th right>{tr("colMaxBelow")}</Th>
                          <Th right>{tr("colPaidPercent")}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.entries.map((e) => (
                          <tr key={e.ledgerId} className="last:border-0">
                            <Td muted>
                              <span className="block font-medium text-mq-text">
                                {e.branchRootFullName?.trim() || e.branchRootEmail || "—"}
                              </span>
                              {e.branchRootEmail && e.branchRootFullName?.trim() ? (
                                <span className="block text-[11px]">{e.branchRootEmail}</span>
                              ) : null}
                            </Td>
                            <Td right>{formatMoney(e.baseAmount)}</Td>
                            <Td right>
                              <span className="font-semibold">{formatMoney(e.payoutAmount)}</span>
                            </Td>
                            <Td right muted>{formatPercent(e.teamPercent)}</Td>
                            <Td right muted>{formatPercent(e.maxBelow)}</Td>
                            <Td right>
                              <span className="font-semibold text-[var(--mq-accent-teal)]">{formatPercent(e.paidPercent)}</span>
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </ReportTable>
                    <p className="text-[11px] text-mq-text-muted">
                      {tr("teamDifferentialHint")}
                    </p>
                    {r.entries[0]?.chainNodes && r.entries[0].chainNodes.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-mq-text-muted">
                          {tr("teamChainTitle")}
                        </p>
                        <div className="flex flex-col text-[11px] gap-0.5">
                          {r.entries[0].chainNodes.map((n, ni) => (
                            <div key={`${n.mlmRank}-${ni}`} className="flex items-center gap-1.5">
                              {ni > 0 && <span className="text-mq-text-muted">↳</span>}
                              <span
                                className={
                                  n.mlmRank === r.mlmRank
                                    ? "font-bold text-mq-text"
                                    : "text-mq-text-muted"
                                }
                              >
                                {n.rankName || mlmRankLabel(t, n.mlmRank)}{" "}
                                <span className="tabular-nums">
                                  ({formatPercent(String(n.teamPercent))})
                                </span>
                                {n.mlmRank === r.mlmRank ? (
                                  <span className="ml-1 text-[var(--mq-accent-teal)]">
                                    {tr("teamChainRecipient")}
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </ReportTable>
    {ranksUsed}
    </>
  );
}

function formatRankNameAndCode(
  t: (key: string, vars?: Record<string, string>) => string,
  mlmRank: number,
  options?: {
    rankName?: string | null;
    ranksByNumber?: Map<number, MlmRankConfig>;
    locale?: Locale | null;
  },
): string {
  const cfg = options?.ranksByNumber?.get(mlmRank);
  const name =
    options?.rankName?.trim() ||
    mlmRankLabel(t, mlmRank, cfg?.name, {
      nameI18n: cfg?.nameI18n,
      locale: options?.locale,
    });
  return `${name} - R${mlmRank}`;
}

// ─── Global fund section ──────────────────────────────────────────────────────

function GlobalSection({
  tiers,
  ranksByNumber,
}: {
  tiers: GlobalFundTierReport[];
  ranksByNumber: Map<number, MlmRankConfig>;
}) {
  const { t, locale } = useLanguage();
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const [expandedTier, setExpandedTier] = useState<number | null>(null);

  if (tiers.length === 0) {
    return <p className="text-xs text-mq-text-muted py-2">{tr("empty")}</p>;
  }

  return (
    <ReportTable>
      <thead>
        <tr>
          <Th>{tr("colTier")}</Th>
          <Th right>{tr("colPool")}</Th>
          <Th right>{tr("colEligible")}</Th>
          <Th right>{tr("colPaid")}</Th>
          <Th right>{tr("colCompanyKept")}</Th>
          <Th>{tr("colStatus")}</Th>
          <Th center> </Th>
        </tr>
      </thead>
      <tbody>
        {tiers.map((tier) => (
          <Fragment key={tier.tier}>
            <tr
              className="hover:bg-mq-surface-subtle/60 cursor-pointer"
              onClick={() => setExpandedTier((p) => (p === tier.tier ? null : tier.tier))}
            >
              <Td>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="w-5 h-5 rounded-md bg-mq-surface-subtle border border-mq-border text-[10px] font-bold flex items-center justify-center text-mq-text-muted">
                    {tier.tier}
                  </span>
                  Tier {tier.tier}
                </span>
              </Td>
              <Td right>{formatMoneyExact(tier.poolAmount)}</Td>
              <Td right muted>{tier.eligibleCount}</Td>
              <Td right>
                <span className="font-semibold">{formatMoney(tier.paidTotal)}</span>
              </Td>
              <Td right muted>{formatMoneyExact(tier.companyKept)}</Td>
              <Td>
                <span className={tierStatusBadge(tier.status)}>
                  {t(`admin.mlm.tierStatus.${tier.status}`)}
                </span>
              </Td>
              <Td center>
                {expandedTier === tier.tier
                  ? <ChevronDown size={14} className="text-mq-text-muted mx-auto" />
                  : <ChevronRight size={14} className="text-mq-text-muted mx-auto" />}
              </Td>
            </tr>
            {expandedTier === tier.tier && (
              <tr>
                <td colSpan={7} className="p-0 border-b border-mq-border">
                  <div className="bg-mq-surface-subtle/50 px-4 py-3">
                    {tier.users.length === 0 ? (
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-mq-text-muted">{tr("tierEmpty")}</span>
                        <span className="font-semibold text-mq-text">{t("admin.mlm.companyKept")}: {formatMoneyExact(tier.companyKept)}</span>
                      </div>
                    ) : (
                      <ReportTable>
                        <thead>
                          <tr>
                            <Th>{tr("colRecipient")}</Th>
                            <Th>{t("admin.mlm.colRankAtCutoff")}</Th>
                            <Th right>{tr("colPaid")}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {tier.users.map((u) => (
                            <tr key={u.userId} className="last:border-0">
                              <Td>
                                <span className="font-medium">{u.fullName?.trim() || u.email}</span>
                                <span className="block text-[11px] text-mq-text-muted">{u.email}</span>
                              </Td>
                              <Td muted>
                                {formatRankNameAndCode(t, u.mlmRank, {
                                  rankName: u.rankName,
                                  ranksByNumber,
                                  locale,
                                })}
                              </Td>
                              <Td right><span className="font-semibold">{formatMoney(u.totalPayout)}</span></Td>
                            </tr>
                          ))}
                        </tbody>
                      </ReportTable>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </ReportTable>
  );
}

// ─── Loyalty section ──────────────────────────────────────────────────────────

function LoyaltyHistoryPanel({ userId }: { userId: string }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const { data, isLoading, isError } = useLoyaltyHistory(userId, 12, true);

  if (isLoading) {
    return <p className="text-xs text-mq-text-muted">{tr("loyaltyHistoryLoading")}</p>;
  }
  if (isError || !data) {
    return <p className="text-xs text-mq-text-muted">{tr("loyaltyHistoryEmpty")}</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-mq-text-muted">{tr("loyaltyQualifyRule")}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mq-text-muted">
        <span>
          {tr("loyaltyCurrentStreak")}:{" "}
          <span className="font-semibold text-mq-text">{data.currentStreak}</span>
        </span>
        <span>
          {tr("loyaltyLastQualified")}:{" "}
          <span className="font-semibold text-mq-text">
            {data.lastLoyaltyQualifiedMonth ?? "—"}
          </span>
        </span>
        <span>
          {tr("loyaltyCompletedCycles")}:{" "}
          <span className="font-semibold text-mq-text">{data.completedCycles}</span>
        </span>
      </div>
      {data.months.length === 0 ? (
        <p className="text-xs text-mq-text-muted">{tr("loyaltyHistoryEmpty")}</p>
      ) : (
        <ReportTable>
          <thead>
            <tr>
              <Th>{tr("colMonth")}</Th>
              <Th right>{tr("colMaxOrder")}</Th>
              <Th>{tr("colQualifyingOrder")}</Th>
              <Th center>{tr("colQualified")}</Th>
              <Th right>{tr("colStreak")}</Th>
            </tr>
          </thead>
          <tbody>
            {data.months.map((m) => (
              <tr key={m.yearMonth} className="last:border-0">
                <Td muted>{m.yearMonth}</Td>
                <Td right>{formatMoney(m.maxOrderAmount)}</Td>
                <Td muted>{m.qualifyingOrderCode ?? "—"}</Td>
                <Td center>
                  {m.status === "QUALIFIED"
                    ? tr("pvQualified")
                    : m.status === "NO_DATA"
                      ? tr("pvNoData")
                      : tr("pvReset")}
                  {m.resetReason === "below_max_order_threshold" && (
                    <span className="block text-[10px] text-mq-text-muted">
                      {tr("loyaltyResetBelow")}
                    </span>
                  )}
                </Td>
                <Td right>{m.streakAfter}</Td>
              </tr>
            ))}
          </tbody>
        </ReportTable>
      )}
    </div>
  );
}

function LoyaltySection({ summary }: { summary: CommissionTypeSummary<LoyaltyCommissionEntry> }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);
  const [expanded, setExpanded] = useState<string | null>(null);

  if (summary.users.length === 0) {
    return <p className="text-xs text-mq-text-muted py-2">{tr("empty")}</p>;
  }

  return (
    <ReportTable>
      <thead>
        <tr>
          <Th>{tr("colRecipient")}</Th>
          <Th>{tr("colRank")}</Th>
          <Th right>{tr("colPaid")}</Th>
          <Th center> </Th>
        </tr>
      </thead>
      <tbody>
        {summary.users.map((r) => {
          const entry = r.entries[0];
          return (
            <Fragment key={r.userId}>
              <tr
                className="hover:bg-mq-surface-subtle/60 cursor-pointer"
                onClick={() => setExpanded((p) => (p === r.userId ? null : r.userId))}
              >
                <Td>
                  <span className="font-medium">{r.fullName?.trim() || r.email}</span>
                  <span className="block text-[11px] text-mq-text-muted">{r.email}</span>
                </Td>
                <Td muted>{r.rankName || mlmRankLabel(t, r.mlmRank)}</Td>
                <Td right><span className="font-semibold text-sm">{formatMoney(r.totalPayout)}</span></Td>
                <Td center>
                  {expanded === r.userId
                    ? <ChevronDown size={14} className="text-mq-text-muted mx-auto" />
                    : <ChevronRight size={14} className="text-mq-text-muted mx-auto" />}
                </Td>
              </tr>
              {expanded === r.userId && (
                <tr>
                  <td colSpan={4} className="p-0 border-b border-mq-border">
                    <div className="bg-mq-surface-subtle/50 px-4 py-3 space-y-3">
                      {entry && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mq-text-muted">
                          {entry.consecutiveMonths != null && (
                            <span>
                              {tr("colConsecutive")}:{" "}
                              <span className="font-semibold text-mq-text">
                                {entry.consecutiveMonths}
                              </span>
                            </span>
                          )}
                          {entry.cycleNumber != null && (
                            <span>
                              {tr("colCycle")}:{" "}
                              <span className="font-semibold text-mq-text">
                                {entry.cycleNumber}
                              </span>
                            </span>
                          )}
                          {entry.chainMonths?.length ? (
                            <span>
                              {entry.chainMonths[0]} → {entry.chainMonths[entry.chainMonths.length - 1]}
                            </span>
                          ) : null}
                        </div>
                      )}
                      {r.entries.length > 0 && (
                        <ReportTable>
                          <thead>
                            <tr>
                              <Th>{tr("colQualifyingOrder")}</Th>
                              <Th right>{tr("colMaxOrder")}</Th>
                              <Th right>{tr("colCommission")}</Th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.entries.map((e) => (
                              <tr key={e.ledgerId} className="last:border-0">
                                <Td muted>{e.qualifyingOrderCode ?? e.qualifyingOrderId ?? "—"}</Td>
                                <Td right>{formatMoney(e.maxOrderAmount)}</Td>
                                <Td right>
                                  <span className="font-semibold">{formatMoney(e.payoutAmount)}</span>
                                </Td>
                              </tr>
                            ))}
                          </tbody>
                        </ReportTable>
                      )}
                      <div>
                        <p className="text-xs font-medium text-mq-text mb-2">
                          {tr("loyaltyHistoryTitle")}
                        </p>
                        <LoyaltyHistoryPanel userId={r.userId} />
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </ReportTable>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

function CommissionReportInner() {
  const { t } = useLanguage();
  const { canApprovePermission, hasRole } = useAuth();
  const canMarkPaid = canApprovePermission("APPROVE_MLM");
  const tr = (k: string) => t(`admin.mlm.commissionReport.${k}`);

  const [inputYm, setInputYm] = useState("");
  const [queryYm, setQueryYm] = useState<string | undefined>(undefined);
  const [activeSection, setActiveSection] = useState<CommissionSection | null>(null);
  const [paidYearMonth, setPaidYearMonth] = useState("");
  const [paidError, setPaidError] = useState("");

  const { data, isLoading, isError, error } = useCommissionReport(queryYm);
  const markPeriodPaid = useMarkCommissionPeriodPaid();
  const { data: ranks } = useMlmRanks();
  const ranksByNumber = useMemo(() => {
    const map = new Map<number, MlmRankConfig>();
    for (const r of ranks ?? []) map.set(r.rank, r);
    return map;
  }, [ranks]);

  function handleLoad() {
    const trimmed = inputYm.trim();
    setQueryYm(trimmed || undefined);
    setActiveSection(null);
  }

  async function handleMarkPaid(e: FormEvent) {
    e.preventDefault();
    if (!canMarkPaid) return;
    setPaidError("");
    const yearMonth = (paidYearMonth || data?.yearMonth || queryYm || "").trim();
    if (!isYearMonth(yearMonth)) {
      setPaidError(tr("markPaidError"));
      return;
    }
    await markPeriodPaid.mutateAsync(yearMonth);
    setPaidYearMonth(yearMonth);
  }

  function toggleSection(s: CommissionSection) {
    setActiveSection((prev) => (prev === s ? null : s));
  }

  return (
    <>
      <AdminPageHeader
        title={tr("title")}
        description={tr("description")}
        actions={
          <Link href="/admin/mlm" className="mq-admin-btn mq-admin-btn-secondary">
            <ArrowLeft size={16} />
            {tr("backToMlm")}
          </Link>
        }
      />

      <div className="space-y-5 max-w-6xl">

        {hasRole("SUPER_ADMIN") ? <ReleaseHeldPanel /> : null}

        {/* Period picker */}
        <div className="mq-admin-panel p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-mq-text-muted" htmlFor="ym-input">
                {tr("yearMonthLabel")}
              </label>
              <input
                id="ym-input"
                type="text"
                className="mq-input text-sm w-40"
                placeholder={tr("yearMonthPlaceholder")}
                value={inputYm}
                onChange={(e) => setInputYm(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLoad()}
              />
            </div>
            <button type="button" className="mq-btn mq-btn-primary flex items-center gap-2" onClick={handleLoad}>
              <Search size={14} />
              {tr("load")}
            </button>
            {data?.yearMonth && (
              <div className="ml-auto flex items-center gap-2 text-xs text-mq-text-muted">
                <span className="font-semibold text-mq-text text-sm">{data.yearMonth}</span>
                <span className={batchBadge((data.kpi?.batchStatus ?? "NOT_RUN") as CommissionReportBatchStatus)}>
                  {t(`admin.mlm.commissionReport.batchStatuses.${data.kpi?.batchStatus ?? "NOT_RUN"}`)}
                </span>
              </div>
            )}
          </div>
        </div>

        {canMarkPaid ? (
        <form className="mq-admin-panel p-4 space-y-3" onSubmit={(e) => void handleMarkPaid(e)}>
          <div>
            <h2 className="text-sm font-semibold text-mq-text">{tr("markPaidTitle")}</h2>
            <p className="text-xs text-mq-text-muted mt-0.5">{tr("markPaidHint")}</p>
          </div>
          {paidError ? <div className="mq-alert mq-alert-error">{paidError}</div> : null}
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-mq-text-muted">
                {tr("yearMonthLabel")}
              </span>
              <input
                type="text"
                className="mq-input text-sm w-40"
                placeholder={data?.yearMonth || queryYm || tr("yearMonthPlaceholder")}
                value={paidYearMonth}
                onChange={(e) => setPaidYearMonth(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="mq-btn mq-btn-primary"
              disabled={markPeriodPaid.isPending}
            >
              {markPeriodPaid.isPending ? t("admin.common.working") : tr("markPaid")}
            </button>
          </div>
        </form>
        ) : null}

        {isError && (
          <div className="mq-alert mq-alert-error">
            {getErrorMessage(error, t("admin.common.failed"))}
          </div>
        )}

        {isLoading && <AdminCardListSkeleton count={6} />}

        {data?.yearMonth && (
          <>
            {/* KPI stat cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard label={tr("gmv")} value={formatMoney(data.gmv)} />
              <StatCard label={tr("deliveredOrders")} value={(data.deliveredOrderCount ?? 0).toLocaleString()} />
              <StatCard label={tr("globalPeriod")} value={data.globalPeriodKey ?? "—"} />
              <StatCard label={tr("globalGmv")} value={formatMoney(data.globalGmv ?? data.gmv)} />
              <StatCard label={tr("globalFundPercent")} value={`${data.globalFundPercent ?? 0}%`} />
              <StatCard label={tr("globalPoolPerTier")} value={formatMoneyExact(data.globalPoolPerTier ?? "0")} />
              <StatCard label={tr("grandTotalPayout")} value={formatMoney(data.grandTotalPayout ?? "0")} accent />
              <StatCard label={tr("companyKeptTotal")} value={formatMoneyExact(data.kpi?.companyKeptTotal ?? "0")} />
              <StatCard
                label={tr("roundingDifference")}
                value={`${formatMoneyExact(data.roundingDifference?.twd ?? "0")} + ${stripZeroFraction(data.roundingDifference?.points ?? "0")} PTS`}
              />
              {data.globalFxAsOf ? (
                <StatCard
                  label={tr("globalFxAsOf")}
                  value={new Date(data.globalFxAsOf).toISOString().slice(0, 10)}
                />
              ) : null}
            </div>

            {/* Batch meta row */}
            <SectionCard title={tr("sectionDashboard")}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-0 divide-y sm:divide-y-0 sm:divide-x divide-mq-border">
                <div className="space-y-0 pb-4 sm:pb-0 sm:pr-8">
                  {[
                    { label: tr("commissionOverGmv"), value: formatPercent(data.kpi?.commissionToGmvPercent ?? "0") },
                    { label: tr("totalEntries"), value: (data.kpi?.totalEntries ?? 0).toLocaleString() },
                    { label: tr("totalRecipients"), value: (data.kpi?.totalRecipients ?? 0).toLocaleString() },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-2 border-b border-mq-border last:border-0">
                      <span className="text-xs text-mq-text-muted">{label}</span>
                      <span className="text-xs font-semibold text-mq-text tabular-nums">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-0 py-4 sm:py-0 sm:px-8">
                  {[
                    { label: tr("batchStatus"), value: <span className={batchBadge((data.kpi?.batchStatus ?? "NOT_RUN") as CommissionReportBatchStatus)}>{t(`admin.mlm.commissionReport.batchStatuses.${data.kpi?.batchStatus ?? "NOT_RUN"}`)}</span> },
                    { label: tr("generatedAt"), value: fmtDate(data.kpi?.generatedAt as string | null) },
                    { label: tr("failedEntries"), value: "—" },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-2 border-b border-mq-border last:border-0">
                      <span className="text-xs text-mq-text-muted">{label}</span>
                      <span className="text-xs font-semibold text-mq-text tabular-nums">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-0 pt-4 sm:pt-0 sm:pl-8">
                  {[
                    { label: tr("summaryReferral"), value: formatMoney(data.referral?.totalPayout ?? "0") },
                    { label: tr("summaryTeam"), value: formatMoney(data.team?.totalPayout ?? "0") },
                    { label: tr("summaryGlobal"), value: formatMoney(data.global?.totalPayout ?? "0") },
                    ...(data.loyalty ? [{ label: tr("summaryLoyalty"), value: formatMoney(data.loyalty.totalPayout) }] : []),
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-2 border-b border-mq-border last:border-0">
                      <span className="text-xs text-mq-text-muted">{label}</span>
                      <span className="text-xs font-semibold text-mq-text tabular-nums">{value}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-4 py-2 mt-1 border-t-2 border-mq-border">
                    <span className="text-xs font-bold text-mq-text">{tr("summaryGrandTotal")}</span>
                    <span className="text-sm font-bold text-[var(--mq-accent-teal)] tabular-nums">{formatMoney(data.grandTotalPayout ?? "0")}</span>
                  </div>
                </div>
              </div>
            </SectionCard>

            {/* Commission breakdown */}
            <SectionCard title={tr("sectionCommissions")}>
              <div className="space-y-5">
                <CommissionTabs
                  referralCount={data.referral?.recipientCount ?? 0}
                  referralPayout={data.referral?.totalPayout ?? "0"}
                  teamCount={data.team?.recipientCount ?? 0}
                  teamPayout={data.team?.totalPayout ?? "0"}
                  globalCount={data.global?.recipientCount ?? 0}
                  globalPayout={data.global?.totalPayout ?? "0"}
                  loyaltyCount={data.loyalty?.recipientCount}
                  loyaltyPayout={data.loyalty?.totalPayout ?? "0"}
                  active={activeSection}
                  onToggle={toggleSection}
                  t={t}
                />
                {activeSection === "referral" && <ReferralSection summary={data.referral} />}
                {activeSection === "team" && <TeamSection summary={data.team} />}
                {activeSection === "global" && (
                  <GlobalSection
                    tiers={data.global?.tiers ?? []}
                    ranksByNumber={ranksByNumber}
                  />
                )}
                {activeSection === "loyalty" && data.loyalty && <LoyaltySection summary={data.loyalty} />}
              </div>
            </SectionCard>
          </>
        )}

        {!isLoading && !isError && !data?.yearMonth && queryYm && (
          <div className="mq-admin-panel p-10 text-center text-sm text-mq-text-muted">{tr("empty")}</div>
        )}

        {!queryYm && !isLoading && (
          <div className="mq-admin-panel p-10 text-center space-y-2">
            <p className="text-sm font-medium text-mq-text">{tr("yearMonthLabel")}</p>
            <p className="text-xs text-mq-text-muted">{tr("yearMonthPlaceholder")}</p>
          </div>
        )}
      </div>
    </>
  );
}

// ─── Page export ──────────────────────────────────────────────────────────────

export default function CommissionReportPage() {
  return (
    <AuthGuard roles={["SUPER_ADMIN", "ACCOUNTANT", "ADMIN"]} permissions={["VIEW_MLM_COMSN", "APPROVE_MLM"]}>
      <CommissionReportInner />
    </AuthGuard>
  );
}
