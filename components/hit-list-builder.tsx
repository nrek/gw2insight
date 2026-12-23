"use client";

import { hitListHref, promptKey } from "@/lib/hit-list-href";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function HitListBuilder({
  saved = {},
  today = false,
}: {
  today?: boolean;
  saved?: Record<string, string>;
}) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const key = promptKey(prompt);
  const existing = Object.hasOwn(saved, key) ? saved[key] : null;
  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (existing) {
      router.push(existing);
      return;
    }
    const field = new FormData(event.currentTarget).get("prompt");
    const text = typeof field === "string" ? field : prompt;
    setError(null);
    setNotice("");
    setPending(true);
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        goal?: { id: string };
      } | null;
      if (!response.ok || !body?.goal) {
        setError(body?.error ?? "Could not add that to the hit list.");
        return;
      }
      setPrompt("");
      if (today) setNotice(text + " added to your Hit List.");
      else router.push(hitListHref(body.goal.id));
      router.refresh();
    } catch {
      setError("Could not add that to the hit list. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="app-panel panel-inset p-5">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-[1_1_16rem] gap-2">
          <span className="text-lg font-semibold text-paper">What do you want to work on?</span>
          <input
            name="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="e.g. Armorsmith to 400 or Bolt"
            maxLength={160}
            required
            className="min-h-11 w-full min-w-0 app-control text-base text-paper outline-none placeholder:text-mute focus:border-brass"
          />
        </label>
        {existing ? (
          <Link
            href={existing}
            className="inline-flex min-h-11 items-center text-sm text-brass underline"
          >
            View on Hit List →
          </Link>
        ) : (
          <button
            type="submit"
            disabled={pending || !prompt.trim()}
            className="min-h-11 w-full app-action sm:w-fit px-4 text-sm"
          >
            {pending ? "Adding…" : "Add to Hit List"}
          </button>
        )}
      </form>
      <Link
        href="/explore"
        className="mt-3 inline-flex items-center text-sm text-brass underline underline-offset-4"
      >
        Browse goals
      </Link>
      {today && <p role="status">{pending ? "Adding goal…" : notice}</p>}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-bad">
          {error}
        </p>
      ) : null}
    </section>
  );
}
