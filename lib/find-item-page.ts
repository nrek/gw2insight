import { getDb } from "@/lib/db";
import { locateItem, searchCatalog } from "@/lib/find-item";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

export { personalCoverage } from "@/lib/find-item";

export async function findItemLocations(query: string) {
  const db = getDb();
  const profile = await getActiveProfile();
  const rows = profile ? profileFreshness(db, profile.id).rows : [];
  const items = searchCatalog(db, query);
  return {
    profile,
    rows,
    results: items.map((item) => ({ item, locations: locateItem(rows, item.id) })),
  };
}
