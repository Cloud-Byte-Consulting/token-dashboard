import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a self-contained server bundle under .next/standalone/
  // Used by the Docker image — see Dockerfile.
  output: "standalone",
};

export default nextConfig;
