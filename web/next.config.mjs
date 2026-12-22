export default {
  devIndicators: false,
  experimental: { cpus: 2 },
  ...(process.env.NEXT_PUBLIC_PAGES_PATH
    ? {
        output: "export",
        basePath: process.env.NEXT_PUBLIC_PAGES_PATH,
        trailingSlash: true,
      }
    : {}),
};
