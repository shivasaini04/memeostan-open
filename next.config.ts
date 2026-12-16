import type { NextConfig } from "next";

// Pages of the old multi-screen nation. Temporary (307), so they can come back.
const REMOVED_ROUTES = [
  "/square",
  "/government",
  "/cities",
  "/court",
  "/market",
  "/ledger",
  "/citizen/:path*",
  "/citation/:path*",
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the workspace root: a stray lockfile in the home dir confuses Next's
  // auto-detection. This project dir is the root.
  outputFileTracingRoot: __dirname,
  async redirects() {
    return REMOVED_ROUTES.map((source) => ({ source, destination: "/", permanent: false }));
  },
};

export default nextConfig;
