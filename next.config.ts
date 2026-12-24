import type { NextConfig } from "next";

// Unique id of this build: the deployed commit on Vercel, otherwise the build time. It is inlined into the client bundle
// (the running build) and served by /version.json (the deployed build), so open terminals can tell a new release exists.
const BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || process.env.BUILD_ID || `local-${Date.now()}`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  reactStrictMode: true,
  // Dev-only "N" badge: keep it off the dashboard sidebar.
  devIndicators: { position: "bottom-right" },
  // Referral link (/ref/<CODE>) opens the home page; the code is handled by the challenge section there.
  async redirects() {
    return [{ source: "/ref/:code", destination: "/?ref=:code", permanent: false }];
  },
};

export default nextConfig;