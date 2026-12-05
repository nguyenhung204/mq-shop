"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/SearchableSelect";
import { adminRefundCasesApi } from "@/lib/api/refund-cases";
import { useDebounce } from "@/lib/hooks/useDebounce";

/** Shop filter of the refund screens: search by name among the shops that have refund cases. */
export function CaseShopPicker({
  value,
  onChange,
  disabled,
  known = [],
}: {
  value: string;
  onChange: (shopId: string) => void;
  disabled?: boolean;
  /** Shops already on the page, so a shop chosen from a table row has a name. */
  known?: Array<{ id: string; name: string | null }>;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SearchableSelectOption | null>(null);
  const q = useDebounce(query.trim(), 300);
  const { data, isFetching } = useQuery({
    queryKey: ["admin", "refund-cases", "shops", q],
    queryFn: () => adminRefundCasesApi.shops(q),
  });
  const found = (data?.items ?? []).map((s) => ({ value: s.id, label: s.name }));
  const row = known.find((s) => s.id === value);

  return (
    <SearchableSelect
      options={query.trim() ? found : [{ value: "", label: t("admin.common.all") }, ...found]}
      value={value}
      selectedOption={picked?.value === value ? picked : row?.name ? { value: row.id, label: row.name } : null}
      onChange={(id) => {
        setPicked(found.find((o) => o.value === id) ?? null);
        onChange(id);
      }}
      aria-label={t("refundCases.filter.shopId")}
      placeholder={t("admin.common.all")}
      searchPlaceholder={t("refundCases.filter.shopSearch")}
      emptyText={t(isFetching ? "admin.common.working" : "refundCases.filter.shopNone")}
      onQueryChange={setQuery}
      filterLocally={false}
      disabled={disabled}
    />
  );
}
