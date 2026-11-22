import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // One build worker keeps this foundation practical on the 8 GB laptop.
  experimental: { cpus: 1 },
};

export default nextConfig;
