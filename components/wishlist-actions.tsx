"use client";

import { DeleteGoalButton } from "@/components/delete-goal-button";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function errorFrom(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? fallback;
}

export function AddToWishlist({ offerId, rewardName }: { offerId: string; rewardName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function add() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ offerId, tracked: true }),
      });
      if (!response.ok) {
        setMessage(await errorFrom(response, "Could not save this reward."));
        return;
      }
      router.refresh();
    } catch {
      setMessage("Could not save this reward. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="w-full">
      <button
        type="button"
        aria-label={`Add ${rewardName} to Wishlist`}
        disabled={pending}
        onClick={() => void add()}
        className="w-full rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink disabled:opacity-60"
      >
        {pending ? "Saving…" : "Add to Wishlist"}
      </button>
      {message ? (
        <p role="alert" className="mt-2 text-sm text-bad">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function WishlistGoalActions({
  goalId,
  title,
  desiredQuantity,
  tracked,
  acquired,
  offerId,
  alternatives,
}: {
  goalId: string;
  title: string;
  desiredQuantity: number;
  tracked: boolean;
  acquired: boolean;
  offerId: string;
  alternatives: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(String(desiredQuantity));
  const [selectedOffer, setSelectedOffer] = useState(offerId);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function update(values: Record<string, unknown>, action: string) {
    setPending(action);
    setError(null);
    try {
      const response = await fetch(`/api/wishlist/${goalId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      if (!response.ok) {
        setError(await errorFrom(response, "Could not update this goal."));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update this reward. Try again.");
    } finally {
      setPending(null);
    }
  }
  return (
    <div className="mt-4 grid gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs text-mute">
          Desired quantity
          <input
            type="number"
            min={1}
            max={9999}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            className="w-28 rounded-md border border-line bg-ink px-3 py-2 text-paper"
          />
        </label>
        <button
          type="button"
          disabled={
            pending !== null ||
            Number(quantity) === desiredQuantity ||
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) < 1 ||
            Number(quantity) > 9999
          }
          onClick={() => void update({ desiredQuantity: Number(quantity) }, "quantity")}
          className="rounded-md border border-line px-3 py-2 text-sm text-brass disabled:opacity-50"
        >
          {pending === "quantity" ? "Saving…" : "Update quantity"}
        </button>
      </div>
      {alternatives.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 max-w-full gap-1 text-xs text-mute">
            Selected offer
            <select
              value={selectedOffer}
              onChange={(event) => setSelectedOffer(event.target.value)}
              className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
            >
              {alternatives.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={pending !== null || selectedOffer === offerId}
            onClick={() => void update({ offerId: selectedOffer }, "offer")}
            className="rounded-md border border-line px-3 py-2 text-sm text-brass disabled:opacity-50"
          >
            Change offer
          </button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void update({ tracked: !tracked }, "track")}
          className="text-brass underline"
        >
          {tracked ? "Stop tracking" : "Track on Today"}
        </button>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void update({ acquired: !acquired }, "acquired")}
          className="text-brass underline"
        >
          {acquired ? "Mark not acquired" : "Mark acquired"}
        </button>
        <div className="ml-auto">
          <DeleteGoalButton
            collection="wishlist"
            id={goalId}
            title={title}
            disabled={pending !== null}
          />
        </div>
      </div>
      {error ? <p className="text-sm text-bad">{error}</p> : null}
    </div>
  );
}
