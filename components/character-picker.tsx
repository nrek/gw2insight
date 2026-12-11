"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MenuSelect } from "@/components/menu-select";

export type RosterChoice = {
  name: string;
  profession: string;
  level: number | null;
};

export function CharacterPicker({
  roster,
  characterName,
}: {
  roster: RosterChoice[];
  characterName: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function choose(name: string) {
    if (!name || name === characterName) return;
    setPending(true);
    try {
      await fetch("/api/character", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const options =
    roster.length === 0
      ? [{ value: "", label: "No characters" }]
      : roster.map((character) => ({
          value: character.name,
          label: `${character.name}${character.level === null ? "" : ` · ${character.level}`}${character.profession ? ` ${character.profession}` : ""}`,
        }));

  return (
    <MenuSelect
      label="Character"
      value={characterName ?? ""}
      options={options}
      disabled={pending || roster.length === 0}
      onChange={(name) => void choose(name)}
    />
  );
}
