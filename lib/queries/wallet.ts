"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  adminWalletApi,
  adminWalletPayoutApi,
  walletApi,
  type AdjustWalletBody,
  type ConfirmWalletPinBody,
  type ListAdminWalletPayoutsParams,
  type ResolvePayoutBody,
  type ListTransferRecipientsParams,
  type ListWalletTransactionsParams,
  type ListWalletWithdrawalsParams,
  type TransferBody,
  type TransferPreviewBody,
  type TransferRecipient,
  type UserPayoutRequest,
  type WalletTransaction,
  type WithdrawBody,
} from "@/lib/api/wallet";
import {
  adminMlmApi,
  mlmApi,
  type CommissionReport,
  type CommissionRow,
  type CreatePromotionRuleBody,
  type CreateRankConfigBody,
  type ListCommissionsParams,
  type ListFullTreeParams,
  type ListNetworkTreeParams,
  type SetMlmRankBody,
  type SetMlmReferrerBody,
  type UpdatePromotionRuleBody,
  type UpdateRankConfigBody,
} from "@/lib/api/mlm";
import { ApiError } from "@/lib/api/client";
import { createIdempotencyKeyStore } from "@/lib/api/idempotency";
import { asArray, parsePage } from "@/lib/api/utils";
import { formatSettlementDayGmt8 } from "@/lib/i18n/locale-format";
import { tt } from "@/lib/i18n/tt";
import { processToast, resolveToast } from "@/lib/wallet/payout-resolve";
import { suppressNotificationToasts } from "@/lib/notifications/suppress-toast";
import { getErrorMessage } from "@/lib/queries/utils";

export const walletKeys = {
  all: ["wallet"] as const,
  balance: () => [...walletKeys.all, "balance"] as const,
  transactions: (params: ListWalletTransactionsParams) =>
    [
      ...walletKeys.all,
      "transactions",
      params.reason ?? "",
      params.page ?? 1,
      params.pageSize ?? 20,
    ] as const,
  withdrawals: (params: ListWalletWithdrawalsParams) =>
    [
      ...walletKeys.all,
      "withdrawals",
      params.status ?? "",
      params.page ?? 1,
      params.pageSize ?? 20,
    ] as const,
  withdrawal: (id: string) => [...walletKeys.all, "withdrawal", id] as const,
  withdrawRules: () => [...walletKeys.all, "withdraw-rules"] as const,
  transferRecipients: (params: ListTransferRecipientsParams) =>
    [
      ...walletKeys.all,
      "transfer-recipients",
      params.q ?? "",
      params.maxDepth ?? 20,
      params.limit ?? 50,
    ] as const,
  dashboard: () => [...walletKeys.all, "dashboard"] as const,
};

export const mlmKeys = {
  all: ["mlm"] as const,
  referralLink: () => [...mlmKeys.all, "referral-link"] as const,
  networkTree: (params: ListNetworkTreeParams = {}) =>
    [
      ...mlmKeys.all,
      "network-tree",
      params.userId ?? "",
      params.maxDepth ?? 20,
      params.limit ?? 500,
    ] as const,
  fullTree: (params: ListFullTreeParams) =>
    [
      ...mlmKeys.all,
      "full-tree",
      params.userId,
      params.maxDepth ?? 20,
      params.limit ?? 500,
    ] as const,
  commissions: (params: ListCommissionsParams) =>
    [
      ...mlmKeys.all,
      "commissions",
      params.type ?? "",
      params.page ?? 1,
      params.pageSize ?? 20,
    ] as const,
  ranks: () => [...mlmKeys.all, "ranks"] as const,
  rankProgress: () => [...mlmKeys.all, "rank-progress"] as const,
  monthlyOverview: (monthsBack = 12) =>
    [...mlmKeys.all, "monthly-overview", monthsBack] as const,
  quarterlyOverview: (quartersBack = 8) =>
    [...mlmKeys.all, "quarterly-overview", quartersBack] as const,
  commissionReport: (yearMonth?: string) =>
    [...mlmKeys.all, "commission-report", yearMonth ?? ""] as const,
  loyaltyHistory: (userId: string, monthsBack = 12) =>
    [...mlmKeys.all, "loyalty-history", userId, monthsBack] as const,
};

