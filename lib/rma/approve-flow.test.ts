import { describe, expect, it, vi } from "vitest";
import { sendRmaDecision } from "./approve-flow";

describe("sendRmaDecision", () => {
  it("approve never sends a refund amount (whole order only)", async () => {
    const approveRma = vi.fn().mockResolvedValue({});
    const rejectRma = vi.fn();
    await sendRmaDecision({ approveRma, rejectRma }, { id: "rma-1", decision: "APPROVED" });
    expect(JSON.parse(JSON.stringify(approveRma.mock.calls[0]![1]))).toEqual({});
    expect(rejectRma).not.toHaveBeenCalled();
  });
  it("reject goes to the reject route with a default note", async () => {
    const approveRma = vi.fn();
    const rejectRma = vi.fn().mockResolvedValue({});
    await sendRmaDecision({ approveRma, rejectRma }, { id: "r", decision: "REJECTED" });
    expect(rejectRma).toHaveBeenCalledWith("r", { note: "Rejected" });
    expect(approveRma).not.toHaveBeenCalled();
  });
});
