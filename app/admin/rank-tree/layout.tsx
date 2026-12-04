import { redirect } from "next/navigation";

/** Hidden: the tree is built from the promotion rules with made-up members, not from real data. */
export default function RankTreeHiddenLayout(): never {
  redirect("/admin");
}