export const adminWalletKeys = {
  all: ["admin-wallet"] as const,
  payouts: (params: ListAdminWalletPayoutsParams) =>
    [
      ...adminWalletKeys.all,
      "payouts",
      params.status ?? "",
      params.userId ?? "",
      params.q ?? "",
      params.page ?? 1,
      params.pageSize ?? 20,
    ] as const,
  payout: (id: string) => [...adminWalletKeys.all, "payout", id] as const,
};

function walletErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    switch (e.code) {
      case "WALLET_NOT_FOUND":
        return tt("toast.walletNotFound");
      case "WALLET_PIN_REQUIRED":
        return tt("toast.walletPinRequired");
      case "WALLET_PIN_INVALID":
        return tt("toast.walletPinInvalid");
      case "WALLET_INSUFFICIENT_BALANCE":
        return tt("toast.walletInsufficientBalance");
      case "WALLET_NEGATIVE_BALANCE":
        return tt("toast.walletNegativeBalance");
      case "WALLET_TRANSFER_NOT_MULTIPLE":
        return tt("toast.walletTransferNotMultiple");
      case "WALLET_WITHDRAW_NOT_MULTIPLE":
        return tt("toast.walletWithdrawNotMultiple");
      case "WALLET_WITHDRAW_BELOW_MIN":
        return tt("toast.walletWithdrawBelowMin");
      case "WALLET_WITHDRAW_MONTHLY_LIMIT":
        return tt("toast.walletWithdrawMonthlyLimit");
      case "WALLET_WITHDRAW_TOO_SOON":
        return tt("toast.walletWithdrawTooSoon");
      case "WALLET_TRANSFER_SELF":
        return tt("toast.walletTransferSelf");
      case "WALLET_RECIPIENT_NOT_FOUND":
        return tt("toast.walletRecipientNotFound");
      case "WALLET_RECIPIENT_USE_EMAIL":
        return tt("toast.walletRecipientUseEmail");
      case "MLM_TREE_TOO_LARGE":
        return tt("toast.mlmTreeTooLarge");
      case "MLM_USER_PAYOUT_NOT_FOUND":
        return tt("toast.mlmUserPayoutNotFound");
      case "PAYOUT_GATEWAY_REF_REQUIRED":
        return tt("toast.payoutGatewayRefRequired");
      case "MLM_USER_PAYOUT_INVALID_STATUS":
        return tt("toast.mlmUserPayoutInvalidStatus");
      case "MLM_RANK_INVALID":
        return tt("toast.mlmRankInvalid");
      case "INVALID_OTP":
        return tt("toast.invalidOtp");
      case "REFERRER_NOT_FOUND":
        return tt("toast.referrerNotFound");
      case "REFERRER_INVALID":
        return tt("toast.referrerInvalid");
      case "FORBIDDEN":
        return tt("toast.accessDenied");
      case "IDEMPOTENCY_KEY_REQUIRED":
        return tt("toast.idempotencyKeyRequired");
      case "IDEMPOTENCY_KEY_REUSE_MISMATCH":
        return tt("toast.idempotencyKeyReuseMismatch");
      case "IDEMPOTENCY_REQUEST_IN_PROGRESS":
        return tt("toast.idempotencyRequestInProgress");
      default:
        break;
    }
  }
  return getErrorMessage(e, fallback);
}

function onWalletIdempotencyError(
  e: unknown,
  idempotency: ReturnType<typeof createIdempotencyKeyStore>,
) {
  if (e instanceof ApiError && e.code === "IDEMPOTENCY_KEY_REUSE_MISMATCH") {
    idempotency.invalidate();
  }
}

