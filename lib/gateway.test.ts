import { describe, expect, it } from "vitest";
import { gatewayLabel } from "./gateway";

const t = (key: string) => `[${key}]`;

describe("gatewayLabel", () => {
  it("never shows the seeded placeholder names", () => {
    for (const name of ["SEED_STUB", "SEED_STUB_V2"]) expect(gatewayLabel(name, t)).toBe("[admin.financeConfigs.gatewayStub]");
  });
  it("keeps a real gateway name", () => {
    expect(gatewayLabel("ECPay", t)).toBe("ECPay");
  });
});
