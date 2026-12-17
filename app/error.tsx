"use client";

import { useLanguage } from "@/components/providers/LanguageProvider";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="mq-container py-20 text-center">
      <h1 className="text-lg font-semibold">{t("toast.somethingWentWrong")}</h1>
      <p className="mt-2 text-sm text-mq-text-muted">{t("errorPage.hint")}</p>
      <button type="button" className="mq-btn mq-btn-primary mt-6" onClick={() => reset()}>
        {t("errorPage.retry")}
      </button>
    </div>
  );
}
