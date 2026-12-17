"use client";

import { getTranslation } from "@/lib/i18n/get-translation";
import { isLocale, LOCALE_STORAGE_KEY } from "@/lib/i18n/types";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // this page replaces the root layout, so there is no LanguageProvider to ask
  const saved = typeof window === "undefined" ? null : localStorage.getItem(LOCALE_STORAGE_KEY);
  const locale = isLocale(saved) ? saved : "en";
  return (
    <html lang={locale === "zh-TW" ? "zh-Hant" : locale} suppressHydrationWarning>
      <body className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-lg font-semibold">{getTranslation(locale, "toast.somethingWentWrong")}</h1>
        <p className="mt-2 text-sm opacity-70">{getTranslation(locale, "errorPage.hint")}</p>
        <button
          type="button"
          className="mt-6 rounded border px-4 py-2 text-sm"
          onClick={() => reset()}
        >
          {getTranslation(locale, "errorPage.retry")}
        </button>
      </body>
    </html>
  );
}
