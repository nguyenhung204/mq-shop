import { describe, expect, it } from "vitest";
import { getTranslation } from "@/lib/i18n/get-translation";
import { localizeNotification } from "@/lib/notifications/localize";

/** MQ-08: the 12-month bonus is back (off by default on the server): its labels and notification must resolve. */
describe("12-month bonus texts", () => {
  const keys = [
    "wallet.commissionTypes.LOYALTY",
    "wallet.reasons.LOYALTY",
    "wallet.bonusGuide.loyaltyBody",
    "admin.settings.keys.loyaltyBonusEnabled.label",
    "admin.settings.keys.loyaltyBonusEnabled.description",
    "admin.mlm.commissionReport.loyalty",
    "admin.mlm.commissionReport.summaryLoyalty",
    "admin.mlm.creditedLoyalty",
  ];

  it.each(["vi", "en", "zh-TW"] as const)("%s has every label", (locale) => {
    for (const key of keys) expect(getTranslation(locale, key), key).not.toBe(key);
  });

  it("the credit notification is shown in the viewer's language", () => {
    const out = localizeNotification(
      { type: "COMMISSION_LOYALTY_CREDITED", title: "Server title", body: "Server body", meta: { amount: "28000" } },
      "vi",
    );
    expect(out.title).toBe("Thưởng trung thành");
  });
});
