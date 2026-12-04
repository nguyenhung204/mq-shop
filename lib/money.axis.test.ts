import { describe, expect, it } from "vitest";
import { formatAxisAmount } from "./money";

describe("formatAxisAmount (logic sheet #30)", () => {
  it("shortens only exact thousands and millions, never with decimals", () => {
    expect([0, 500, 2500, 3000, 1_500_000, 2_000_000, 1_999.9].map(formatAxisAmount)).toEqual(["0", "500", "2,500", "3K", "1,500K", "2M", "1,999"]);
  });
});
