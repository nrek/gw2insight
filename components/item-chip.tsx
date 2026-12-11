import { ItemTip } from "@/components/item-tip";
import { rarityFrame, rarityText } from "@/lib/rarity";
import type { CatalogItem } from "@/lib/snapshots";

/**
 * Item name with its icon and the shared hover card. Use wherever an item id
 * is available next to a rendered name; `catalog` comes from `ensureItems`.
 */
export function ItemChip({
  id,
  name,
  catalog,
  prefix = "",
  suffix = "",
  size = 18,
  className = "",
}: {
  id: number;
  name: string;
  catalog: Map<number, CatalogItem>;
  prefix?: string;
  suffix?: string;
  size?: number;
  className?: string;
}) {
  const item = catalog.get(id);
  return (
    <ItemTip
      seed={{
        id,
        name,
        icon: item?.icon ?? null,
        rarity: item?.rarity ?? null,
        description: item?.description ?? null,
        itemType: item?.itemType ?? null,
      }}
    >
      <span className={`inline-flex min-w-0 items-center gap-1.5 align-middle ${className}`}>
        {item?.icon ? (
          <img
            src={item.icon}
            alt=""
            width={size}
            height={size}
            style={{ width: size, height: size, ...rarityFrame(item?.rarity) }}
            className="shrink-0 rounded-sm"
          />
        ) : null}
        <span className="min-w-0">
          {prefix}
          <span style={rarityText(item?.rarity)}>{name}</span>
          {suffix}
        </span>
      </span>
    </ItemTip>
  );
}
