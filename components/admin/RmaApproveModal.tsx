"use client";

import { FormEvent, useEffect, useId } from "react";
import { useLanguage } from "@/components/providers/LanguageProvider";

type Props = {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
};

/** Confirm dialog of an RMA approval. Only the whole order can be refunded, so there is nothing to type. */
export function RmaApproveModal(props: Props) {
  if (!props.open) return null;
  return <RmaApproveForm {...props} />;
}

function RmaApproveForm({ busy = false, onClose, onConfirm }: Props) {
  const { t } = useLanguage();
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onConfirm();
  };

  return (
    <div className="mq-admin-modal-root" role="presentation">
      <button type="button" className="mq-admin-modal-backdrop" aria-label={t("admin.common.close")} disabled={busy} onClick={onClose} />
      <div className="mq-admin-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="mq-admin-modal-head" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          <h2 id={titleId} className="mq-admin-modal-title">
            {t("admin.rmaPage.approveModal.title")}
          </h2>
          <p className="mq-admin-modal-desc">{t("admin.rmaPage.approveModal.desc")}</p>
        </header>
        <form className="mq-admin-modal-body" onSubmit={submit} noValidate>
          <p className="text-xs">{t("admin.rmaPage.approveModal.fullNote")}</p>
          <div className="mq-admin-modal-actions">
            <button type="button" className="mq-btn mq-btn-outline" disabled={busy} onClick={onClose}>
              {t("admin.common.cancel")}
            </button>
            <button type="submit" className="mq-btn mq-btn-primary" disabled={busy}>
              {busy ? t("admin.common.working") : t("admin.rmaPage.approveModal.confirmFull")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
