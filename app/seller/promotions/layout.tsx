import { redirect } from "next/navigation";

/** Hidden for now (MQ-15): promotions are not applied to order prices yet. The page code stays for the next phase. */
export default function PromotionsHiddenLayout(): never {
  redirect("/seller");
}
