export default {
  devIndicators: false,
  experimental: { cpus: 2 },
  ...(process.env.NEXT_PUBLIC_PAGES_PATH || process.env.ROTA_STATIC
    ? {
        output: "export",
        basePath: process.env.NEXT_PUBLIC_PAGES_PATH || "",
        env: { NEXT_PUBLIC_STATIC_SITE: "1" },
        trailingSlash: true,
      }
    : {}),
};
