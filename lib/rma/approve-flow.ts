export type RmaDecisionVars = {
  id: string;
  decision: "APPROVED" | "REJECTED";
  note?: string;
};

type DecisionApi = {
  approveRma: (id: string, body: { note?: string }) => Promise<unknown>;
  rejectRma: (id: string, body: { note: string }) => Promise<unknown>;
};

/** What the decision mutation sends to the API. Approval never carries an amount: the whole order is refunded. */
export function sendRmaDecision(api: DecisionApi, vars: RmaDecisionVars): Promise<unknown> {
  if (vars.decision === "APPROVED") return api.approveRma(vars.id, { note: vars.note });
  return api.rejectRma(vars.id, { note: vars.note || "Rejected" });
}
