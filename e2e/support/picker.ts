import { expect, type Page } from "@playwright/test";

/** Search picker: open it, type, take the suggestion; the trigger keeps the chosen entry. */
export async function pickByTyping(page: Page, label: string, text: string) {
  const trigger = page.getByRole("button", { name: label, exact: true });
  await trigger.click();
  await page.getByRole("listbox").locator('input[type="search"]').fill(text);
  // an option reads "name · email" or just the name: match a whole part, "admin@…" must not take "superadmin@…"
  const match = new RegExp(`(^|· )${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  await page.getByRole("listbox").getByRole("option", { name: match }).click();
  await expect(trigger).toContainText(match);
}
