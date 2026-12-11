"use client";

import { useState } from "react";
import { attributeDelta } from "@/lib/attributes";
import { MenuSelect } from "@/components/menu-select";
import type { LoadoutView } from "@/lib/loadout";

export function EquippedLoadout({ loadout }: { loadout: LoadoutView }) {
  const active = loadout.tabs.find((tab) => tab.active) ?? loadout.tabs[0] ?? null;
  const others = loadout.tabs.filter((tab) => tab !== active);
  const [swap, setSwap] = useState(others[0]?.tab ?? null);
  const proposed = others.find((tab) => tab.tab === swap) ?? null;
  const delta = active && proposed ? attributeDelta(active.attributes, proposed.attributes) : [];

  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <p className="text-xs tracking-[0.16em] text-brass uppercase">Character builds and gear</p>
      <h2 className="mt-2 font-display text-3xl text-paper">
        {loadout.characterName ?? "No character"}
        {loadout.profession ? ` · ${loadout.profession}` : ""}
        {loadout.level === null ? "" : ` · level ${loadout.level}`}
      </h2>
      <h3 className="mt-4 text-sm text-fog">{loadout.build.name}</h3>
      {loadout.build.skills.length > 0 ? (
        <ul className="mt-2 text-sm text-paper">
          {loadout.build.skills.map((skill) => (
            <li key={`${skill.slot}-${skill.id}`}>
              {skill.slot}: {skill.name ?? `Skill ${skill.id}`}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-mute">No equipped build skills are in this snapshot.</p>
      )}
      {loadout.build.legends.length > 0 ? (
        <p className="mt-2 text-sm text-mute">Legends: {loadout.build.legends.join(", ")}</p>
      ) : null}
      <h3 className="mt-4 text-sm text-fog">{active ? active.name : "Gear"}</h3>
      {active && active.pieces.length > 0 ? (
        <ul className="mt-2 text-sm text-paper">
          {active.pieces.map((piece) => (
            <li key={`${piece.slot}-${piece.name}`}>
              {piece.slot}: {piece.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-mute">No equipped gear is in this snapshot.</p>
      )}
      {others.length > 0 ? (
        <div className="mt-4">
          <p className="text-sm text-mute">Proposed swap</p>
          <div className="mt-1">
            <MenuSelect
              label="Proposed swap"
              value={proposed ? String(proposed.tab) : ""}
              options={others.map((tab) => ({ value: String(tab.tab), label: tab.name }))}
              onChange={(value) => setSwap(Number(value))}
            />
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-mute">{loadout.note}</p>
      )}
      {proposed ? (
        delta.length > 0 ? (
          <ul className="mt-3 text-sm text-paper">
            {delta.map((row) => (
              <li key={row.attribute}>
                {row.attribute} {row.delta > 0 ? "+" : ""}
                {row.delta}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-mute">
            No stat difference against {active?.name ?? "the equipped tab"}.
          </p>
        )
      ) : null}
    </section>
  );
}