export function useWallet() {
  return useQuery({
    queryKey: walletKeys.balance(),
    queryFn: () => walletApi.get(),
  });
}

export function useWalletTransactions(params: ListWalletTransactionsParams = {}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  return useQuery({
    queryKey: walletKeys.transactions({ ...params, page, pageSize }),
    queryFn: async () =>
      parsePage<WalletTransaction>(
        await walletApi.transactions({ ...params, page, pageSize }),
      ),
  });
}

export function useReferralLink() {
  return useQuery({
    queryKey: mlmKeys.referralLink(),
    queryFn: () => mlmApi.referralLink(),
  });
}

export function useNetworkTree(
  params: ListNetworkTreeParams = {},
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: mlmKeys.networkTree(params),
    queryFn: () => mlmApi.networkTree(params),
    enabled: options?.enabled ?? true,
  });
}

export function useFullTree(
  params: ListFullTreeParams,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: mlmKeys.fullTree(params),
    queryFn: () => adminMlmApi.fullTree(params.userId, {
      maxDepth: params.maxDepth,
      limit: params.limit,
    }),
    enabled: (options?.enabled ?? true) && Boolean(params.userId),
  });
}

export function useCommissions(params: ListCommissionsParams = {}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  return useQuery({
    queryKey: mlmKeys.commissions({ ...params, page, pageSize }),
    queryFn: async () =>
      parsePage<CommissionRow>(
        await mlmApi.commissions({ ...params, page, pageSize }),
      ),
  });
}

/** MQ-08: member screens show the 12-month bonus only while it is on (false while unknown). */
export function useLoyaltyBonusEnabled() {
  const { data } = useQuery({
    queryKey: [...mlmKeys.all, "loyalty-bonus-enabled"],
    queryFn: () => mlmApi.loyaltyBonusEnabled(),
    retry: false,
  });
  return data === true;
}

export function useRankProgress(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: mlmKeys.rankProgress(),
    queryFn: () => mlmApi.rankProgress(),
    enabled: options?.enabled ?? true,
    // Event-driven refresh (SSE / DELIVERED / admin). Do not poll hourly.
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Dashboard aggregate — balance + referral + network (Phase 0 bridge). */
export function useWalletDashboard() {
  return useQuery({
    queryKey: walletKeys.dashboard(),
    queryFn: async () => {
      const [balance, referral, network] = await Promise.all([
        walletApi.get(),
        mlmApi.referralLink().catch(() => null),
        mlmApi.networkTree().catch(() => null),
      ]);
      return { balance, referral, network };
    },
  });
}

export function useRequestWalletPinOtp() {
  return useMutation({
    mutationFn: () => walletApi.requestPinOtp(),
    onSuccess: () => toast.success(tt("toast.walletPinOtpSent")),
    // Form catches mutateAsync and shows mq-alert — silence QueryProvider.
    onError: () => {},
  });
}

export function useConfirmWalletPin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ConfirmWalletPinBody) => walletApi.confirmPin(body),
    onSuccess: () => {
      suppressNotificationToasts();
      toast.success(tt("toast.walletPinSet"));
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: () => {},
  });
}

export function useTransferPreview() {
  return useMutation({
    mutationFn: (body: TransferPreviewBody) => walletApi.transferPreview(body),
  });
}

export function useTransferRecipients(
  params: ListTransferRecipientsParams = {},
  options?: { enabled?: boolean },
) {
  const maxDepth = params.maxDepth ?? 20;
  const limit = params.limit ?? 50;
  const q = params.q?.trim() || undefined;
  return useQuery({
    queryKey: walletKeys.transferRecipients({ q, maxDepth, limit }),
    queryFn: async () =>
      asArray<TransferRecipient>(
        await walletApi.transferRecipients({ q, maxDepth, limit }),
      ),
    enabled: options?.enabled ?? true,
  });
}

