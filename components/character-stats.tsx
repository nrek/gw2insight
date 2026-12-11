"use client";

import { useState } from "react";
import { TipBubble } from "@/components/tip-bubble";
import {
  characterStats,
  compareStats,
  formatStat,
  replaceAccessory,
  type StatPiece,
  type WeaponSet,
} from "@/lib/character-stats";

const SETS: Array<{ id: WeaponSet; label: string }> = [
  { id: "land-a", label: "Land primary" },
  { id: "land-b", label: "Land secondary" },
  { id: "aquatic", label: "Aquatic" },
];

export function CharacterStats({
  level,
  profession,
  pieces,
  spare = null,
}: {
  level: number | null;
  profession: string | null;
  pieces: StatPiece[];
  spare?: { name: string; attributes: Record<string, number> } | null;
}) {
  const [weaponSet, setWeaponSet] = useState<WeaponSet>("land-a");
  const sheet = characterStats({ level, profession, weaponSet, pieces });
  const swapped = spare
    ? characterStats({
        level,
        profession,
        weaponSet,
        pieces: replaceAccessory(pieces, "Accessory1", {
          name: spare.name,
          attributes: spare.attributes,
          defense: 0,
        }),
      })
    : null;
  const deltas = swapped ? compareStats(sheet, swapped) : [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xs tracking-[0.16em] text-brass uppercase">Character stats</h2>
        <div role="group" aria-label="Weapon set" className="flex flex-wrap gap-1">
          {SETS.map((set) => (
            <button
              key={set.id}
              type="button"
              aria-pressed={weaponSet === set.id}
              onClick={() => setWeaponSet(set.id)}
              className={`rounded-full border px-2.5 py-1 text-xs ${weaponSet === set.id ? "border-brass text-paper" : "border-line text-fog"}`}
            >
              {set.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 space-y-1">
        {sheet.rows
          .flat()
          .flatMap((stat) => (stat ? [stat] : []))
          .map((stat) => (
            <StatCell key={stat.id} stat={stat} />
          ))}
      </div>
      {spare && deltas.length > 0 ? (
        <>
          <h2 className="mt-6 text-xs tracking-[0.16em] text-brass uppercase">
            If this replaced the first earring
          </h2>
          <p className="mt-2 text-sm text-paper">{spare.name}</p>
          <ul className="mt-2 space-y-1 text-sm text-paper">
            {deltas.map((row) => (
              <li key={row.id} className="flex justify-between gap-4 tabular-nums">
                <span>{row.label}</span>
                <span>{row.delta}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-mute">
            Same character sheet. This does not estimate damage.
          </p>
        </>
      ) : null}
    </div>
  );
}

function StatCell({
  stat,
}: {
  stat: {
    label: string;
    icon: string;
    kind: "points" | "percent";
    value: number | null;
    parts: { missing: string | null }[];
  };
}) {
  const missing = stat.parts.flatMap((part) => (part.missing ? [part.missing] : [])).join(", ");
  return (
    <div className="flex w-full items-center gap-2">
      <img src={stat.icon} alt="" width={20} height={20} className="h-5 w-5 shrink-0" />
      <span className="text-sm text-paper">{stat.label}</span>
      <span className="group relative ml-auto text-sm text-paper tabular-nums">
        {stat.value === null ? "Unknown" : formatStat(stat.kind, stat.value)}
        {stat.value === null && missing ? (
          <>
            <span className="sr-only">{missing}</span>
            <TipBubble>{missing}</TipBubble>
          </>
        ) : null}
      </span>
    </div>
  );
}
