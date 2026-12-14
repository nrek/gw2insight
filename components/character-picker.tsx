"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);

  const [error, setError] = useState(false);

  async function choose(name: string) {
    if (!name || name === characterName) return;
    setError(false);
    setPending(true);
    try {
      const response = await fetch("/api/character", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) throw new Error("Switch failed");
      startRefresh(() => router.refresh());
    } catch {
      setError(true);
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
    <>
      <MenuSelect
        label="Character"
        value={characterName ?? ""}
        options={options}
        disabled={pending || refreshing || roster.length === 0}
        onChange={(name) => void choose(name)}
      />
      {error && (
        <span role="alert" className="text-xs text-bad">
          Could not switch. Try again.
        </span>
      )}
    </>
  );
}
