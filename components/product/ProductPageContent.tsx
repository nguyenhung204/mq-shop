"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Heart, Mail } from "lucide-react";
import { Product } from "@/lib/data/products";
import { useDisplayMoney } from "@/components/providers/DisplayMoneyProvider";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { useWishlist } from "@/components/providers/WishlistProvider";
import { useFlyToCart } from "@/components/cart/FlyToCartProvider";
import { ProductActions } from "@/components/cart/ProductActions";
import { ProductShopCard } from "@/components/product/ProductShopCard";
import { ReviewList } from "@/components/reviews/ReviewList";
import { ReviewSummaryPanel } from "@/components/reviews/ReviewSummary";
import { ProductCarousel } from "@/components/ui/ProductCarousel";
import { SaleCountdown } from "@/components/ui/SaleCountdown";
import { Container, PageHero, Stars } from "@/components/ui/shared";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { useProductReviews, useProductReviewSummary } from "@/lib/queries/reviews";
import { getErrorMessage } from "@/lib/queries/utils";
import { categoryLabel } from "@/lib/api/categoryLabel";
import { useCatalogCategories } from "@/lib/queries/catalog";

const TAB_KEYS = [
  "product.tabDescription",
  "product.tabAdditional",
  "product.tabReviews",
  "product.tabShipping",
] as const;

function variantLabel(v: NonNullable<Product["variants"]>[number]): string {
  if (v.options && Object.keys(v.options).length > 0) {
    return Object.entries(v.options)
      .map(([k, val]) => `${k}: ${val}`)
      .join(" · ");
  }
  return v.sku;
}

function ProductReviewsTab({ productId }: { productId: string }) {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const { data: summary, isLoading: summaryLoading } = useProductReviewSummary(productId);
  const { data, isLoading, isError, error } = useProductReviews(productId, page, 10);
  const items = data?.items ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-6">
      {summaryLoading ? (
        <p className="text-sm text-mq-text-muted">{t("admin.common.loading")}</p>
      ) : summary ? (
        <ReviewSummaryPanel summary={summary} />
      ) : null}
      {isError ? (
        <div className="mq-alert mq-alert-error text-sm">
          {getErrorMessage(error, t("admin.common.failed"))}
        </div>
      ) : null}
      {isLoading ? (
        <p className="text-sm text-mq-text-muted">{t("admin.common.loading")}</p>
      ) : (
        <ReviewList items={items} />
      )}
      <PaginationBar page={page} meta={meta} onPageChange={setPage} />
    </div>
  );
}

