"use client";

import Link from "next/link";
import { footerColumns } from "@/lib/data/navigation";
import { useLanguage } from "@/components/providers/LanguageProvider";

export function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="bg-mq-footer text-white mt-auto">
      <div className="mq-container py-16 md:py-20">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 md:gap-8">
          {footerColumns.map((col) => (
            <div key={col.titleKey}>
              <h4 className="text-lg mb-5 font-normal">{t(`footer.${col.titleKey}`)}</h4>
              <ul className="space-y-3">
                {col.links.map((link) => (
                  <li key={link.key}>
                    <Link
                      href={link.href}
                      className="text-sm text-white/70 hover:text-white transition-colors"
                    >
                      {t(`footer.${link.key}`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mq-container py-6 text-sm text-white/50">
          <p>{t("footer.copyright")}</p>
        </div>
      </div>
    </footer>
  );
}
