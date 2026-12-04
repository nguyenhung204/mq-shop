"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adminOrdersApi } from "@/lib/api/orders";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { getErrorMessage } from "@/lib/queries/utils";

/** MQ-01: staff may attach a bill to a manual order (never required). */
export function ManualProofUpload({ orderId }: { orderId: string }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => adminOrdersApi.manualUploadProof(orderId, file),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success(t("toast.paymentProofUploaded"));
    },
    onError: (e) => toast.error(getErrorMessage(e, t("toast.paymentProofUploadFailed"))),
  });
  return (
    <label className="block pt-4 border-t border-mq-border text-sm">
      <span className="text-xs text-mq-text-muted">{t("admin.manualOrder.proof")}</span>
      <input
        type="file"
        accept="image/*"
        className="mq-input mt-1"
        disabled={upload.isPending}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload.mutate(file);
        }}
      />
    </label>
  );
}
