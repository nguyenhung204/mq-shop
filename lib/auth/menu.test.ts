import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/api/types";
import { canOpenShop, canReviewRma, canUseWallet, canViewNetwork, isMember } from "./menu";

const ALL: Role[] = ["BUYER", "SELLER", "WAREHOUSE", "CS", "ACCOUNTANT", "ADMIN", "SUPER_ADMIN"];
const allowed = (rule: (r: Role[]) => boolean) => ALL.filter((r) => rule([r]));
/** roles={[...]} of the page's own guard, read from its source: the menu and the page cannot drift apart. */
const guardOf = (file: string): Role[] => {
  const m = readFileSync(join(process.cwd(), file), "utf8").match(/<AuthGuard\s+roles=\{\[([^\]]*)\]\}/);
  return (m![1]!.match(/[A-Z_]+/g) as Role[]).sort((a, b) => ALL.indexOf(a) - ALL.indexOf(b));
};

describe("account menu links match the guard of the page they open (UI-03, UI-16)", () => {
  it.each([
    ["wallet", canUseWallet, "components/wallet/WalletDashboard.tsx"],
    ["network", canViewNetwork, "components/wallet/WalletNetwork.tsx"],
    ["transactions", isMember, "app/transactions/page.tsx"],
    ["sub-accounts", isMember, "app/sub-accounts/page.tsx"],
    ["refunds", isMember, "app/refunds/page.tsx"],
  ] as const)("%s", (_name, rule, file) => {
    expect(allowed(rule)).toEqual(guardOf(file));
  });

  it("returns review: staff only, never a buyer or a seller", () => {
    expect(allowed(canReviewRma)).toEqual(["WAREHOUSE", "CS", "ADMIN", "SUPER_ADMIN"]);
  });

  it("open a shop: a buyer without a shop; staff and sellers are not offered it", () => {
    expect(canOpenShop(["BUYER"])).toBe(true);
    expect(canOpenShop(["BUYER", "SELLER"])).toBe(false);
    expect(allowed(canOpenShop)).toEqual(["BUYER"]);
  });
});
