import type { Role } from "@/lib/api/types";

/**
 * Which links the account menus show (UI-03, UI-16). Each rule is the guard of the page it leads to,
 * so nobody is offered a link that sends them back to the home page.
 */
const has = (roles: readonly Role[], ...any: Role[]) => any.some((r) => roles.includes(r));

/** /wallet (WalletDashboard guard) */
export const canUseWallet = (roles: readonly Role[]) => has(roles, "BUYER", "SELLER", "SUPER_ADMIN");
/** /mlm/network (WalletNetwork guard) */
export const canViewNetwork = (roles: readonly Role[]) =>
  has(roles, "BUYER", "SELLER", "ACCOUNTANT", "ADMIN", "SUPER_ADMIN");
/** /transactions, /sub-accounts, /refunds, and /seller/shop (app/seller/layout.tsx) */
export const isMember = (roles: readonly Role[]) => has(roles, "BUYER", "SELLER");
/** the shop application: POST /shops/apply takes a BUYER */
export const canOpenShop = (roles: readonly Role[]) => has(roles, "BUYER") && !has(roles, "SELLER");
/** /admin/rma: staff only. PROCESS_RMA is not enough, buyers and sellers hold it for their own orders. */
export const canReviewRma = (roles: readonly Role[]) => has(roles, "ADMIN", "SUPER_ADMIN", "CS", "WAREHOUSE");
