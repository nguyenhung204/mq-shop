import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RmaApproveModal } from "@/components/admin/RmaApproveModal";
import { LanguageProvider } from "@/components/providers/LanguageProvider";

const render = (props: Partial<Parameters<typeof RmaApproveModal>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(
      LanguageProvider,
      null,
      createElement(RmaApproveModal, { open: true, onClose: () => {}, onConfirm: () => {}, ...props }),
    ),
  );

describe("RmaApproveModal (rendered)", () => {
  it("renders nothing when closed", () => {
    expect(render({ open: false })).toBe("");
  });
  it("has no amount field, only the full refund button", () => {
    const html = render();
    expect(html).not.toContain("<input");
    expect(html).toContain("admin.rmaPage.approveModal.fullNote");
    expect(html).toContain("admin.rmaPage.approveModal.confirmFull");
  });
  it("busy: submit is disabled so the approve cannot be sent twice", () => {
    const html = render({ busy: true });
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled|<button[^>]*disabled[^>]*type="submit"/);
    expect(html).toContain("admin.common.working");
  });
});
