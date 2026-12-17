"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLanguage } from "@/components/providers/LanguageProvider";

const portals = [
  { href: "/", labelKey: "roleSwitcher.shop", match: (p: string) => p === "/" || p.startsWith("/shop") || p.startsWith("/product") || p.startsWith("/cart") || p.startsWith("/checkout") || p.startsWith("/orders") || p.startsWith("/transactions") },
  { href: "/seller", labelKey: "roleSwitcher.seller", role: "SELLER" as const, match: (p: string) => p.startsWith("/seller") },
  { href: "/admin", labelKey: "roleSwitcher.admin", roles: ["ADMIN", "SUPER_ADMIN", "ACCOUNTANT"] as const, match: (p: string) => p.startsWith("/admin") },
  { href: "/wallet", labelKey: "roleSwitcher.wallet", roles: ["BUYER", "SELLER", "SUPER_ADMIN"] as const, match: (p: string) => p.startsWith("/wallet") || p.startsWith("/mlm") },
];

export function RoleSwitcher() {
  const { user, hasRole, isAuthenticated } = useAuth();
  const pathname = usePathname();
  const { t } = useLanguage();

  if (!isAuthenticated || !user) return null;

  const visible = portals.filter((p) => {
    if ("role" in p && p.role) return hasRole(p.role);
    if ("roles" in p && p.roles) return p.roles.some((r) => hasRole(r));
    return true;
  });

  if (visible.length <= 1) return null;

  return (
    <div className="flex items-center gap-1 rounded-full border border-mq-border bg-mq-surface-subtle p-1">
      {visible.map((p) => {
        const active = p.match(pathname);
        return (
          <Link
            key={p.href}
            href={p.href}
            className={`px-3 py-1 text-[11px] font-medium uppercase tracking-wider rounded-full transition-colors ${
              active
                ? "bg-mq-text text-mq-surface"
                : "text-mq-text-muted hover:text-mq-text"
            }`}
          >
            {t(p.labelKey)}
          </Link>
        );
      })}
    </div>
  );
}
