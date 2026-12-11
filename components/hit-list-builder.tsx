"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function HitListBuilder({ heading = "Build hit list" }: { heading?: string }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = new FormData(event.currentTarget).get("prompt");
    const text = typeof field === "string" ? field : prompt;
    setError(null);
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
      router.refresh();
    } catch {
      setError("Could not add that to the hit list. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h2 className="text-lg font-semibold text-paper">{heading}</h2>
      <form onSubmit={add} className="mt-4 grid gap-3">
        <label>
          <span className="sr-only">What are you working on?</span>
          <input
            name="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="What are you working on?"
            maxLength={160}
            aria-label="What are you working on?"
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-base text-paper outline-none placeholder:text-mute focus:border-brass"
          />
        </label>
        <button
          type="submit"
          disabled={pending || !prompt.trim()}
          className="w-fit rounded-md bg-brass px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add to Hit List"}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-bad">
          {error}
        </p>
      ) : null}
    </section>
  );
}
