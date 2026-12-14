"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Option = { value: string; label: string };

/** Dropdown that writes its value into the query string and navigates. */
export function QuerySelect({
  name,
  value,
  options = [],
  groups,
  resetPage = false,
  label,
}: {
  name: string;
  value: string;
  label: string;
  options?: Option[];
  /** Optional optgroup sections, rendered instead of the flat options. */
  resetPage?: boolean;
  groups?: { label: string; options: Option[] }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm text-mute">
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          if (resetPage) next.delete("page");
          if (event.target.value) next.set(name, event.target.value);
          else next.delete(name);
          router.push(next.size ? `${pathname}?${next}` : pathname);
        }}
        className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
      >
        {groups
          ? groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ))
          : options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
      </select>
    </label>
  );
}
