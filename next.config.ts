import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? "",
  async headers() {
    return [
      {
        source: "/field-v1/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },
  distDir:
    process.env.NODE_ENV === "development" && process.env.GW2_FIRST_USER_DEMO === "1"
      ? ".next/first-user"
      : process.env.GW2_SQLITE_PATH ? ".next/isolated" : ".next",
  serverExternalPackages: ["node:sqlite"],
  // Hide the floating "N" badge when the VBS/desktop launcher runs next dev.
  devIndicators: false,
};

export default nextConfig;
