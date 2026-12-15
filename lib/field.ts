import manifest from "../public/field-v1/manifest.json";

export const fieldEnabled = process.env.NEXT_PUBLIC_FIELD_GUIDE !== "0";
export const fieldRoot = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/field-v1";
type AssetNames<
  Group extends string,
  Key = keyof typeof manifest,
> = Key extends `${Group}/${infer Name}` ? Name : never;
export type Scene = AssetNames<"art">;
export type Glyph = AssetNames<"icons">;
export { manifest };
const scenes: Record<string, Scene> = {
  "/lists": "journal",
  "/characters": "party",
  "/progression": "shrine",
  "/mastery": "crystal",
  "/world": "forest-road",
  "/explore": "forest-road",
  "/hall": "shrine",
  "/events": "dragon",
  "/workshop": "forge",
  "/disciplines": "forge",
  "/forge": "crystal",
  "/inventory": "treasure",
  "/wallets": "treasure",
  "/marketplace": "market",
};
export function activityScene(id: string): Scene | undefined {
  if (/fractal/.test(id)) return "fractals";
  if (/festival|wintersday|halloween|four-winds/.test(id)) return "festival";
  if (/svanir|totem/.test(id)) return "totem";
  if (/puzzle/.test(id)) return "waterfall";
  if (/harbor|coast|shore/.test(id)) return "harbor";
  if (/mount|skyscale|raptor/.test(id)) return "mount";
  if (/collection|vault|treasure/.test(id)) return "treasure";
  if (/craft|discipline|smith/.test(id)) return "forge";
  if (/mastery|mystic/.test(id)) return "crystal";
  if (/boss|dragon/.test(id)) return "dragon";
  if (/event/.test(id)) return "totem";
  if (/achievement/.test(id)) return "shrine";
}
export function routeScene(path: string, hash = ""): Scene | undefined {
  if (path === "/progression" && hash) return activityScene(hash) ?? "shrine";
  if (path.startsWith("/explore/")) return activityScene(path.slice(9));
  return scenes[path];
}
export function stepPercent(done: number, total: number) {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(done)) return null;
  return Math.max(0, Math.min(100, (done * 100) / total));
}
