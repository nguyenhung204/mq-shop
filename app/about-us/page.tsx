"use client";

import Image from "next/image";
import Link from "next/link";
import { miscImages } from "@/lib/images";
import { Container, PageHero } from "@/components/ui/shared";
import { useLanguage } from "@/components/providers/LanguageProvider";

export default function AboutPage() {
  const { t } = useLanguage();

  return (
    <>
      <PageHero title={t("aboutPage.title")} breadcrumb={[{ label: t("aboutPage.title") }]} />
      <Container className="py-12 md:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center mb-20">
          <div className="relative aspect-[4/3] bg-mq-surface-subtle overflow-hidden">
            <Image
              src={miscImages.about}
              alt=""
              fill
              className="object-cover"
              sizes="(max-width:1024px) 100vw, 50vw"
            />
          </div>
          <div>
            <h2 className="text-3xl md:text-[44px] text-mq-text mt-2 mb-6">
              {t("aboutPage.heading")}
            </h2>
            <p className="text-mq-text-secondary leading-relaxed mb-4">
              {t("aboutPage.paragraph1")}
            </p>
            <p className="text-mq-text-secondary leading-relaxed">
              {t("aboutPage.paragraph2")}
            </p>
          </div>
        </div>

        <div className="bg-mq-surface-subtle p-10 md:p-16 text-center">
          <h2 className="text-2xl md:text-3xl text-mq-text mb-4">
            {t("aboutPage.wantToKnowMore")}
          </h2>
          <p className="text-mq-text-secondary mb-6">
            {t("aboutPage.weLoveToHear")}
          </p>
          <Link href="/contact-us" className="mq-btn mq-btn-primary">
            {t("aboutPage.contactUs")}
          </Link>
        </div>
      </Container>
    </>
  );
}
