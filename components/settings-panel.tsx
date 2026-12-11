"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TimeAgo } from "@/components/relative-time";
import type { ProfilePublic } from "@/lib/profiles";

async function readError(response: Response) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? "Could not save the API key.";
}

export function SettingsPanel({
  profile,
  initialNow,
}: {
  profile: ProfilePublic;
  initialNow: number;
}) {
  const router = useRouter();
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function saveKey(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending("save");
    try {
      const response = await fetch(`/api/profiles/${profile.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setApiKey("");
      setShowKey(false);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  async function clearKey() {
    setError(null);
    setPending("clear");
    try {
      const response = await fetch(`/api/profiles/${profile.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: "" }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setApiKey("");
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <section>
        <p className="text-xs tracking-[0.18em] text-brass uppercase">{profile.name}</p>
        <h1 className="mt-2 font-display text-4xl md:hidden">Settings</h1>
        <p className="mt-3 max-w-xl text-lg text-mute">
          This ArenaNet key belongs to {profile.name} and stays on this computer.
        </p>
      </section>

      {error ? (
        <p role="alert" className="rounded-md border border-bad/50 bg-bad/10 px-3 py-2 text-bad">
          {error}
        </p>
      ) : null}

      <form onSubmit={saveKey} className="rounded-xl border border-line px-4 py-4">
        <h2 className="font-display text-2xl">API key</h2>
        <p className="mt-2 text-sm text-mute">
          {profile.hasApiKey
            ? `Key ending ${profile.keyLast4}${profile.tokenName ? ` · ${profile.tokenName}` : ""}`
            : `${profile.name} has no API key yet.`}
          {profile.keyCheckedAt ? (
            <>
              {" "}
              · checked <TimeAgo timestamp={profile.keyCheckedAt} initialNow={initialNow} />
            </>
          ) : null}
        </p>
        {profile.permissions.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {profile.permissions.map((permission) => (
              <li
                key={permission}
                className="rounded-full border border-line px-2 py-0.5 text-xs text-paper"
              >
                {permission}
              </li>
            ))}
          </ul>
        ) : null}
        <label className="mt-4 grid gap-1 text-sm">
          {profile.hasApiKey ? "Replace API key" : "API key"}
          <input
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            type={showKey ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            className="rounded-md border border-line bg-ink px-3 py-2 text-sm text-paper outline-none focus:border-brass"
          />
        </label>
        <label className="mt-3 flex items-center gap-2 text-sm text-mute">
          <input
            type="checkbox"
            checked={showKey}
            onChange={(event) => setShowKey(event.target.checked)}
          />
          Show key
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending !== null || !apiKey.trim()}
            className="rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50"
          >
            {pending === "save" ? "Checking…" : "Save API key"}
          </button>
          {profile.hasApiKey ? (
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void clearKey()}
              className="rounded-md border border-line px-3 py-2 text-sm text-paper disabled:opacity-50"
            >
              {pending === "clear" ? "Clearing…" : "Clear key"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
