"use client";

import { RmaApproveModal } from "@/components/admin/RmaApproveModal";
import { useShopRmaAction } from "@/lib/queries/orders";

/** Seller approve dialog (whole order only). Mounted only while `target` is set. */
export function SellerRmaApproveFlow({
  target,
  onClose,
}: {
  target: { rmaId: string; orderId: string } | null;
  onClose: () => void;
}) {
  if (!target) return null;
  return <Flow key={target.rmaId} target={target} onClose={onClose} />;
}

function Flow({ target, onClose }: { target: { rmaId: string; orderId: string }; onClose: () => void }) {
  const action = useShopRmaAction();

  return (
    <RmaApproveModal
      open
      busy={action.isPending}
      onClose={onClose}
      onConfirm={async () => {
        try {
          await action.mutateAsync({ id: target.rmaId, action: "approve", orderId: target.orderId });
          onClose();
        } catch {
          // the mutation shows the error; the dialog stays open
        }
      }}
    />
  );
}
