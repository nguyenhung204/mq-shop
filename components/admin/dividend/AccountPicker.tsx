"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/SearchableSelect";
import { adminApi } from "@/lib/api";
import type { AuthUser } from "@/lib/api/types";
import { parsePage } from "@/lib/api/utils";
import { useDebounce } from "@/lib/hooks/useDebounce";

function label(u: Pick<AuthUser, "email" | "fullName">): string {
  const name = u.fullName?.trim();
  return name ? `${name} · ${u.email}` : u.email;
}

export type AccountFilters = {
  /** Only accounts in this status. */
  status?: "ACTIVE";
  /** Also offer ADMIN / SUPER_ADMIN accounts. */
  includeStaff?: boolean;
};

/** Query options of the user search: a picker without search permission must never call /admin/users. */
export function pickerQueryOptions(search: boolean, q: string, filters: AccountFilters = {}) {
  const extra = filters.status || filters.includeStaff ? [filters] : [];
  return { enabled: search, queryKey: ["admin", "users", "dividend-picker", q, ...extra] as const };
}

/**
 * Current profile of one account (wallet balance, rank, referrer…). Keyed under ["admin","users"], so a change
 * that invalidates the user lists refreshes it too.
 */
export function useAccountById(userId: string | null | undefined): AuthUser | undefined {
  const { data } = useQuery({
    queryKey: ["admin", "users", "by-id", userId],
    enabled: Boolean(userId),
    queryFn: async () =>
      parsePage<AuthUser>(await adminApi.users({ q: userId!, includeStaff: true, page: 1, pageSize: 1 })).items.find(
        (u) => u.id === userId,
      ) ?? null,
  });
  return data ?? undefined;
}

/** Account picker backed by the admin user search (server-side filter by email / name). */
export function AccountPicker({
  value,
  onChange,
  ariaLabel,
  placeholder,
  disabled,
  required,
  known = [],
  search = true,
  emptyLabel,
  status,
  includeStaff,
  excludeId,
}: AccountFilters & {
  value: string;
  onChange: (userId: string, account?: AuthUser) => void;
  ariaLabel: string;
  placeholder: string;
  disabled?: boolean;
  required?: boolean;
  /** Accounts already known to the page (holders) so the selected one always has a label. */
  known?: Array<{ userId: string; email: string | null; fullName: string | null }>;
  /** Query /admin/users (needs VIEW_USERS: ADMIN / SUPER_ADMIN). Otherwise only `known` accounts are offered. */
  search?: boolean;
  /** For an optional filter: an entry that clears the selection, offered while nothing is typed. */
  emptyLabel?: string;
  /** An account that must not be offered. */
  excludeId?: string;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  // the search resets after a pick, so the chosen account may leave the result list
  const [picked, setPicked] = useState<SearchableSelectOption | null>(null);
  const q = useDebounce(query.trim(), 300);
  const { data, isFetching } = useQuery({
    ...pickerQueryOptions(search, q, { status, includeStaff }),
    queryFn: async () =>
      parsePage<AuthUser>(
        await adminApi.users({ page: 1, pageSize: 20, q: q || undefined, status, includeStaff: includeStaff || undefined }),
      ),
  });

  const options = useMemo<SearchableSelectOption[]>(() => {
    const map = new Map<string, SearchableSelectOption>();
    for (const k of known) {
      if (k.email) {
        map.set(k.userId, { value: k.userId, label: label({ email: k.email, fullName: k.fullName }), keywords: `${k.fullName ?? ""} ${k.email}` });
      }
    }
    for (const u of data?.items ?? []) {
      map.set(u.id, { value: u.id, label: label(u), keywords: `${u.fullName ?? ""} ${u.email}` });
    }
    if (excludeId) map.delete(excludeId);
    const all = [...map.values()];
    return emptyLabel && !query.trim() ? [{ value: "", label: emptyLabel }, ...all] : all;
  }, [data?.items, known, excludeId, emptyLabel, query]);

  return (
    <SearchableSelect
      options={options}
      value={value}
      selectedOption={picked}
      onChange={(id) => {
        setPicked(options.find((o) => o.value === id) ?? null);
        onChange(id, data?.items.find((u) => u.id === id));
      }}
      aria-label={ariaLabel}
      placeholder={placeholder}
      searchPlaceholder={placeholder}
      emptyText={t(isFetching ? "admin.common.working" : "admin.dsar.noUserFound")}
      onQueryChange={setQuery}
      filterLocally={false}
      disabled={disabled}
      required={required}
    />
  );
}
