import type { CostComponent, CurrencyDefinition, EarningSource } from "./marketplace-catalog";
import type { WalletState } from "./wishlist";

// Item IDs and icons from /v2/items. Each entry is also a vendor cost in the catalog.
// Keep ordinary crafting ingredients out of Balances.
const rewards = [
  [46682, "Crystalline Ore", "/1BE52D559C4196100120ADF3E91AC0CC08F4FEF2/631469.png", "Heart of Maguuma", "Dragon's Stand", "Open Noxious Pods with machetes"],
  [69434, "Bottle of Airship Oil", "/0ECB0DB23BF2E0F0FE2103044D5AB06748772CB8/1204962.png", "Heart of Maguuma", "Verdant Brink", "Open Airship Cargo with crowbars"],
  [69432, "Pile of Auric Dust", "/FDC53CC11B9AB85DB076EDB07AF3D274BF47BC3D/1204963.png", "Heart of Maguuma", "Auric Basin", "Open Exalted Chests with Exalted Keys"],
  [69392, "Ley Line Spark", "/C4676E0C0FAEB44FB538EFEA4E36F39B012E1A06/1204970.png", "Heart of Maguuma", "Tangled Depths", "Open Crystallized Supply Caches with Chak Acid"],
  [72205, "Chak Egg", "/4A58480BE6669B605E909F44EAE64896DB030CDD/62389.png", "Heart of Maguuma", "Tangled Depths", "Open Crystallized Supply Caches with Chak Acid"],
  [79280, "Blood Ruby", "/0DA92F9059C30EF00DBC6CB0D233F235E17F12DD/1465570.png", "Heart of Maguuma", "Bloodstone Fen", "Mine Bloodstone Crystals"],
  [79469, "Petrified Wood", "/EC4BA02B3BFEE603551B53BBF5305679AE700776/1493259.png", "Ring of Fire", "Ember Bay", "Gather from Petrified Stumps"],
  [79899, "Fresh Winterberry", "/414B0D0E3E38F73EC360C5BAE8A1DE98D324DCE6/1601463.png", "Shiverpeak Mountains", "Bitterfrost Frontier", "Gather from Winterberry Bushes"],
  [80332, "Jade Shard", "/B3D1DB6458480968B2FC0C0115476EC892CD0555/1633883.png", "Kryta", "Lake Doric", "Mine Jade Fragments"],
  [81127, "Fire Orchid Blossom", "/D667F038D601D31EC35F08E96EB1C832026E3A21/1677062.png", "Ring of Fire", "Draconis Mons", "Gather from Primordial Orchids"],
  [81706, "Orrian Pearl", "/F3B0E4096379AA58AFC6CE1ED1FBC5B015C40840/1729789.png", "Ruins of Orr", "Siren's Landing", "Gather from Orrian Oysters"],
  [86069, "Kralkatite Ore", "/380A7E3B250B050C2C39B1106CA39AED65C8396B/1894933.png", "Crystal Desert", "Domain of Istan", "Complete local renown hearts and trade with heart vendors"],
  [86977, "Difluorite Crystal", "/3148F3239A104D6C7CE4F65DB41BAAB16039C81E/1947318.png", "Crystal Desert", "Sandswept Isles", "Mine Difluorite Crystals"],
  [87645, "Inscribed Shard", "/F5D7B94E53F8B380497CADDE2A562222B30EB793/1998867.png", "Crystal Desert", "Domain of Kourna", "Open Kournan Supply Caches"],
  [88955, "Lump of Mistonium", "/0D75705348E1AE54CF0679FA65C24E0739A3B79F/2038791.png", "Crystal Desert", "Jahai Bluffs", "Gather from Mistonium nodes"],
  [89537, "Branded Mass", "/0C2FD403DACFABF74B9E3824914FB60B3C285804/2083245.png", "Crystal Desert", "Thunderhead Peaks", "Mine Branded Masses"],
  [90783, "Mistborn Mote", "/E76806D6DF4E27C70EA70A9FAC1F0D036C18659E/2140686.png", "Crystal Desert", "Dragonfall", "Gather from Mistborn nodes"],
  [92272, "Eternal Ice Shard", "/D40CAAE1BEE9C8B3606534F501A244E5E3149852/2220776.png", "Shiverpeak Mountains", "Bjora Marches", "Mine Eternal Ice nodes"],
  [94163, "Prismaticite Crystal", "/9DDB1C7505A90302C2071E1A680C0057B900C62C/2351828.png", "", "", "Complete Dragon Response Missions"],
  [19976, "Mystic Coin", "/AB0317DF5B0E1BA47436A5420248660765154C08/62864.png", "", "", "Purchase from the Wizard's Vault with Astral Acclaim"],
] as const;

// UI filters use numeric keys. Reserve negatives for items so wallet IDs never collide.
// Keep the original positive IDs in inventory, offer costs and API requests.
export const ITEM_BALANCES = rewards.map(([itemId, name, icon, region, map, route]) => {
  const id = -itemId;
  const currency: CurrencyDefinition = {
    id, name, icon: "https://render.guildwars2.com/file" + icon,
    description: map ? "Inventory · " + map : "Inventory · " + route,
    order: itemId,
  };
  const source: EarningSource = {
    id: "item-" + itemId,
    currencyId: id,
    name: route,
    location: map ? {
      region, map, area: "Map rewards",
      mapSlug: map.toLowerCase().replaceAll("'", "").replaceAll(" ", "-"),
    } : null,
    requirement: map ? { verified: true, anyOf: ["open-world"] } : { verified: false },
    payout: null,
    sourceUrl: "https://wiki.guildwars2.com/wiki/" + name.replaceAll(" ", "_"),
    verifiedAt: "2026-12-23",
  };
  return { currency, source };
});

const itemKeys = new Set<number>(ITEM_BALANCES.map(({ currency }) => currency.id));

export function balanceKey(cost: CostComponent) {
  if (cost.kind === "coin") return 1;
  if (cost.kind === "currency") return cost.currencyId;
  return itemKeys.has(-cost.itemId) ? -cost.itemId : null;
}

export function balanceAmounts(wallet: Pick<WalletState, "balances" | "items" | "itemsComplete">) {
  const amounts = new Map(wallet.balances);
  for (const key of itemKeys) {
    const count = wallet.items.get(-key) ?? 0;
    if (count > 0 || wallet.itemsComplete) amounts.set(key, count);
  }
  return amounts;
}

export function marketplaceLink(id: number, all = false) {
  return "/marketplace?currency=" + id + (id < 0 ? "&mode=all&activities=all" : all ? "&activities=all" : "");
}
