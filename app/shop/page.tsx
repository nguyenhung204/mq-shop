import { Suspense } from "react";
import { ShopContent } from "./ShopContent";

export const metadata = {
  title: "Shop",
};

export default function ShopPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center" aria-busy="true">…</div>}>
      <ShopContent />
    </Suspense>
  );
}
