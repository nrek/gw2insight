export const PROFILE_COOKIE = "gw2_profile_id";
export const PROFILE_READY_COOKIE = "gw2_profile_ready";

export const profileCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 400,
};

export const SIM_COOKIE = "gw2_simulation";
export const SIM_CHARACTER = "SIMULATED CHARACTER";
export const SIM_PREFIX = "sim:";

export const profileReadyCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
};
