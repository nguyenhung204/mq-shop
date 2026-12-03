"use client";

import { RmaApproveModal } from "@/components/admin/RmaApproveModal";
import { useAdminRmaDecision } from "@/lib/queries/orders";

/** Staff approve dialog (whole order only). Mounted only when `target` is set. */
export function RmaApproveFlow({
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
  const decision = useAdminRmaDecision();

  return (
    <RmaApproveModal
      open
      busy={decision.isPending}
      onClose={onClose}
      onConfirm={async () => {
        try {
          await decision.mutateAsync({ id: target.rmaId, decision: "APPROVED" });
          onClose();
        } catch {
          // the mutation shows the error; the dialog stays open
        }
      }}
    />
  );
}
