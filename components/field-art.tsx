"use client";

import { useState } from "react";
import { fieldRoot, manifest, type Scene, type Glyph } from "@/lib/field";

export function FieldIcon({ name }: { name: Glyph }) {
  return (
    <span
      aria-hidden="true"
      className="field-icon"
      style={{ maskImage: `url("${fieldRoot}/${manifest[`icons/${name}`].file}")` }}
    />
  );
}
export function FieldArt({
  name,
  slot,
  responsive = false,
}: {
  responsive?: boolean;
  name: Scene;
  slot: "lead" | "card" | "route" | "strip";
}) {
  const [failed, setFailed] = useState<Scene | null>(null);
  const art = manifest[`art/${name}`];
  if (!art || failed === name) return null;
  const [width, height] = art.size;
  const small = fieldRoot + "/" + art.small;
  const sizes = {
    lead: "(min-width: 1500px) 640px, 48vw",
    route: "180px",
    card: "(max-width: 719px) 176px, 300px",
    strip: "(max-width: 960px) 85vw, 1080px",
  };
  return (
    <picture
      aria-hidden="true"
      className={`field-art field-${slot === "card" ? "illustration" : slot}`}
    >
      <source
        media={responsive || slot === "card" ? undefined : "(min-width:720px)"}
        sizes={
          responsive && slot === "lead"
            ? "(max-width: 640px) 95vw, (max-width: 1300px) 50vw, 640px"
            : sizes[slot]
        }
        srcSet={`${small} ${width / 2}w, ${fieldRoot}/${art.file} ${width}w`}
      />
      <img
        className="fg-art"
        alt=""
        width={width}
        height={height}
        src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
        decoding="async"
        loading={slot === "lead" ? "eager" : "lazy"}
        ref={(image) => {
          // A fast failure can precede hydration and the React error handler.
          if (image?.complete && image.currentSrc && !image.naturalWidth) setFailed(name);
        }}
        onError={() => setFailed(name)}
      />
    </picture>
  );
}
