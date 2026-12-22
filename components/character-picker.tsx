"use client";

import { SIM_CHARACTER } from "@/lib/constants";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MenuSelect } from "@/components/menu-select";

export type RosterChoice = import("@/lib/character-context").RosterEntry;

export function CharacterPicker({
  roster,
  characterName,
  detailed = false,
}: {
  detailed?: boolean;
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
      if (name === SIM_CHARACTER || characterName === SIM_CHARACTER) {
        // Discard cached pages, client-side filters and stale goal ids across accounts.
        window.location.assign("/");
        return;
      }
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
          detail: detailed
            ? [character.level == null ? null : `Level ${character.level}`, character.profession]
                .filter(Boolean)
                .join(" · ")
            : undefined,
          label:
            character.name === SIM_CHARACTER
              ? SIM_CHARACTER
              : detailed
                ? character.name
                : `${character.name}${character.level === null ? "" : ` · ${character.level}`}${character.profession ? ` ${character.profession}` : ""}`,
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
