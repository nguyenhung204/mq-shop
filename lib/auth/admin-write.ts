import type { AuthUser } from "@/lib/api/types";

/**
 * Settings and dividend RATE writes are SUPER_ADMIN only on the API (CONFIG_SYS / CONFIG_MLM without an approval scope);
 * slot writes are ADMIN and SUPER_ADMIN (MANAGE_DIVIDEND_SLOTS). ACCOUNTANT reads only.
 * Fails closed when there is no user.
 */
export function canWriteSettings(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles?.includes("SUPER_ADMIN"));
}

/** Dividend RATES: SUPER_ADMIN only (CONFIG_MLM without an approval scope). */
export const canWriteDividend = canWriteSettings;

/** Dividend SLOTS (set and transfer): ADMIN and SUPER_ADMIN (MANAGE_DIVIDEND_SLOTS; customer Q4 "admin nhập / chuyển suất"). */
export function canWriteDividendSlots(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles?.some((r) => r === "ADMIN" || r === "SUPER_ADMIN"));
}

/** /admin/users needs VIEW_USERS: ADMIN and SUPER_ADMIN only (the account pickers fall back to known holders). */
export function canSearchUsers(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles?.some((r) => r === "ADMIN" || r === "SUPER_ADMIN"));
}

/** Edit of an order's payment date: SUPER_ADMIN only (CONFIG_SYS without an approval scope). */
export const canEditPaidAt = canWriteSettings;

/** Read of the paid-at history: CONFIG_SYS, so ADMIN and SUPER_ADMIN. */
export function canReadPaidAtHistory(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles?.some((r) => r === "ADMIN" || r === "SUPER_ADMIN"));
}

/** Create a sub-account for any account and discard a pending one: ADMIN / SUPER_ADMIN (CREATE_SUB_ACCOUNT_FOR). Reads also allow ACCOUNTANT. */
export function canCreateSubAccountFor(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.roles?.some((r) => r === "ADMIN" || r === "SUPER_ADMIN"));
}

/** Run the dividend settlement of a quarter: SUPER_ADMIN only (CONFIG_MLM without approval). ADMIN / ACCOUNTANT read. */
export const canRunDividendSettlement = canWriteSettings;
