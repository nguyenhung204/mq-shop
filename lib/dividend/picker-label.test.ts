import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SearchableSelect } from "@/components/ui/SearchableSelect";

const render = (value: string) =>
  renderToStaticMarkup(
    createElement(SearchableSelect, {
      options: [{ value: "other", label: "Other · other@x.test" }],
      selectedOption: { value: "u21", label: "Picked · picked@x.test" },
      value,
      onChange: () => {},
      placeholder: "Email or name",
    }),
  );

describe("server-search picker label", () => {
  it("keeps the chosen account's label when the result list no longer contains it", () => {
    expect(render("u21")).toContain("Picked · picked@x.test");
  });
  it("never shows a stale label for another value", () => {
    expect(render("")).toContain("Email or name");
    expect(render("")).not.toContain("picked@x.test");
  });
});
