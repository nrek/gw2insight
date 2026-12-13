import Link from "next/link";
import { InventoryTable } from "@/components/inventory-table";
import { getDb } from "@/lib/db";
import { inventoryValues } from "@/lib/item-card";
import { getActiveProfile } from "@/lib/session";
import { inventoryView, profileFreshness } from "@/lib/view";

export default async function InventoryRedirect({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const profile = await getActiveProfile();
  const db = getDb();
  const freshness = profile ? profileFreshness(db, profile.id) : null;
  const inventory = profile ? inventoryView(db, freshness?.rows ?? [], "") : null;
  const values = inventory ? await inventoryValues(db, inventory.items) : new Map();

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-brass uppercase">Workshop</p>
          <h1 className="mt-2 font-display text-4xl text-paper md:hidden">
            Bags, Bank &amp; Materials
          </h1>
          <p className="mt-2 text-sm text-mute">
            Exact synced stacks across character bags, bank, material storage, and shared slots.
          </p>
        </div>
        <Link href="/workshop" className="text-sm text-brass underline">
          Back to Workshop
        </Link>
      </div>
      {!profile ? (
        <p className="mt-5 rounded-xl border border-line bg-panel p-4 text-mute">
          Choose an account profile to inspect personal item locations.
        </p>
      ) : inventory && inventory.items.length > 0 ? (
        <div className="mt-5">
          <InventoryTable
            initialQuery={q}
            items={inventory.items.map((item) => ({
              id: item.id,
              name: item.name,
              icon: item.icon,
              rarity: item.rarity,
              description: item.description,
              itemType: item.itemType,
              bags: item.bags,
              bank: item.bank,
              materials: item.materials,
              shared: item.shared,
              value: values.get(item.id) ?? null,
            }))}
          />
        </div>
      ) : (
        <p className="mt-5 text-mute">Nothing is available in the synced inventory sources.</p>
      )}
      {inventory && (inventory.unavailable.length > 0 || inventory.errors.length > 0) ? (
        <p className="mt-4 text-sm text-mute">
          Partial coverage: unavailable sources remain unknown and are never treated as empty.
        </p>
      ) : null}
    </section>
  );
}
