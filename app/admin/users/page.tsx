"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, Trash2, Unlock } from "lucide-react";
import { adminApi } from "@/lib/api";
import type { AuthUser } from "@/lib/api/types";
import { formatPoints, parsePage } from "@/lib/api/utils";
import { isNegativeBalance } from "@/lib/wallet/display";
import { getErrorMessage } from "@/lib/queries/utils";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { AdminConfirmModal } from "@/components/admin/AdminConfirmModal";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminActions, AdminIconButton } from "@/components/admin/AdminIconButton";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { translateRoles, translateStatus } from "@/lib/i18n/status";
import { canLockUnlock, userStatusParam } from "@/lib/admin/user-status";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { TableSkeleton } from "@/components/ui/Skeleton";

type PendingUserAction = {
  userId: string;
  email: string;
  kind: "lock" | "delete";
};

function UsersInner() {
  const { t } = useLanguage();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<PendingUserAction | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "users", status, search, page],
    queryFn: async () =>
      parsePage<AuthUser>(
        await adminApi.users({
          page,
          pageSize: 10,
          status: userStatusParam(status),
          q: search.trim() || undefined,
        }),
      ),
  });

  const action = useMutation({
    mutationFn: async ({
      userId,
      kind,
    }: {
      userId: string;
      kind: "lock" | "unlock" | "delete";
    }) => {
      if (kind === "lock") return adminApi.lockUser(userId);
      if (kind === "unlock") return adminApi.unlockUser(userId);
      return adminApi.deleteUser(userId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      toast.success(t("admin.common.updated"));
      setPending(null);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const confirmCopy = useMemo(() => {
    if (!pending) return null;
    if (pending.kind === "lock") {
      return {
        title: t("admin.usersPage.confirmLockTitle"),
        description: t("admin.usersPage.confirmLockDesc", { email: pending.email }),
        confirmLabel: t("admin.common.lock"),
        tone: "warn" as const,
      };
    }
    return {
      title: t("admin.usersPage.confirmDeleteTitle"),
      description: t("admin.usersPage.confirmDeleteDesc", { email: pending.email }),
      confirmLabel: t("admin.common.delete"),
      tone: "danger" as const,
    };
  }, [pending, t]);

  const items = data?.items ?? [];
  const meta = data?.meta;

  return (
    <>
      <AdminPageHeader
        title={t("admin.users.title")}
        description={t("admin.users.description")}
        actions={
          <Link href="/admin/staff" className="mq-admin-btn mq-admin-btn-secondary">
            {t("admin.staff.title")}
          </Link>
        }
      />

      <div className="space-y-6">
        {isError && (
          <div className="mq-alert mq-alert-error">
            {getErrorMessage(error, t("admin.common.failed"))}
          </div>
        )}

        <div className="flex flex-wrap gap-3 items-center">
          <input
            className="mq-input max-w-xs"
            placeholder={t("admin.common.searchPlaceholder")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            className="mq-input max-w-xs"
            value={status}
            aria-label={t("admin.common.filterStatus")}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t("admin.common.allStatuses")}</option>
            <option value="ACTIVE">{translateStatus(t, "user", "ACTIVE")}</option>
            <option value="LOCKED">{translateStatus(t, "user", "LOCKED")}</option>
            <option value="PENDING_ACTIVATION">{translateStatus(t, "user", "PENDING_ACTIVATION")}</option>
          </select>
        </div>

        {isLoading ? (
          <TableSkeleton rows={6} cols={4} />
        ) : items.length === 0 ? (
          <p className="text-sm text-mq-text-muted">{t("admin.usersPage.empty")}</p>
        ) : (
          <div className="mq-table-wrap">
            <table className="w-full text-sm">
              <thead className="bg-mq-surface-subtle text-left text-xs uppercase tracking-wider text-mq-text-muted">
                <tr>
                  <th className="py-2.5 px-3">{t("admin.common.email")}</th>
                  <th className="py-2.5 px-3">{t("admin.common.name")}</th>
                  <th className="py-2.5 px-3">{t("admin.common.status")}</th>
                  <th className="py-2.5 px-3">{t("admin.common.roles")}</th>
                  <th className="py-2.5 px-3">{t("admin.common.region")}</th>
                  <th className="py-2.5 px-3 text-right">{t("admin.usersPage.walletBalance")}</th>
                  <th className="py-2.5 px-3" />
                </tr>
              </thead>
              <tbody>
                {items.map((u) => {
                  const isLocked = u.status === "LOCKED";
                  return (
                  <tr key={u.id} className="border-t border-mq-border hover:bg-mq-surface-subtle/50 transition-colors">
                    <td className="py-2.5 px-3 font-medium">{u.email}</td>
                    <td className="py-2.5 px-3">{u.fullName || "—"}</td>
                    <td className="py-2.5 px-3">{u.status ? translateStatus(t, "user", u.status) : "—"}</td>
                    <td className="py-2.5 px-3">{translateRoles(t, u.roles)}</td>
                    <td className="py-2.5 px-3">{u.regionCode ?? "—"}</td>
                    <td
                      className={`py-2.5 px-3 whitespace-nowrap text-right tabular-nums ${
                        isNegativeBalance(u.walletAvailableBalance) ? "text-red-600 dark:text-red-400 font-medium" : ""
                      }`}
                    >
                      {u.walletAvailableBalance == null ? "—" : formatPoints(u.walletAvailableBalance, t("common.pointUnit"))}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right">
                      <AdminActions>
                        <Link href={`/admin/accounts/${u.id}/sub-accounts`} className="mq-admin-btn mq-admin-btn-secondary text-xs">
                          {t("subAccounts.admin.open")}
                        </Link>
                        <AdminIconButton
                          label={t("admin.common.lock")}
                          icon={Lock}
                          tone="warn"
                          disabled={action.isPending || isLocked || !canLockUnlock(u.status)}
                          onClick={() =>
                            setPending({ userId: u.id, email: u.email, kind: "lock" })
                          }
                        />
                        <AdminIconButton
                          label={t("admin.common.unlock")}
                          icon={Unlock}
                          tone="approve"
                          disabled={action.isPending || !isLocked || !canLockUnlock(u.status)}
                          onClick={() => void action.mutateAsync({ userId: u.id, kind: "unlock" })}
                        />
                        <AdminIconButton
                          label={t("admin.common.delete")}
                          icon={Trash2}
                          tone="danger"
                          disabled={action.isPending}
                          onClick={() =>
                            setPending({ userId: u.id, email: u.email, kind: "delete" })
                          }
                        />
                      </AdminActions>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar page={page} meta={meta} onPageChange={setPage} />
      </div>

      {pending && confirmCopy ? (
        <AdminConfirmModal
          open
          title={confirmCopy.title}
          description={confirmCopy.description}
          confirmLabel={confirmCopy.confirmLabel}
          tone={confirmCopy.tone}
          busy={action.isPending}
          onClose={() => setPending(null)}
          onConfirm={async () => {
            await action.mutateAsync({ userId: pending.userId, kind: pending.kind });
          }}
        />
      ) : null}
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <AuthGuard
      roles={["ADMIN", "SUPER_ADMIN"]}
      permissions={["VIEW_USERS", "DELETE_ACCOUNT", "LOCK_USER", "UNLOCK_USER"]}
    >
      <UsersInner />
    </AuthGuard>
  );
}