export function useWalletTransfer() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (body: TransferBody) =>
      walletApi.transfer(body, idempotency.keyFor(body)),
    onSuccess: () => {
      idempotency.invalidate();
      suppressNotificationToasts();
      toast.success(tt("toast.walletTransferOk"));
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
    },
  });
}

export function useWithdrawRules() {
  return useQuery({
    queryKey: walletKeys.withdrawRules(),
    queryFn: () => walletApi.withdrawRules(),
  });
}

export function useWalletWithdraw() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (body: WithdrawBody) =>
      walletApi.withdraw(body, idempotency.keyFor(body)),
    onSuccess: () => {
      idempotency.invalidate();
      suppressNotificationToasts();
      toast.success(tt("toast.walletWithdrawSubmitted"));
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
    },
  });
}

export function useWalletWithdrawals(params: ListWalletWithdrawalsParams = {}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  return useQuery({
    queryKey: walletKeys.withdrawals({ ...params, page, pageSize }),
    queryFn: async () =>
      parsePage<UserPayoutRequest>(
        await walletApi.listWithdrawals({ ...params, page, pageSize }),
      ),
  });
}

export function useWalletWithdrawal(payoutId: string) {
  return useQuery({
    queryKey: walletKeys.withdrawal(payoutId),
    queryFn: () => walletApi.getWithdrawal(payoutId),
    enabled: Boolean(payoutId),
  });
}

export function useAdminWalletPayouts(params: ListAdminWalletPayoutsParams = {}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  return useQuery({
    queryKey: adminWalletKeys.payouts({ ...params, page, pageSize }),
    queryFn: async () =>
      parsePage<UserPayoutRequest>(
        await adminWalletPayoutApi.list({ ...params, page, pageSize }),
      ),
  });
}

export function useAdminWalletPayout(payoutId: string) {
  return useQuery({
    queryKey: adminWalletKeys.payout(payoutId),
    queryFn: () => adminWalletPayoutApi.get(payoutId),
    enabled: Boolean(payoutId),
  });
}

export function useApproveWalletPayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminWalletPayoutApi.approve(id),
    onSuccess: () => {
      suppressNotificationToasts();
      toast.success(tt("toast.walletPayoutApproved"));
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.walletPayoutApproveFailed"))),
  });
}

export function useAdjustWalletBalance() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (body: AdjustWalletBody) =>
      adminWalletApi.adjust(body, idempotency.keyFor(body)),
    onSuccess: () => {
      idempotency.invalidate();
      // Page shows a detailed inline success alert — skip toast.
      suppressNotificationToasts();
      void qc.invalidateQueries({ queryKey: walletKeys.all });
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
      void qc.invalidateQueries({ queryKey: ["admin", "users"] }); // the picker shows each balance
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
      toast.error(walletErrorMessage(e, tt("toast.walletAdjustFailed")));
    },
  });
}

export function useRejectWalletPayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminWalletPayoutApi.reject(id, { reason }),
    onSuccess: () => {
      suppressNotificationToasts();
      toast.success(tt("toast.walletPayoutRejected"));
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.walletPayoutRejectFailed"))),
  });
}

export function useTransferFailedWalletPayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminWalletPayoutApi.transferFailed(id, { reason }),
    onSuccess: () => {
      suppressNotificationToasts();
      toast.success(tt("toast.walletPayoutTransferFailed"));
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("admin.common.failed"))),
  });
}

export function useProcessWalletPayout() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (id: string) =>
      adminWalletPayoutApi.process(
        id,
        idempotency.keyFor({ payoutId: id, action: "process" }),
      ),
    onSuccess: (res) => {
      idempotency.invalidate();
      suppressNotificationToasts();
      const spec = processToast(res);
      toast[spec.level](tt(spec.key));
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
      toast.error(walletErrorMessage(e, tt("toast.walletPayoutProcessFailed")));
    },
  });
}

