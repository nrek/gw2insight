import type { GuildMark } from "@/lib/character-display";

export function GuildBadge({ mark, reason }: { mark: GuildMark | null; reason: string | null }) {
  if (!mark) return <p className="text-sm text-mute">{reason}</p>;
  return (
    <p className="flex items-center gap-2 text-sm text-paper">
      <span className="relative inline-block h-9 w-9 shrink-0" aria-hidden>
        {mark.backgroundUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mark.backgroundUrl}
            alt=""
            className="absolute inset-0 h-9 w-9 object-contain"
          />
        ) : null}
        {mark.foregroundUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mark.foregroundUrl}
            alt=""
            className="absolute inset-0 h-9 w-9 object-contain"
          />
        ) : null}
      </span>
      <span>
        <span className="text-brass">[{mark.tag}]</span> {mark.name}
      </span>
    </p>
  );
}
