import type { ReactNode } from "react";
import Link from "next/link";
import { Coins } from "@/components/coins";
import { ItemTip } from "@/components/item-tip";
import type { CraftRow, NeedList, NeedRow } from "@/lib/needs";
import { rarityFrame, rarityText } from "@/lib/rarity";

export function GoalSection({
  profileName,
  title,
  children,
}: {
  profileName: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 pt-2">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">{profileName}</p>
      <h1 className="font-display text-4xl text-paper">{title}</h1>
      {children}
      <Link href="/" className="w-fit text-brass underline underline-offset-4">
        Back to Today
      </Link>
    </div>
  );
}

export function ShortageBody({
  goalTitle,
  list,
  values,
  descriptions,
}: {
  goalTitle: string;
  list: NeedList;
  values: Map<number, number | null>;
  descriptions: Map<number, string | null>;
}) {
  return (
    <>
      {list.supported ? (
        <p className="text-fog">
          {goalTitle}
          {list.ratingKnown ? ` · rating ${list.fromRating}` : " · rating unknown, counted from 0"}
          {list.toRating !== null ? ` to ${list.toRating}` : ""}
        </p>
      ) : (
        <p className="text-mute">
          This goal does not have a material list yet. Armorsmith is the route that has one.
        </p>
      )}
      {list.done ? <p className="text-brass">A character is already at this rating.</p> : null}
      {list.supported && !list.done && list.inventory === "missing" ? (
        <p className="text-mute">
          Sync this profile to subtract materials you already have. Until then this is the whole
          remaining route.
        </p>
      ) : null}
      {list.supported && !list.done && list.inventory === "partial" ? (
        <p className="text-mute">
          Part of storage has not synced, so an item kept there can still appear.
        </p>
      ) : null}
      {list.supported && !list.done && list.rows.length === 0 ? (
        <p className="text-paper">
          Nothing left to gather. You already have the materials this route still uses.
        </p>
      ) : null}
      {list.rows.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {list.rows.map((row) => (
            <li key={row.itemId} className="flex items-center gap-3 py-3">
              <ItemLine
                row={row}
                value={values.get(row.itemId) ?? null}
                description={descriptions.get(row.itemId) ?? null}
                count={row.short}
                detail={
                  row.have === null
                    ? `need ${row.need}`
                    : row.have > 0
                      ? `have ${row.have} · short ${row.short}`
                      : `short ${row.short}`
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
      {list.rows.some((row) => row.name.startsWith("Recipe:")) ? (
        <p className="text-sm text-mute">Recipe sheets stay listed after you learn them.</p>
      ) : null}
    </>
  );
}

export function RecipeBody({
  goalTitle,
  list,
  values,
  descriptions,
}: {
  goalTitle: string;
  list: {
    supported: boolean;
    done: boolean;
    ratingKnown: boolean;
    fromRating: number;
    toRating: number | null;
    rows: CraftRow[];
  };
  values: Map<number, number | null>;
  descriptions: Map<number, string | null>;
}) {
  return (
    <>
      {list.supported ? (
        <p className="text-fog">
          {goalTitle}
          {list.ratingKnown ? ` · rating ${list.fromRating}` : " · rating unknown, counted from 0"}
          {list.toRating !== null ? ` to ${list.toRating}` : ""}
        </p>
      ) : (
        <p className="text-mute">
          This goal does not have a recipe checklist yet. Armorsmith is the route that has one.
        </p>
      )}
      {list.done ? <p className="text-brass">A character is already at this rating.</p> : null}
      {list.supported && !list.done && list.rows.length === 0 ? (
        <p className="text-paper">Nothing left to craft on this route.</p>
      ) : null}
      {list.rows.length > 0 ? (
        <ol className="divide-y divide-line border-y border-line">
          {list.rows.map((row, index) => (
            <li key={`${row.itemId}-${index}`} className="flex items-center gap-3 py-3">
              <ItemLine
                row={row}
                value={values.get(row.itemId) ?? null}
                description={descriptions.get(row.itemId) ?? null}
                count={row.produced}
                detail={row.discover ? "Discover" : `Make ${row.crafts}`}
              />
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

function ItemLine({
  row,
  value,
  description,
  count,
  detail,
}: {
  row: Pick<NeedRow, "itemId" | "name" | "icon" | "rarity" | "method">;
  value: number | null;
  description: string | null;
  count: number;
  detail: string;
}) {
  return (
    <ItemTip
      seed={{
        id: row.itemId,
        name: row.name,
        icon: row.icon,
        rarity: row.rarity,
        description,
        value,
        count,
        method: row.method,
      }}
    >
      <span className="flex items-center gap-3">
        {row.icon ? (
          <img
            src={row.icon}
            alt=""
            width={36}
            height={36}
            style={rarityFrame(row.rarity)}
            className="h-9 w-9 shrink-0 rounded-sm"
          />
        ) : (
          <span className="h-9 w-9 shrink-0 rounded-sm bg-canopy" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-paper" style={rarityText(row.rarity)}>
            {row.name}
          </span>
          <span className="block text-sm text-mute">
            {detail}
            {value !== null ? (
              <>
                {" "}
                · <Coins copper={value} />
                {count !== 1 ? (
                  <span>
                    {" "}
                    (<Coins copper={value * count} />)
                  </span>
                ) : null}
              </>
            ) : null}
            {row.method ? ` · ${row.method === "craft" ? "Craft" : "Purchase"}` : ""}
          </span>
        </span>
      </span>
    </ItemTip>
  );
}
