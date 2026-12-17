export const topBarLinks = [
  { key: "aboutUs", href: "/about-us" },
  { key: "contactUs", href: "/contact-us" },
  { key: "faqs", href: "/faqs" },
] as const;

export const mainNav = [
  { key: "shop", href: "/shop", mega: "shop" },
  { key: "categories", href: "/shop", mega: "categories" },
  { key: "products", href: "/shop", mega: "products" },
] as const;

export const footerColumns = [
  {
    titleKey: "getToKnowUs",
    links: [
      { key: "aboutUs", href: "/about-us" },
      { key: "contactUs", href: "/contact-us" },
      { key: "privacyPolicy", href: "/privacy-policy" },
    ],
  },
  {
    titleKey: "ordersReturns",
    links: [
      { key: "trackOrder", href: "/orders" },
      { key: "returns", href: "/rma" },
      { key: "faqs", href: "/faqs" },
    ],
  },
] as const;
