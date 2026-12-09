import { redirect } from "next/navigation";

export default async function InventoryRedirect({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const params = new URLSearchParams();
  if (q) {
    params.set("view", "bags");
    params.set("q", q);
  } else {
    params.set("view", "uses");
  }
  redirect(`/workshop?${params.toString()}`);
}
