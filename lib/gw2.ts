import { ProfileError } from "@/lib/errors";

const GW2_API = "https://api.guildwars2.com";
const TOKENINFO_URL = `${GW2_API}/v2/tokeninfo`;

export type Gw2Result =
  { ok: true; data: unknown } | { ok: false; status: number; message: string };

export async function gw2Get(apiKey: string, path: string): Promise<Gw2Result> {
  let response: Response;
  try {
    response = await fetch(`${GW2_API}${path}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Accept-Language": "en",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { ok: false, status: 0, message: "Could not reach ArenaNet." };
  }

  if (response.status === 401) {
    return { ok: false, status: 401, message: "ArenaNet rejected that API key." };
  }
  if (response.status === 403) {
    return { ok: false, status: 403, message: "Missing permission." };
  }
  if (response.status === 429) {
    return {
      ok: false,
      status: 429,
      message: "ArenaNet rate limit. Showing the last successful sync.",
    };
  }
  if (!response.ok) {
    return { ok: false, status: response.status, message: `ArenaNet returned ${response.status}.` };
  }

  try {
    return { ok: true, data: await response.json() };
  } catch {
    return {
      ok: false,
      status: response.status,
      message: "ArenaNet returned an unreadable response.",
    };
  }
}

export type TokenLookup = {
  tokenName: string | null;
  permissions: string[];
};

export async function lookupToken(apiKey: string): Promise<TokenLookup> {
  let response: Response;
  try {
    response = await fetch(TOKENINFO_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new ProfileError("Could not reach ArenaNet to check that key.", 502);
  }

  if (response.status === 401 || response.status === 403) {
    throw new ProfileError("ArenaNet rejected that API key.", 400);
  }
  if (!response.ok) {
    throw new ProfileError(`ArenaNet token check failed (${response.status}).`, 502);
  }

  const body = (await response.json()) as { name?: unknown; permissions?: unknown };
  const permissions = Array.isArray(body.permissions)
    ? body.permissions.filter((item): item is string => typeof item === "string")
    : [];
  const tokenName = typeof body.name === "string" && body.name.trim() ? body.name.trim() : null;
  return { tokenName, permissions };
}
