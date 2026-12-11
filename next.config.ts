import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
  serverExternalPackages: ["@google/genai", "mammoth", "xlsx"],
  outputFileTracingIncludes: {
    "/api/evaluate": ["./src/personas/*.json"],
    "/api/personas": ["./src/personas/*.json"],
    "/api/personas/extract-doc": ["./src/personas/*.json"],
  },
};

export default nextConfig;
