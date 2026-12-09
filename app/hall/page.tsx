import { HallBoard } from "@/components/hall-board";
import { getDb } from "@/lib/db";
import { buildHallFocus } from "@/lib/hom";
import { saveHallFocus } from "@/lib/hom-store";
import { getActiveProfile } from "@/lib/session";

export default async function HallPage() {
  const active = await getActiveProfile();
  const focus = active
    ? saveHallFocus(getDb(), active.id)
    : buildHallFocus({
        characterName: null,
        level: null,
        categories: [],
        progress: null,
        armory: null,
        itemTypes: new Map(),
        miniCount: null,
        names: new Map(),
      });

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="font-display text-4xl text-paper md:hidden">Hall of Monuments</h1>
      <HallBoard focus={focus} />
    </section>
  );
}