/** SUPER_ADMIN manual resolution of a PROCESSING / PAID_UNRECONCILED payout. */
export function useResolveWalletPayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & ResolvePayoutBody) =>
      adminWalletPayoutApi.resolve(id, body),
    onSuccess: (res) => {
      suppressNotificationToasts();
      const spec = resolveToast(res);
      toast[spec.level](tt(spec.key));
      void qc.invalidateQueries({ queryKey: adminWalletKeys.all });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.walletPayoutResolveFailed"))),
  });
}

export function useMlmRanks(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: mlmKeys.ranks(),
    queryFn: () => adminMlmApi.ranks(),
    enabled: options?.enabled ?? true,
  });
}

/** Seller guide — public rate table without CONFIG_MLM. */
export function useSellerMlmRankConfigs(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: [...mlmKeys.ranks(), "seller"],
    queryFn: () => mlmApi.rankConfigs(),
    enabled: options?.enabled ?? true,
  });
}

export function useMonthlyCommissionOverview(
  monthsBack = 12,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: mlmKeys.monthlyOverview(monthsBack),
    queryFn: async () => {
      const res = await adminMlmApi.monthlyOverview({ monthsBack });
      const months = Array.isArray(res?.months) ? res.months : [];
      return { months };
    },
    enabled: options?.enabled ?? true,
  });
}

export function useQuarterlyGlobalOverview(
  quartersBack = 8,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: mlmKeys.quarterlyOverview(quartersBack),
    queryFn: async () => {
      const res = await adminMlmApi.quarterlyOverview({ quartersBack });
      const quarters = Array.isArray(res?.quarters) ? res.quarters : [];
      return { quarters };
    },
    enabled: options?.enabled ?? true,
  });
}

export function useSetMlmRank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: SetMlmRankBody }) =>
      adminMlmApi.setUserRank(userId, body),
    onSuccess: () => {
      // Admin MLM form shows okMsg inline — skip toast.
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.mlmRankUpdateFailed"))),
  });
}

export function useUpdateRankConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rank, body }: { rank: number; body: UpdateRankConfigBody }) =>
      adminMlmApi.updateRankConfig(rank, body),
    onSuccess: () => {
      toast.success(tt("toast.mlmRankConfigUpdated"));
      void qc.invalidateQueries({ queryKey: mlmKeys.ranks() });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.mlmRankConfigUpdateFailed"))),
  });
}

export function useCreateRankConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRankConfigBody) =>
      adminMlmApi.createRankConfig(body),
    onSuccess: (res) => {
      toast.success(tt("toast.mlmRankConfigCreated"));
      if (res && typeof res === 'object' && 'warning' in res && res.warning === 'NO_PROMOTION_RULE') {
        toast.warning(tt("toast.mlmRankNoPromotionRule"));
      }
      void qc.invalidateQueries({ queryKey: mlmKeys.ranks() });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.mlmRankConfigCreateFailed"))),
  });
}

export function usePromotionRules(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: [...mlmKeys.all, "promotion-rules"],
    queryFn: () => adminMlmApi.promotionRules(),
    enabled: options?.enabled ?? true,
  });
}

export function useCreatePromotionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePromotionRuleBody) =>
      adminMlmApi.createPromotionRule(body),
    onSuccess: () => {
      toast.success(tt("toast.promotionRuleCreated"));
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.promotionRuleFailed"))),
  });
}

export function useUpdatePromotionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdatePromotionRuleBody }) =>
      adminMlmApi.updatePromotionRule(id, body),
    onSuccess: () => {
      toast.success(tt("toast.promotionRuleUpdated"));
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.promotionRuleFailed"))),
  });
}

export function useDeletePromotionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => adminMlmApi.deletePromotionRule(id),
    onSuccess: () => {
      toast.success(tt("toast.promotionRuleDeleted"));
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
    },
    onError: (e) => toast.error(walletErrorMessage(e, tt("toast.promotionRuleFailed"))),
  });
}

