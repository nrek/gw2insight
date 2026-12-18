"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CopyButton } from "@/components/insight-controls";
import { PursuitGallery } from "@/components/pursuit-gallery";
import { useClock } from "@/components/relative-time";
import { fieldRoot, manifest, type Scene } from "@/lib/field";
import { EVENT_CATALOG, formatCountdown } from "@/lib/insight/events";
import { currentWorldEvents } from "@/lib/insight/event-timers";
import { wikiPageUrl } from "@/lib/wiki";

const bossAliases: Record<string, string> = {
  "Triple Trouble": "Evolved Jungle Wurm",
  "Golem Mark II": "Inquest Golem Mark II",
};

function scenery(id: string, title: string): Scene {
  if (/Tequatl|Jormag|Shatterer|Dragon/.test(title)) return "dragon";
  if (/Karka|Taidha|Triple Trouble/.test(title)) return "coast";
  if (/Svanir/.test(title)) return "peaks";
  if (id.startsWith("hot-")) return "forest-road";
  if (id.startsWith("pof-")) return "crystal";
  if (id.startsWith("eod-")) return "shrine";
  if (id.startsWith("public-")) return "party";
  if (id.startsWith("core-")) return "totem";
  return "waterfall";
}

export function WorldHero({ initialNow }: { initialNow: number }) {
  const now = useClock(initialNow);
  const minute = Math.floor(now / 60000);
  const events = useMemo(() => currentWorldEvents(minute * 60000), [minute]);
  if (!events.length)
    return (
      <Link href="/events" className="text-brass">
        See upcoming events →
      </Link>
    );
  return (
    <PursuitGallery events key={events.map((e) => e.id + e.start).join("|")}>
      {events.map((event, index) => {
        const boss = event.boss
          ? EVENT_CATALOG.find((b) => b.name === (bossAliases[event.title] ?? event.title))
          : undefined;
        const guide = event.link ? wikiPageUrl(event.link) : boss?.wiki;
        const scene = manifest[`art/${scenery(event.id, event.title)}`];
        return (
          <article
            key={event.id}
            className="relative isolate flex h-full min-h-64 flex-col justify-center overflow-hidden rounded-2xl border border-line bg-ink p-5 @min-[38rem]/workspace:p-8"
          >
            <img
              src={fieldRoot + "/" + scene.file}
              loading={index === 0 ? "eager" : "lazy"}
              alt=""
              className="absolute inset-0 -z-20 h-full w-full object-cover object-right"
            />
            <div className="absolute inset-0 -z-10 bg-linear-to-r from-ink via-ink/85 to-ink/40" />
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tracking-widest uppercase">
              <span className="inline-flex items-center gap-2 text-brass">
                <span className="size-2 rounded-full bg-action" />
                Now · {event.boss ? "World boss" : "World event"}
              </span>
              <span className="text-fog normal-case tracking-normal tabular-nums">
                Scheduled window ·{" "}
                {formatCountdown(new Date(event.end).toISOString(), new Date(now))} left
              </span>
            </div>
            <h2 className="mt-3 max-w-xl font-display text-3xl leading-tight text-paper @min-[38rem]/workspace:text-4xl">
              {event.title}
            </h2>
            <p className="mt-1 text-sm text-paper">
              {boss ? boss.map + " · " + boss.area : event.location + " · " + event.region}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
              {event.chatLink && <CopyButton value={event.chatLink} label="Copy waypoint" />}
              <Link
                href={"/events?" + new URLSearchParams({ map: event.region })}
                className="font-medium text-brass hover:underline"
              >
                Regional timers →
              </Link>
              {guide && (
                <a
                  href={guide}
                  target="_blank"
                  rel="noreferrer"
                  className="text-fog hover:underline"
                >
                  Wiki ↗
                </a>
              )}
            </div>
          </article>
        );
      })}
    </PursuitGallery>
  );
}
