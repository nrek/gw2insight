import { CharacterStats } from "@/components/character-stats";
import { ItemTip, type TipSeed } from "@/components/item-tip";
import { TipBubble } from "@/components/tip-bubble";
import type { StatPiece } from "@/lib/character-stats";
import { SLOT_LABELS } from "@/lib/character-sheet";
import { rarityFrame } from "@/lib/rarity";

export type DollUpgrade = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  value: number | null;
  attributes: Record<string, number> | null;
};

export type DollSlot = {
  slot: string;
  id: number | null;
  name: string | null;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  value: number | null;
  attributes: Record<string, number> | null;
  upgrades: DollUpgrade[];
};

export function Paperdoll({
  armor,
  weapons,
  accessories,
  utility,
  level,
  profession,
  pieces,
  spare = null,
}: {
  armor: DollSlot[];
  weapons: DollSlot[];
  accessories: DollSlot[];
  utility: DollSlot[];
  level: number | null;
  profession: string | null;
  pieces: StatPiece[];
  spare?: { name: string; attributes: Record<string, number> } | null;
}) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[auto_minmax(8rem,1fr)_330px]">
      <div className="order-2 flex gap-4 lg:order-1">
        <div className="flex flex-col gap-2">
          {weapons.map((slot) => (
            <GearSlot key={slot.slot} slot={slot} />
          ))}
        </div>
        <div className="flex flex-col gap-2">
          {armor.map((slot) => (
            <GearSlot key={slot.slot} slot={slot} />
          ))}
        </div>
      </div>
      <div className="order-3 min-w-0 lg:order-2" aria-hidden />
      <div className="order-1 w-full max-w-[330px] lg:order-3">
        <CharacterStats level={level} profession={profession} pieces={pieces} spare={spare} />
        <h2 className="mt-6 text-xs tracking-[0.16em] text-brass uppercase">Accessories</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {accessories.map((slot) => (
            <GearSlot key={slot.slot} slot={slot} compact />
          ))}
        </div>
        <h2 className="mt-6 text-xs tracking-[0.16em] text-brass uppercase">
          Aquatic gear and tools
        </h2>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {utility.map((slot) => (
            <GearSlot key={slot.slot} slot={slot} compact />
          ))}
        </div>
      </div>
    </div>
  );
}

function GearSlot({ slot, compact = false }: { slot: DollSlot; compact?: boolean }) {
  const label = SLOT_LABELS[slot.slot] ?? slot.slot;
  const box = compact ? "h-12 w-12" : "h-14 w-14";
  const icon = compact ? "h-10 w-10" : "h-12 w-12";
  return (
    <div className={compact ? "flex flex-col items-center gap-1" : "flex items-center gap-1"}>
      {slot.id === null ? (
        <div
          className={`group relative grid place-items-center bg-black ${box}`}
          style={slotFrame(slot.rarity)}
          aria-label={`${label} empty`}
        >
          <TipBubble>{label} empty</TipBubble>
        </div>
      ) : (
        <ItemTip seed={tipSeed(slot)} label={slot.name ? `${label}: ${slot.name}` : label}>
          <span
            className={`grid place-items-center bg-black ${box}`}
            style={slotFrame(slot.rarity)}
          >
            {slot.icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={slot.icon} alt="" className={icon} />
            ) : null}
          </span>
        </ItemTip>
      )}
      {slot.upgrades.length > 0 ? (
        <div className={compact ? "flex gap-0.5" : "flex flex-col gap-0.5"}>
          {slot.upgrades.map((upgrade) => (
            <ItemTip key={upgrade.id} seed={tipSeed(upgrade)} label={upgrade.name}>
              <span className="h-4 w-5 border border-white/50 bg-black">
                {upgrade.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={upgrade.icon} alt="" className="h-4 w-5 object-cover" />
                ) : null}
              </span>
            </ItemTip>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function tipSeed(item: {
  id: number | null;
  name: string | null;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  value: number | null;
  attributes: Record<string, number> | null;
}): TipSeed {
  return {
    id: item.id ?? 0,
    name: item.name ?? "Item",
    icon: item.icon,
    rarity: item.rarity,
    description: item.description,
    itemType: item.itemType,
    value: item.value,
    attributes: item.attributes,
  };
}

function slotFrame(rarity: string | null): React.CSSProperties {
  return rarityFrame(rarity, 2) ?? { border: "1px solid rgba(255, 255, 255, 0.4)" };
}
