import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: { "/**": ["./db/schema.sql", "./data/**", "./results/**/*-summary.json"] },
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  // A long manual is sent as text, page by page, and is bigger than the usual 1 MB.
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "3mb" } },
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Follow-up links carry their key in the address, so never pass it on.
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default config;