export function ProductPageContent({
  product,
  related,
}: {
  product: Product;
  related: Product[];
}) {
  const { t, locale } = useLanguage();
  const { data: categories = [] } = useCatalogCategories();
  // categorySlug holds the category id for API products; there is no i18n key for it
  const category = categories.find((c) => c.id === product.categorySlug);
  const { formatDisplay } = useDisplayMoney();
  const { toggleItem, isInWishlist } = useWishlist();
  const { flyToWishlist } = useFlyToCart();
  const wished = isInWishlist(product.id);
  const [askOpen, setAskOpen] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const contactEmail = product.shop?.contactEmail?.trim() || null;
  const variants = product.variants ?? [];
  const [selectedId, setSelectedId] = useState(
    product.selectedVariantId || variants[0]?.id || "",
  );
  const [tab, setTab] = useState(0);

  const selected = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? variants[0],
    [variants, selectedId],
  );

  const galleryImages = useMemo(() => {
    const imgs =
      selected?.images && selected.images.length > 0
        ? selected.images
        : product.images && product.images.length > 0
          ? product.images
          : [product.image];
    return imgs.filter(Boolean);
  }, [selected, product.images, product.image]);

  const [activeIndex, setActiveIndex] = useState(0);

  // Reset to the first image whenever the selected variant's image set changes.
  useEffect(() => {
    setActiveIndex(0);
  }, [selected?.id]);

  const safeIndex = activeIndex >= galleryImages.length ? 0 : activeIndex;
  const displayImage = galleryImages[safeIndex] || product.image;

  const goToImage = (dir: -1 | 1) => {
    if (galleryImages.length <= 1) return;
    setActiveIndex((prev) => {
      const current = prev >= galleryImages.length ? 0 : prev;
      return (current + dir + galleryImages.length) % galleryImages.length;
    });
  };

  const displayPrice = selected?.price ?? product.price;
  const displayStock = selected?.availableStock ?? product.inStock;
  const outOfStock = displayStock <= 0;

  const cartProduct: Product = {
    ...product,
    price: displayPrice,
    image: displayImage,
    inStock: displayStock,
    selectedVariantId: selected?.id,
    features: outOfStock
      ? ["Out of stock"]
      : product.features.filter((f) => f !== "Out of stock"),
  };

  return (
    <>
      <PageHero
        title={product.name}
        breadcrumb={[
          { label: t("nav.shop"), href: "/shop" },
          ...(category
            ? [{ label: categoryLabel(category, locale ?? "en"), href: `/shop?category=${category.id}` }]
            : []),
          { label: product.name },
        ]}
      />
      <Container className="py-6 md:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_1fr] gap-8 lg:gap-12">
          <div className="mx-auto w-full max-w-[440px] lg:mx-0">
            <div
              data-mq-fly-source
              data-mq-product-gallery
              className="relative aspect-square mq-product-image-bg mq-product-media"
            >
              <Image
                key={displayImage}
                src={displayImage}
                alt={product.name}
                fill
                className="mq-product-media-img"
                sizes="(max-width:1024px) 90vw, 440px"
                quality={88}
                priority
              />
              {product.salePercent && (
                <span className="absolute top-4 left-4 mq-sale-badge z-10 shadow-sm">
                  -{product.salePercent}%
                </span>
              )}
              {outOfStock && product.displayMode === "OUT_OF_STOCK_WATERMARK" ? (
                <span className="absolute inset-0 z-10 flex items-center justify-center bg-black/35 text-white text-sm font-medium tracking-wide uppercase">
                  {t("product.outOfStock") || "Out of stock"}
                </span>
              ) : null}
              {galleryImages.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => goToImage(-1)}
                    className="mq-carousel-btn mq-icon-btn absolute left-3 top-1/2 -translate-y-1/2 z-10"
                    aria-label={t("product.prevImage") || "Previous image"}
                  >
                    <ChevronLeft size={20} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => goToImage(1)}
                    className="mq-carousel-btn mq-icon-btn absolute right-3 top-1/2 -translate-y-1/2 z-10"
                    aria-label={t("product.nextImage") || "Next image"}
                  >
                    <ChevronRight size={20} strokeWidth={1.5} />
                  </button>
                </>
              ) : null}
            </div>
            {galleryImages.length > 1 ? (
              <div className="flex gap-2 mt-2.5 overflow-x-auto pb-1">
                {galleryImages.map((img, i) => (
                  <button
                    key={img + i}
                    type="button"
                    onClick={() => setActiveIndex(i)}
                    className={`relative shrink-0 w-14 h-14 rounded-[var(--mq-radius-sm)] overflow-hidden border transition-colors ${
                      i === safeIndex
                        ? "border-mq-text"
                        : "border-mq-border hover:border-mq-text-muted"
                    }`}
                    aria-label={`${t("product.thumbnail") || "Image"} ${i + 1}`}
                  >
                    <Image
                      src={img}
                      alt={`${product.name} ${i + 1}`}
                      fill
                      className="object-cover"
                      sizes="56px"
                    />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div>
            <div className="flex flex-wrap gap-2 mb-4 text-xs">
              <span className="mq-badge mq-badge-teal">{t("product.badgeOriginal")}</span>
              <span className="mq-badge mq-badge-teal">{t("product.badgeBestPrice")}</span>
              <span className="mq-badge mq-badge-teal">{t("product.badgeFreeShipping")}</span>
            </div>
            <p className="text-xs text-mq-text-muted uppercase tracking-[0.15em] mb-2">
              {product.shop?.name || product.brand}
            </p>
            <h1 className="text-2xl md:text-[26px] font-sans text-mq-text mb-3">{product.name}</h1>
            <button
              type="button"
              className="flex items-center gap-3 mb-4 hover:opacity-80"
              onClick={() => setTab(2)}
            >
              <Stars rating={product.rating} />
              <span className="text-sm text-mq-text-muted">
                ({product.reviewCount} {t("product.reviews")})
              </span>
            </button>
            <div className="flex items-center gap-3 mb-6">
              <span className="text-2xl font-medium">{formatDisplay(displayPrice)}</span>
              {product.originalPrice && (
                <span className="text-lg text-mq-text-muted line-through">
                  {formatDisplay(product.originalPrice)}
                </span>
              )}
            </div>

            {variants.length > 0 ? (
              <div className="mb-6 space-y-2">
                <p className="text-sm font-medium text-mq-text">{t("product.options")}</p>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => {
                    const active = v.id === selected?.id;
                    const disabled = v.availableStock <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={disabled && variants.some((x) => x.availableStock > 0)}
                        onClick={() => setSelectedId(v.id)}
                        className={`px-3 py-1.5 text-xs border rounded-[var(--mq-radius-sm)] transition-colors ${
                          active
                            ? "border-mq-text bg-mq-text text-mq-surface dark:text-mq-surface"
                            : "border-mq-border text-mq-text hover:border-mq-text"
                        } ${disabled ? "opacity-50" : ""}`}
                      >
                        {variantLabel(v)}
                      </button>
                    );
                  })}
                </div>
                {selected ? (
                  <p className="text-xs text-mq-text-muted">
                    {selected.sku}
                    {" · "}
                    {selected.availableStock > 0
                      ? t("product.stockLeft", { count: String(selected.availableStock) })
                      : t("product.outOfStock")}
                  </p>
                ) : null}
              </div>
            ) : null}

            <ul className="space-y-2 mb-6 text-sm text-mq-text-secondary">
              {cartProduct.features.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-mq-gold mt-0.5 shrink-0" strokeWidth={2} />
                  {f}
                </li>
              ))}
            </ul>

            {product.salePercent && (
              <div className="bg-mq-surface-subtle p-4 mb-6 text-sm rounded-[var(--mq-radius-sm)] border border-mq-border">
                <p className="font-medium text-mq-accent-orange mb-1.5">
                  {t("product.saleEndsSoon")}
                </p>
                <SaleCountdown seed={product.id} />
              </div>
            )}

            {outOfStock ? (
              <p className="mq-alert mq-alert-error mb-6 text-sm">
                {t("product.outOfStock") || "Out of stock"}
              </p>
            ) : (
              <div data-mq-product-actions>
                <ProductActions product={cartProduct} />
              </div>
            )}

            {product.shop ? (
              <div className="mt-8 mb-2">
                <ProductShopCard shop={product.shop} />
              </div>
            ) : product.shopId ? (
              <div className="mt-8 mb-2">
                <ProductShopCard
                  shop={{
                    id: product.shopId,
                    name: t("product.sellerShop"),
                    logoUrl: null,
                  }}
                />
              </div>
            ) : null}

            <div className="mb-8 mt-6">
              <div className="flex gap-6 text-sm text-mq-text-secondary">
                <button
                  type="button"
                  className={`flex items-center gap-1.5 transition-colors ${
                    wished ? "text-mq-gold" : "hover:text-mq-text"
                  }`}
                  onClick={(e) => {
                    const willAdd = !wished;
                    toggleItem(cartProduct);
                    if (willAdd) flyToWishlist(displayImage, e.currentTarget);
                  }}
                  aria-pressed={wished}
                >
                  <Heart className="w-4 h-4" strokeWidth={1.5} fill={wished ? "currentColor" : "none"} />
                  {wished ? t("product.wishlisted") || t("nav.wishlist") : t("nav.wishlist")}
                </button>
                <button
                  type="button"
                  className={`flex items-center gap-1.5 transition-colors ${
                    askOpen ? "text-mq-gold" : "hover:text-mq-text"
                  }`}
                  onClick={() => setAskOpen((open) => !open)}
                  aria-expanded={askOpen}
                >
                  <Mail className="w-4 h-4" strokeWidth={1.5} />
                  {t("product.askUs")}
                </button>
              </div>
              {askOpen ? (
                <div className="mt-3 rounded-md border border-mq-border bg-mq-surface-subtle p-4 text-sm">
                  {contactEmail ? (
                    <>
                      <p className="text-mq-text-secondary mb-2">{t("product.askUsHint")}</p>
                      <div className="flex flex-wrap items-center gap-3">
                        <a
                          href={`mailto:${contactEmail}`}
                          className="font-medium text-mq-text hover:text-mq-gold break-all"
                        >
                          {contactEmail}
                        </a>
                        <button
                          type="button"
                          className="text-xs text-mq-text-secondary hover:text-mq-text"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(contactEmail);
                              setEmailCopied(true);
                              window.setTimeout(() => setEmailCopied(false), 2000);
                            } catch {
                              setEmailCopied(false);
                            }
                          }}
                        >
                          {emailCopied ? t("product.emailCopied") : t("product.copyEmail")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-mq-text-secondary">{t("product.askUsNoEmail")}</p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="border-t border-mq-border pt-6 space-y-3 text-sm text-mq-text-secondary">
              <p>{t("product.deliveryEstimate")}</p>
              <p>{t("product.freeShippingNote")}</p>
              <p className="text-xs text-mq-text-muted">{t("product.secureCheckout")}</p>
            </div>
          </div>
        </div>

        <div className="mt-16 border-t border-mq-border pt-10">
          <div className="flex gap-8 border-b border-mq-border mb-8 overflow-x-auto">
            {TAB_KEYS.map((key, i) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(i)}
                className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  i === tab
                    ? "border-mq-gold text-mq-text"
                    : "border-transparent text-mq-text-muted hover:text-mq-text"
                }`}
              >
                {t(key)}
              </button>
            ))}
          </div>
          {tab === 0 ? (
            <div className="prose prose-sm max-w-none text-mq-text-secondary">
              <p>{product.description}</p>
              <p className="mt-4">
                {t("product.stock")}: {displayStock} {t("product.unitsAvailable")}
                {selected ? ` · ${selected.sku}` : null}
              </p>
            </div>
          ) : null}
          {tab === 1 ? (
            <p className="text-sm text-mq-text-secondary">
              {t("product.reviewsPage.additionalInfo")}
            </p>
          ) : null}
          {tab === 2 ? <ProductReviewsTab productId={product.id} /> : null}
          {tab === 3 ? (
            <div className="text-sm text-mq-text-secondary space-y-2">
              <p>{t("product.deliveryEstimate")}</p>
              <p>{t("product.freeShippingNote")}</p>
            </div>
          ) : null}
        </div>

        {related.length > 0 && (
          <div className="mt-16">
            <h2 className="text-2xl md:text-3xl text-mq-text mb-8" data-aos="fade-up">
              {t("product.relatedTitle")}
            </h2>
            <ProductCarousel products={related} />
          </div>
        )}
      </Container>

      {/* Mobile Sticky Add to Cart Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-mq-surface/95 backdrop-blur-md border-t border-mq-border px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] flex items-center justify-between gap-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0">
          <p className="text-xs text-mq-text-muted truncate max-w-[150px] sm:max-w-[220px]">{product.name}</p>
          <p className="text-base font-bold text-mq-text">{formatDisplay(displayPrice)}</p>
        </div>
        <div className="shrink-0 flex items-center gap-2">
          {outOfStock ? (
            <span className="text-xs font-semibold uppercase text-red-500 bg-red-50 dark:bg-red-950/40 px-3 py-2 rounded-full border border-red-200 dark:border-red-800">
              {t("product.outOfStock") || "Out of stock"}
            </span>
          ) : (
            <button
              type="button"
              className="mq-btn mq-btn-primary text-xs py-2 px-5 rounded-full font-semibold shadow-md active:scale-95 transition-transform"
              onClick={() => {
                const actionsEl = document.querySelector('[data-mq-product-actions]');
                if (actionsEl) {
                  actionsEl.scrollIntoView({ behavior: "smooth", block: "center" });
                } else {
                  window.scrollTo({ top: 300, behavior: "smooth" });
                }
              }}
            >
              {t("common.addToCart")}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