export function useRunMonthlyCommissions() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (body?: { yearMonth?: string }) => {
      const payload = body ?? {};
      return adminMlmApi.runMonthly(
        payload,
        idempotency.keyFor({ action: "run-monthly", ...payload }),
      );
    },
    onSuccess: (data) => {
      idempotency.invalidate();
      toast.success(
        tt("toast.mlmMonthlyRan", {
          yearMonth: data?.yearMonth ?? "",
          timezone: data?.timezone ?? "GMT+8",
          periodStart: formatSettlementDayGmt8(data?.periodStart),
          periodEnd: formatSettlementDayGmt8(data?.periodEnd),
        }),
      );
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
      toast.error(walletErrorMessage(e, tt("toast.mlmMonthlyRunFailed")));
    },
  });
}

export function useRunQuarterlyGlobal() {
  const qc = useQueryClient();
  const idempotency = useMemo(() => createIdempotencyKeyStore(), []);
  return useMutation({
    mutationFn: (body?: { periodKey?: string; acceptCurrentRanks?: boolean }) => {
      const payload = body ?? {};
      return adminMlmApi.runQuarterly(
        payload,
        idempotency.keyFor({ action: "run-quarterly", ...payload }),
      );
    },
    onSuccess: (data) => {
      idempotency.invalidate();
      toast.success(
        tt("toast.mlmQuarterlyRan", {
          periodKey: data?.periodKey ?? "",
          timezone: data?.timezone ?? "GMT+8",
          periodStart: formatSettlementDayGmt8(data?.periodStart),
          periodEnd: formatSettlementDayGmt8(data?.periodEnd),
        }),
      );
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: (e) => {
      onWalletIdempotencyError(e, idempotency);
      // the page answers this one itself: a confirmation (Super Admin) or an explanation
      if (e instanceof ApiError && e.code === "GLOBAL_RANK_SNAPSHOT_MISSING") return;
      toast.error(walletErrorMessage(e, tt("toast.mlmQuarterlyRunFailed")));
    },
  });
}

export function useReconcileMlmRanks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body?: { userId?: string; limit?: number }) =>
      adminMlmApi.reconcileRanks(body),
    onSuccess: () => {
      // Admin MLM page renders reconcileOk inline — skip toast.
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.mlmReconcileFailed"))),
  });
}

export function useSetMlmReferrer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      body,
    }: {
      userId: string;
      body: SetMlmReferrerBody;
    }) => adminMlmApi.setUserReferrer(userId, body),
    onSuccess: () => {
      // Admin MLM form shows referrerOk inline — skip toast.
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.mlmReferrerUpdateFailed"))),
  });
}

export function useCommissionReport(yearMonth?: string) {
  return useQuery<CommissionReport>({
    queryKey: mlmKeys.commissionReport(yearMonth),
    queryFn: () => adminMlmApi.commissionReport(yearMonth ? { yearMonth } : {}),
  });
}

export function useMarkCommissionPeriodPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (yearMonth: string) => adminMlmApi.markPeriodPaid(yearMonth),
    onSuccess: () => {
      toast.success(tt("toast.commissionPeriodMarkedPaid"));
      void qc.invalidateQueries({ queryKey: mlmKeys.all });
      void qc.invalidateQueries({ queryKey: walletKeys.all });
    },
    onError: (e) =>
      toast.error(walletErrorMessage(e, tt("toast.commissionPeriodMarkFailed"))),
  });
}

export function useLoyaltyHistory(
  userId: string | null | undefined,
  monthsBack = 12,
  enabled = true,
) {
  return useQuery({
    queryKey: mlmKeys.loyaltyHistory(userId ?? "", monthsBack),
    queryFn: () =>
      adminMlmApi.loyaltyHistory(userId!, { monthsBack }),
    enabled: Boolean(enabled && userId),
  });
}
