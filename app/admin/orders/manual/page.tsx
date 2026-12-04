"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { sellerApi } from "@/lib/api";
import type { ManualOrderBuyer, ManualOrderDateCheck, ManualOrderRequest } from "@/lib/api/orders";
import type { ApiProduct } from "@/lib/api/types";
import { formatMoney, parsePage } from "@/lib/api/utils";
import { useCheckManualOrderDate, useCreateManualOrder, useManualOrderBuyer } from "@/lib/queries/orders";
import { useAdminShops } from "@/lib/queries/admin";
import { manualDateWarnings, todayTaipei } from "@/lib/orders/manual-order";
import { isValidNationalPhone, splitStoredPhone, toE164 } from "@/lib/data/phone";
import { parseLocaleIntInput } from "@/lib/money";
import { useLanguage } from "@/components/providers/LanguageProvider";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { LedgerTwdNote } from "@/components/finance/LedgerTwdNote";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { AddressRegionFields } from "@/components/ui/AddressRegionFields";
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/SearchableSelect";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

type Line = { key: number; variantId: string; qty: string };

function ManualOrderForm() {
  const { t, locale } = useLanguage();

  const [query, setQuery] = useState("");
  const [buyer, setBuyer] = useState<ManualOrderBuyer | null>(null);
  const findBuyer = useManualOrderBuyer();

  const [shopId, setShopId] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 0, variantId: "", qty: "1" }]);

  const [fullName, setFullName] = useState("");
  const [phoneNational, setPhoneNational] = useState("");
  const [phoneDialCountry, setPhoneDialCountry] = useState("TW");
  const [country, setCountry] = useState("TW");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [line1, setLine1] = useState("");

  const [shippingFee, setShippingFee] = useState("");
  const [completionDate, setCompletionDate] = useState(() => todayTaipei());
  const [reason, setReason] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState<{ body: ManualOrderRequest; warnings: string[] } | null>(null);
  const [created, setCreated] = useState<{ id: string; code: string } | null>(null);

  const checkDate = useCheckManualOrderDate();
  const createOrder = useCreateManualOrder();

  const { data: shopsPage } = useAdminShops("APPROVED", 1, 100);
  const shops = shopsPage?.items ?? [];

  const { data: productsPage } = useQuery({
    queryKey: ["admin", "manual-order", "products", shopId],
    queryFn: async () =>
      parsePage<ApiProduct>(await sellerApi.products({ shopId, status: "ACTIVE", page: 1, pageSize: 100 })),
    enabled: Boolean(shopId),
  });
  const variantOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (productsPage?.items ?? []).flatMap((p) => {
        const title = p.title || p.name || p.id;
        return (p.variants ?? []).map((v) => {
          const stock = typeof v.availableStock === "number" ? ` · ${v.availableStock}` : "";
          return {
            value: v.id,
            label: `${title} — ${v.sku} · ${formatMoney(v.sellingPrice)}${stock}`,
            group: title,
            keywords: `${title} ${v.sku}`,
          };
        });
      }),
    [productsPage?.items],
  );

  const onFindBuyer = async () => {
    setBuyer(null);
    setCreated(null);
    if (!query.trim()) return;
    const found = await findBuyer.mutateAsync(query.trim()).catch(() => null);
    if (!found) return;
    setBuyer(found);
    const last = found.lastShippingAddress;
    const nextCountry = last?.country ?? found.regionCode ?? "TW";
    setFullName(last?.fullName ?? found.fullName ?? "");
    setCountry(nextCountry);
    setPhoneDialCountry(nextCountry);
    setPhoneNational(splitStoredPhone(last?.phone, nextCountry));
    setCity(last?.city ?? "");
    setDistrict(last?.district ?? "");
    setLine1(last?.line1 ?? "");
  };

  const setLine = (key: number, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  /** The request body, or the key of the first thing that is missing. */
  const buildBody = (): ManualOrderRequest | string => {
    if (!buyer || buyer.status !== "ACTIVE") return "admin.manualOrder.needBuyer";
    const items: ManualOrderRequest["items"] = [];
    for (const line of lines) {
      const qty = parseLocaleIntInput(line.qty, { locale, min: 1, max: 9999, allowZero: false });
      if (!line.variantId || !qty.ok) return "admin.manualOrder.needLines";
      items.push({ variantId: line.variantId, quantity: qty.value });
    }
    if (!fullName.trim() || !line1.trim() || !city.trim() || !isValidNationalPhone(phoneDialCountry, phoneNational)) {
      return "admin.manualOrder.needAddress";
    }
    let fee: number | undefined;
    if (shippingFee.trim()) {
      const parsed = parseLocaleIntInput(shippingFee, { locale, min: 0, max: 1_000_000, allowZero: true });
      if (!parsed.ok) return "admin.manualOrder.badFee";
      fee = parsed.value;
    }
    if (!completionDate) return "admin.manualOrder.needDate";
    if (reason.trim().length < 3) return "admin.manualOrder.needReason";
    return {
      buyerId: buyer.id,
      items,
      shippingAddress: {
        fullName: fullName.trim(),
        phone: toE164(phoneDialCountry, phoneNational),
        line1: line1.trim(),
        city,
        district: district || undefined,
        country,
      },
      completionDate,
      reason: reason.trim(),
      ...(fee === undefined ? {} : { shippingFee: fee }),
    };
  };

  const save = async (body: ManualOrderRequest) => {
    const order = await createOrder.mutateAsync({ body, proof });
    setPending(null);
    setCreated({ id: order.id, code: order.code });
    // keep the shop for the next one, clear what belongs to this order
    setBuyer(null);
    setQuery("");
    setLines([{ key: 0, variantId: "", qty: "1" }]);
    setShippingFee("");
    setReason("");
    setProof(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreated(null);
    const body = buildBody();
    if (typeof body === "string") {
      setFormError(t(body));
      return;
    }
    setFormError("");
    const check: ManualOrderDateCheck | null = await checkDate.mutateAsync(body.completionDate).catch(() => null);
    if (!check) return;
    const warnings = manualDateWarnings(check, t);
    if (warnings.length) setPending({ body, warnings });
    else await save(body).catch(() => {});
  };

  const busy = checkDate.isPending || createOrder.isPending;

  return (
    <>
      <AdminPageHeader title={t("admin.nav.manualOrder")} description={t("admin.manualOrder.description")} />
      <LedgerTwdNote className="mb-4" />

      {created ? (
        <p className="mq-alert mb-4 text-sm" role="status">
          {t("admin.manualOrder.created", { code: created.code })}{" "}
          <Link href={`/orders/${created.id}`} className="underline">
            {t("admin.manualOrder.open")}
          </Link>
        </p>
      ) : null}

      <form className="mq-admin-panel p-5 grid sm:grid-cols-2 gap-3" onSubmit={(e) => void onSubmit(e)} noValidate>
        <div className="sm:col-span-2 flex flex-wrap gap-2">
          <input
            className="mq-input flex-1 min-w-[14rem]"
            value={query}
            aria-label={t("admin.manualOrder.buyerQuery")}
            placeholder={t("admin.manualOrder.buyerQuery")}
            onChange={(e) => {
              setQuery(e.target.value);
              setBuyer(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void onFindBuyer();
            }}
          />
          <button
            type="button"
            className="mq-btn mq-btn-outline"
            disabled={findBuyer.isPending}
            onClick={() => void onFindBuyer()}
          >
            {t("admin.manualOrder.findBuyer")}
          </button>
        </div>
        {buyer ? (
          <p className="sm:col-span-2 text-sm" data-testid="manual-buyer">
            {buyer.fullName ?? "—"} · {buyer.email} · {buyer.regionCode ?? "—"}
            {buyer.status !== "ACTIVE" ? (
              <span className="mq-badge mq-badge-orange ml-2">{t("admin.manualOrder.buyerInactive")}</span>
            ) : null}
          </p>
        ) : null}

        <select
          className="mq-input sm:col-span-2"
          value={shopId}
          aria-label={t("admin.common.shop")}
          onChange={(e) => {
            setShopId(e.target.value);
            setLines([{ key: 0, variantId: "", qty: "1" }]);
          }}
        >
          <option value="">{t("admin.manualOrder.chooseShop")}</option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        {lines.map((line, index) => (
          <div key={line.key} className="sm:col-span-2 flex flex-wrap gap-2" data-testid="manual-line">
            <div className="flex-1 min-w-[14rem]">
              <SearchableSelect
                options={variantOptions}
                value={line.variantId}
                disabled={!shopId}
                aria-label={`${t("admin.ordersPage.productVariant")} ${index + 1}`}
                placeholder={t("admin.ordersPage.searchProduct")}
                searchPlaceholder={t("admin.ordersPage.searchProductHint")}
                onChange={(variantId) => setLine(line.key, { variantId })}
              />
            </div>
            <input
              className="mq-input w-24"
              inputMode="numeric"
              value={line.qty}
              aria-label={`${t("admin.ordersPage.quantity")} ${index + 1}`}
              onChange={(e) => setLine(line.key, { qty: e.target.value })}
            />
            <button
              type="button"
              className="mq-btn mq-btn-outline"
              disabled={lines.length === 1}
              aria-label={`${t("admin.manualOrder.removeLine")} ${index + 1}`}
              onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="mq-btn mq-btn-outline text-xs sm:col-span-2 justify-self-start"
          disabled={lines.length >= 50}
          onClick={() => setLines((all) => [...all, { key: all[all.length - 1].key + 1, variantId: "", qty: "1" }])}
        >
          <Plus className="h-4 w-4" aria-hidden /> {t("admin.manualOrder.addLine")}
        </button>

        <input
          className="mq-input"
          value={fullName}
          aria-label={t("admin.ordersPage.fullName")}
          placeholder={t("admin.ordersPage.fullName")}
          onChange={(e) => setFullName(e.target.value)}
        />
        <CountrySelect
          className="mq-input"
          value={country}
          onValueChange={(next) => {
            setCountry(next);
            setCity("");
            setDistrict("");
          }}
          aria-label={t("admin.ordersPage.country")}
        />
        <div className="sm:col-span-2">
          <PhoneInput
            dialCountry={phoneDialCountry}
            onDialCountryChange={setPhoneDialCountry}
            value={phoneNational}
            onChange={setPhoneNational}
          />
        </div>
        <AddressRegionFields
          countryCode={country}
          city={city}
          district={district}
          onCityChange={setCity}
          onDistrictChange={setDistrict}
        />
        <input
          className="mq-input sm:col-span-2"
          value={line1}
          aria-label={t("admin.ordersPage.addressLine")}
          placeholder={t("admin.ordersPage.addressLine")}
          onChange={(e) => setLine1(e.target.value)}
        />

        <label className="block text-sm">
          <span className="text-xs text-mq-text-muted">{t("admin.manualOrder.completionDate")}</span>
          <input
            className="mq-input mt-1 w-full"
            type="date"
            value={completionDate}
            onChange={(e) => setCompletionDate(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="text-xs text-mq-text-muted">{t("admin.manualOrder.shippingFee")}</span>
          <input
            className="mq-input mt-1 w-full"
            inputMode="numeric"
            value={shippingFee}
            placeholder={buyer ? String(buyer.defaultShippingFee) : ""}
            onChange={(e) => setShippingFee(e.target.value)}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-xs text-mq-text-muted">{t("admin.manualOrder.reason")}</span>
          <textarea
            className="mq-input mt-1 w-full"
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-xs text-mq-text-muted">{t("admin.manualOrder.proof")}</span>
          <input
            key={created?.id ?? "new"}
            className="mq-input mt-1 w-full"
            type="file"
            accept="image/*"
            onChange={(e) => setProof(e.target.files?.[0] ?? null)}
          />
        </label>

        {formError ? (
          <p className="sm:col-span-2 text-sm text-red-600 dark:text-red-400" role="alert">
            {formError}
          </p>
        ) : null}
        <button className="mq-btn mq-btn-primary sm:col-span-2" disabled={busy}>
          {busy ? t("confirm.working") : t("admin.manualOrder.save")}
        </button>
      </form>

      <ConfirmDialog
        open={Boolean(pending)}
        title={t("admin.manualOrder.confirmTitle")}
        description={pending?.warnings.join(" ")}
        confirmLabel={t("admin.manualOrder.confirmSave")}
        tone="warn"
        busy={createOrder.isPending}
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (pending) await save(pending.body);
        }}
      />
    </>
  );
}

export default function AdminManualOrderPage() {
  return (
    <AuthGuard roles={["ADMIN", "SUPER_ADMIN"]} permissions={["CREATE_ORDER"]}>
      <ManualOrderForm />
    </AuthGuard>
  );
}
