import type { NextConfig } from "next";

// Cache Components kapalı: CRM tamamen oturuma bağlı, her istek dinamik çalışır.
const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit", "pg-boss", "pg", "@prisma/adapter-pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
