import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/lib/i18n/locales/en.json";
import vi from "@/lib/i18n/locales/vi.json";
import zh from "@/lib/i18n/locales/zh-TW.json";
import { footerColumns, mainNav, topBarLinks } from "@/lib/data/navigation";
import { parseListingSort } from "@/lib/queries/catalog";

const LOCALES = { en, vi, "zh-TW": zh };

/** UI-04, 05, 06, 08, 20: the template promised things the platform does not do. Keep them out of every language. */
describe("public content states only what the platform does", () => {
  const FALSE_CLAIMS =
    /Klarna|Afterpay|PayPal|Apple Pay|Google Pay|Mastercard|American Express|@mq\.com|New York|555\) 123|\b14[ -](?:day|ngày)|14 (?:天|ngày)|40 (?:countries|quốc gia|個國家)|free.?ship|免運|season sale|khuyến mãi|特賣/i;

  it.each(Object.entries(LOCALES))("%s: no false claim on the public pages", (_l, d) => {
    const { home, faqsPage, contactPage, privacyPage, aboutPage, footer, product } = d;
    for (const [name, section] of Object.entries({ home, faqsPage, contactPage, privacyPage, aboutPage, footer, product })) {
      expect(JSON.stringify(section).match(FALSE_CLAIMS)?.[0] ?? null, name).toBeNull();
    }
  });

  it.each(Object.entries(LOCALES))("%s: the return window is 7 days wherever it is stated", (_l, d) => {
    for (const s of [d.home.trustReturns, d.home.trustReturnsDesc, d.faqsPage.a1, d.faqsPage.returnsDesc, d.aboutPage.paragraph2]) {
      expect(s).toMatch(/7/);
    }
  });

  it("the page title and description are not the template's", () => {
    const src = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");
    expect(src).not.toMatch(/Curated|apparel|Lifestyle/i);
    expect(src).toContain("MQ Plaza");
  });
});

describe("header and footer links", () => {
  const links = [...topBarLinks, ...mainNav, ...footerColumns.flatMap((c) => [...c.links])];
  it.each(links.map((l) => [l.key, l.href]))("%s -> %s is a real page without a made-up sort", (_k, href) => {
    expect(existsSync(join(process.cwd(), "app", href, "page.tsx"))).toBe(true);
  });
  it("every label exists in the three languages", () => {
    for (const d of Object.values(LOCALES)) {
      for (const c of footerColumns) {
        expect((d.footer as Record<string, string>)[c.titleKey]).toBeTruthy();
        for (const l of c.links) expect((d.footer as Record<string, string>)[l.key], l.key).toBeTruthy();
      }
      for (const l of mainNav) expect((d.nav as Record<string, string>)[l.key], l.key).toBeTruthy();
    }
  });
});

describe("parseListingSort (UI-19)", () => {
  it("passes the two price sorts to the API and drops anything else", () => {
    expect(parseListingSort("price-low")).toBe("price-low");
    expect(parseListingSort("price-high")).toBe("price-high");
    for (const v of [null, "", "deals", "popular", "new"]) expect(parseListingSort(v)).toBeUndefined();
  });
});
