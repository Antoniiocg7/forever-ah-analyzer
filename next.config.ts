import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Iconos oficiales de Blizzard; se sirven tal cual, sin pasar por el optimizador.
    unoptimized: true,
    remotePatterns: [{ protocol: "https", hostname: "render.worldofwarcraft.com" }],
  },
  // La portada era el buscador de precios: los enlaces viejos (/?q=…, /?sort=…) van a /precios con su consulta.
  async redirects() {
    return ["q", "sort", "tipo", "mercado", "pagina"].map((key) => ({
      source: "/",
      has: [{ type: "query" as const, key }],
      destination: "/precios",
      permanent: false,
    }));
  },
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
