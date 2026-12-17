"use client";

import { useRouter } from "next/navigation";

export function RecipeTypeSelect({
  href,
  active,
  selected,
  types,
  total,
}: {
  href: string;
  active: boolean;
  selected: string;
  types: [string, number][];
  total: number;
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Specific Type"
      aria-current={active ? "page" : undefined}
      className="recipe-pill max-w-full truncate"
      value={active ? selected : "-"}
      onChange={(event) => {
        const url = new URL(href, window.location.origin);
        if (event.target.value) url.searchParams.set("category", event.target.value);
        router.push(url.pathname + url.search + url.hash);
      }}
    >
      <option disabled value="-">
        Specific Type
      </option>
      <option value="">All types ({total})</option>
      {types.map(([label, count]) => (
        <option value={label} key={label}>
          {label} ({count})
        </option>
      ))}
    </select>
  );
}
