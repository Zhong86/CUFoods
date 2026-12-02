import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // lets the dev server be shared through an ngrok tunnel
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app"],
  // the tenant's orders moved onto the dashboard itself, the student's history onto /orders
  async redirects() {
    return [
      { source: "/dashboard/orders", destination: "/dashboard", permanent: false },
      { source: "/orders/history", destination: "/orders", permanent: false },
    ];
  },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
