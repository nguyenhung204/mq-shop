"use client";

import Link from "next/link";
import { Container, PageHero } from "@/components/ui/shared";
import { useLanguage } from "@/components/providers/LanguageProvider";

export default function ContactPage() {
  const { t } = useLanguage();

  const items = [
    {
      title: t("contactPage.productTitle"),
      text: t("contactPage.productText", { ask: t("product.askUs") }),
      link: { href: "/shop", label: t("nav.shop") },
    },
    {
      title: t("contactPage.orderTitle"),
      text: t("contactPage.orderText"),
      link: { href: "/orders", label: t("account.myOrders") },
    },
    { title: t("contactPage.companyTitle"), text: t("contactPage.companyText"), link: null },
  ];

  return (
    <>
      <PageHero title={t("contactPage.title")} breadcrumb={[{ label: t("contactPage.title") }]} />
      <Container className="py-12 md:py-20">
        <h2 className="text-2xl md:text-3xl text-mq-text text-center mb-12">
          {t("contactPage.getInTouch")}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          {items.map((item) => (
            <div key={item.title} className="border border-mq-border p-8">
              <h3 className="text-lg font-semibold text-mq-text mb-3">{item.title}</h3>
              <p className="text-sm text-mq-text-secondary">{item.text}</p>
              {item.link ? (
                <Link href={item.link.href} className="mq-btn mq-btn-outline mt-5 text-sm">
                  {item.link.label}
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      </Container>
    </>
  );
}
