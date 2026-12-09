export const PROFILE_COOKIE = "gw2_profile_id";
export const PROFILE_READY_COOKIE = "gw2_profile_ready";

export const profileCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 400,
};

export const profileReadyCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
};
