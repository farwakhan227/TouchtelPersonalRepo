import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Next writes AGENTS.md and CLAUDE.md on dev startup unless this is off.
  agentRules: false,

  images: {
    formats: ["image/avif", "image/webp"],
  },

  serverExternalPackages: ["mysql2"],

  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@": path.resolve(process.cwd()),
    };

    return config;
  },
};

export default nextConfig;