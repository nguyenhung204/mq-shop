"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AuthGuard } from "@/components/guards/AuthGuard";
import { SellerShell } from "@/components/seller/SellerShell";

export default function SellerLayout({ children }: { children: ReactNode }) {
  // UI-01: /seller/shop is where a BUYER applies for a shop, follows the review and applies again
  const onShopPage = /^\/seller\/shop(\/|$)/.test(usePathname());
  return (
    <AuthGuard roles={onShopPage ? ["BUYER", "SELLER"] : ["SELLER"]}>
      <SellerShell>{children}</SellerShell>
    </AuthGuard>
  );
}
