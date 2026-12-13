import { redirect } from "next/navigation";

export default async function FindItemPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  redirect(query ? `/inventory?q=${encodeURIComponent(query)}` : "/inventory");
}
