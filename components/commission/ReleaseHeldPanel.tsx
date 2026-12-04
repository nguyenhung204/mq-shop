"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { adminMlmApi } from "@/lib/api/mlm";
import { formatMoney } from "@/lib/api/utils";
import { getErrorMessage } from "@/lib/queries/utils";

/** SUPER_ADMIN: release held commission into wallets (only while the server payout hold is off). */
export function ReleaseHeldPanel() {
  const { t } = useLanguage();
  const tr = (k: string, p?: Record<string, string>) => t(`admin.mlm.releaseHeld.${k}`, p);
  const [confirming, setConfirming] = useState(false);
  const qc = useQueryClient();
  const summary = useQuery({
    queryKey: ["commission-pending-summary"],
    queryFn: () => adminMlmApi.pendingPayoutSummary(),
  });
  const release = useMutation({
    mutationFn: () => adminMlmApi.flushPendingPayouts(),
    onSuccess: (r) => {
      toast.success(tr("done", { flushed: String(r.flushed), skipped: String(r.skipped) }));
      setConfirming(false);
    },
    onError: (e) => toast.error(getErrorMessage(e, t("admin.common.failed"))),
    // wallets and reports change too; refetch everything that is on screen
    onSettled: () => qc.invalidateQueries(),
  });

  const data = summary.data;
  const values = data ? { count: String(data.count), total: formatMoney(data.totalTwd) } : undefined;

  return (
    <section className="mq-admin-panel p-4 space-y-2" aria-label={tr("title")}>
      <h2 className="text-sm font-semibold">{tr("title")}</h2>
      {summary.isError ? (
        <div className="mq-alert mq-alert-error text-sm">{getErrorMessage(summary.error, t("admin.common.failed"))}</div>
      ) : null}
      {data ? (
        <>
          <p className="text-sm text-mq-text-secondary">{data.count ? tr("waiting", values) : tr("none")}</p>
          {data.held ? <p className="text-xs text-mq-text-muted">{tr("held")}</p> : null}
          <button
            type="button"
            className="mq-btn mq-btn-primary text-xs"
            disabled={data.held || data.count === 0 || release.isPending}
            onClick={() => setConfirming(true)}
          >
            {tr("button")}
          </button>
        </>
      ) : null}
      <ConfirmDialog
        open={confirming}
        tone="warn"
        title={tr("confirmTitle")}
        description={tr("confirmBody", values)}
        confirmLabel={tr("button")}
        busy={release.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          await release.mutateAsync();
        }}
      />
    </section>
  );
}
