"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import background from "../.assets/background.png";
import { BrandLogo } from "@/components/brand-logo";
import type { ProfilePublic } from "@/lib/profiles";

export function ProfileMark({ name, className }: { name: string; className: string }) {
  return (
    <span className={`block overflow-hidden rounded-full border border-brass bg-ink ${className}`}>
      <span className="grid h-full w-full place-items-center text-lg text-brass">
        {name.slice(0, 1).toUpperCase()}
      </span>
    </span>
  );
}

export function ProfileSelect({ profiles }: { profiles: ProfilePublic[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const ordered = [...profiles].sort((a, b) => a.name.localeCompare(b.name));

  async function choose(id: string) {
    setPendingId(id);
    try {
      await fetch(`/api/profiles/${id}/activate`, { method: "POST" });
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setCreateError(body?.error ?? "Could not create the profile.");
        return;
      }
      setNewName("");
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <div className="scene" aria-hidden>
        <img src={background.src} alt="" decoding="async" fetchPriority="low" />
        <div className="scene-scrim" />
      </div>
      <div className="relative flex flex-1 flex-col items-center justify-center gap-12 px-6">
        {ordered.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-16">
            {ordered.map((profile) => (
              <button
                key={profile.id}
                type="button"
                disabled={pendingId !== null}
                onClick={() => void choose(profile.id)}
                className="flex flex-col items-center disabled:opacity-60"
              >
                <ProfileMark name={profile.name} className="h-40 w-40" />
                <span className="mt-4 text-sm tracking-[0.28em] text-paper">
                  {profile.name.toUpperCase()}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="max-w-md text-center text-sm leading-6 text-paper">
            Create a profile to get started. Each profile keeps its own Guild Wars 2 API key, goals,
            and settings.
          </p>
        )}
        <form onSubmit={(event) => void create(event)} className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Profile name"
              maxLength={40}
              disabled={creating}
              className="w-56 rounded border border-brass bg-ink px-3 py-2 text-sm text-paper placeholder:text-paper/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || newName.trim().length === 0}
              className="rounded bg-action px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60"
            >
              {creating ? "Creating…" : ordered.length > 0 ? "Add profile" : "Create profile"}
            </button>
          </div>
          {createError ? <p className="text-sm text-bad">{createError}</p> : null}
        </form>
      </div>
      <footer className="relative flex justify-center pb-10">
        <BrandLogo className="h-32 w-auto" />
      </footer>
    </div>
  );
}
