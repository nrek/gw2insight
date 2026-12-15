import { readCharacterContext } from "@/lib/character-context";
import { inventoryBags } from "@/lib/holdings";
import { InventoryTable } from "@/components/inventory-table";
import { getDb } from "@/lib/db";
import { inventoryValues } from "@/lib/item-card";
import { getActiveProfile } from "@/lib/session";
import { inventoryView, profileFreshness } from "@/lib/view";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q = "" } = await searchParams;
  const profile = await getActiveProfile();
  const db = getDb();
  if (!profile) return <p className="text-mute">Choose a profile to view inventory.</p>;
  const { rows } = profileFreshness(db, profile.id);
  const inventory = inventoryView(db, rows, "");
  const { characters, missing, owners } = inventoryBags(
    rows.find((row) => row.resource === "characters")?.payload,
  );
  const { characterName } = readCharacterContext(db, profile.id);
  const selected = characterName && characters.includes(characterName) ? characterName : "";
  const values = inventory.items.length
    ? await inventoryValues(db, inventory.items)
    : new Map<number, number | null>();
  const query = Array.isArray(q) ? (q[0] ?? "") : q;

  return (
    <InventoryTable
      key={JSON.stringify([profile.id, selected, query])}
      initialQuery={query}
      selected={selected}
      characters={characters}
      missing={missing}
      partial={inventory.unavailable.length > 0 || inventory.errors.length > 0}
      items={inventory.items.map((item) => ({
        id: item.id,
        name: item.name,
        rarity: item.rarity,
        icon: item.icon,
        description: item.description,
        itemType: item.itemType,
        bags: item.bags,
        bank: item.bank,
        materials: item.materials,
        shared: item.shared,
        owners: owners.get(item.id) ?? [],
        value: values.get(item.id) ?? null,
      }))}
    />
  );
}
