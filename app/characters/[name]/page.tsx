import Link from "next/link";
import characterArt from "../../../.assets/characters.png";
import { notFound } from "next/navigation";
import { Paperdoll, type DollSlot } from "@/components/paperdoll";
import {
  ACCESSORY_SLOTS,
  ARMOR_SLOTS,
  UTILITY_SLOTS,
  WEAPON_SLOTS,
  characterSheets,
  type SheetPiece,
} from "@/lib/character-sheet";
import type { StatPiece } from "@/lib/character-stats";
import { className, loadSpecializations } from "@/lib/character-display";
import { getDb } from "@/lib/db";
import { loadGearItems } from "@/lib/loadout";
import { snapshotMap } from "@/lib/snapshots";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

export default async function CharacterGearPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const active = await getActiveProfile();
  if (!active) notFound();
  const db = getDb();
  const snapshot = snapshotMap(profileFreshness(db, active.id).rows).get("characters");
  const wanted = safeDecode(name);
  const sheet = characterSheets(snapshot?.payload).find((character) => character.name === wanted);
  if (!sheet) {
    if (!snapshot?.payload) {
      return (
        <section className="mx-auto max-w-6xl">
          <Link href="/characters" className="text-sm text-brass underline underline-offset-4">
            Characters
          </Link>
          <p className="mt-4 text-lg text-mute">
            {snapshot?.error ?? "This character is still syncing."}
          </p>
        </section>
      );
    }
    notFound();
  }
  const specs = await loadSpecializations(db, sheet.specializationIds);
  const ids = sheet.equipment.flatMap((piece) => [piece.id, ...piece.upgrades, ...piece.infusions]);
  const items = await loadGearItems(db, ids);
  const spare = await spareTrinket(db, snapshot?.payload, sheet.name);
  const place = (order: readonly string[]) =>
    order.map((slot) => dollSlot(slot, sheet.equipment, items));

  return (
    <section className="mx-auto max-w-6xl">
      <Link href="/characters" className="text-sm text-brass underline underline-offset-4">
        Characters
      </Link>
      <h1 className="mt-3 font-display text-5xl text-paper md:hidden">{sheet.name}</h1>
      <p className="mt-1 text-fog">
        {[
          sheet.level === null ? null : `Lvl ${sheet.level}`,
          sheet.race,
          className(sheet.profession, sheet.specializationIds, specs),
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      <div className="relative mt-6">
        <img
          src={characterArt.src}
          alt=""
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-contain object-center opacity-50"
        />
        <div className="relative">
          <Paperdoll
            armor={place(ARMOR_SLOTS)}
            weapons={place(WEAPON_SLOTS)}
            accessories={place(ACCESSORY_SLOTS)}
            utility={place(UTILITY_SLOTS)}
            level={sheet.level}
            profession={sheet.profession}
            pieces={statPieces(sheet.equipment, items)}
            spare={spare}
          />
        </div>
      </div>
      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-panel p-5">
          <p className="text-xs tracking-[0.16em] text-brass uppercase">Equipment actions</p>
          <h2 className="mt-2 font-display text-3xl text-paper">Find or plan this gear</h2>
          <p className="mt-2 text-sm text-mute">
            Open any equipped item or upgrade in Find Item, or take it to Workshop to inspect
            verified uses and crafting routes.
          </p>
          <ul className="mt-4 grid max-h-80 gap-2 overflow-y-auto text-sm">
            {[...new Set(ids)].map((id) => {
              const item = items.get(id);
              const itemName = item?.name ?? `Item ${id}`;
              return (
                <li
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
                >
                  <span className="text-paper">{itemName}</span>
                  <span className="flex gap-3">
                    <Link
                      href={`/find-item?q=${encodeURIComponent(itemName)}`}
                      className="text-brass underline"
                    >
                      Find Item
                    </Link>
                    <Link
                      href={`/workshop?view=uses&q=${encodeURIComponent(itemName)}`}
                      className="text-brass underline"
                    >
                      Workshop
                    </Link>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="rounded-xl border border-line bg-panel p-5">
          <p className="text-xs tracking-[0.16em] text-brass uppercase">Story Journal</p>
          <h2 className="mt-2 font-display text-3xl text-paper">Spoiler-light checkpoint</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-fog">Current chapter</dt>
              <dd className="text-paper">
                Unknown — ArenaNet does not expose exact Story Journal position.
              </dd>
            </div>
            <div>
              <dt className="text-fog">Next checkpoint</dt>
              <dd className="text-paper">
                Player input required; only record the next action you choose to reveal.
              </dd>
            </div>
          </dl>
          <Link
            href="/explore/story-note"
            className="mt-5 inline-block rounded-md border border-brass px-3 py-2 text-sm text-brass"
          >
            Track a story checkpoint
          </Link>
        </section>
      </div>
    </section>
  );
}

async function spareTrinket(db: ReturnType<typeof getDb>, payload: unknown, name: string) {
  const raw = Array.isArray(payload)
    ? payload.find(
        (entry) =>
          entry && typeof entry === "object" && (entry as { name?: unknown }).name === name,
      )
    : null;
  const equipped = new Set(
    raw && typeof raw === "object" && Array.isArray((raw as { equipment?: unknown }).equipment)
      ? (raw as { equipment: { id?: unknown }[] }).equipment.flatMap((piece) =>
          typeof piece?.id === "number" ? [piece.id] : [],
        )
      : [],
  );
  const ids: number[] = [];
  const bags = raw && typeof raw === "object" ? (raw as { bags?: unknown }).bags : null;
  if (Array.isArray(bags)) {
    for (const bag of bags) {
      const inventory =
        bag && typeof bag === "object" ? (bag as { inventory?: unknown }).inventory : null;
      if (!Array.isArray(inventory)) continue;
      for (const slot of inventory) {
        const id = slot && typeof slot === "object" ? (slot as { id?: unknown }).id : null;
        if (typeof id === "number" && !equipped.has(id)) ids.push(id);
      }
    }
  }
  const items = await loadGearItems(db, ids);
  const found = [...items].find(
    ([, item]) => item.itemType === "Trinket" && Object.keys(item.attributes).length > 0,
  );
  return found ? { name: found[1].name, attributes: found[1].attributes } : null;
}

function statPieces(
  equipment: SheetPiece[],
  items: Awaited<ReturnType<typeof loadGearItems>>,
): StatPiece[] {
  return equipment.map((piece) => {
    const item = items.get(piece.id);
    return {
      slot: piece.slot,
      name: item?.name ?? `Item ${piece.id}`,
      attributes:
        piece.stats && Object.keys(piece.stats).length > 0 ? piece.stats : catalogAttributes(item),
      defense: item?.defense ?? null,
      detailType: item?.detailType ?? null,
      children: [...piece.upgrades, ...piece.infusions].map((id) => {
        const upgrade = items.get(id);
        return { name: upgrade?.name ?? `Item ${id}`, attributes: catalogAttributes(upgrade) };
      }),
    };
  });
}

function catalogAttributes(
  item: { attributes: Record<string, number>; defense: number | null } | undefined,
) {
  if (!item) return null;
  if (item.defense === null && Object.keys(item.attributes).length === 0) return null;
  return item.attributes;
}

function dollSlot(
  slot: string,
  equipment: SheetPiece[],
  items: Awaited<ReturnType<typeof loadGearItems>>,
): DollSlot {
  const piece = equipment.find((entry) => entry.slot === slot);
  if (!piece) {
    return {
      slot,
      id: null,
      name: null,
      icon: null,
      rarity: null,
      description: null,
      itemType: null,
      value: null,
      attributes: null,
      upgrades: [],
    };
  }
  const item = items.get(piece.id);
  return {
    slot,
    id: piece.id,
    name: item?.name ?? `Item ${piece.id}`,
    icon: item?.icon ?? null,
    rarity: item?.rarity ?? null,
    description: item?.description ?? null,
    itemType: item?.itemType ?? null,
    value: item?.vendorValue && item.vendorValue > 0 ? item.vendorValue : null,
    attributes: wornAttributes(piece.stats, item?.attributes),
    upgrades: [...piece.upgrades, ...piece.infusions].map((id) => {
      const upgrade = items.get(id);
      return {
        id,
        name: upgrade?.name ?? `Item ${id}`,
        icon: upgrade?.icon ?? null,
        rarity: upgrade?.rarity ?? null,
        description: upgrade?.description ?? null,
        itemType: upgrade?.itemType ?? null,
        value: upgrade?.vendorValue && upgrade.vendorValue > 0 ? upgrade.vendorValue : null,
        attributes: wornAttributes(null, upgrade?.attributes),
      };
    }),
  };
}

function safeDecode(name: string) {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function wornAttributes(
  selected: Record<string, number> | null,
  catalog: Record<string, number> | undefined,
) {
  const stats = selected && Object.keys(selected).length > 0 ? selected : (catalog ?? null);
  return stats && Object.keys(stats).length > 0 ? stats : null;
}
