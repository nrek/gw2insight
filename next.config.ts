import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.GW2_SQLITE_PATH ? ".next/isolated" : ".next",
  serverExternalPackages: ["node:sqlite"],
  // Hide the floating "N" badge when the VBS/desktop launcher runs next dev.
  devIndicators: false,
};

export default nextConfig;
