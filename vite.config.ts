import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    process.env[key] ??= value;
  }

  return {
    resolve: { tsconfigPaths: true },
    plugins: [
      cloudflare({ viteEnvironment: { name: "ssr" } }),
      tanstackStart({
        prerender: {
          enabled: true,
          crawlLinks: true,
          filter: ({ path }) =>
            path === "/docs" ||
            path.startsWith("/docs/") ||
            path === "/zh/docs" ||
            path.startsWith("/zh/docs/"),
          failOnError: true,
        },
      }),
      viteReact(),
      tailwindcss(),
    ],
    lint: {
      ignorePatterns: [
        "src/components/ui/**",
        "src/routeTree.gen.ts",
        "src/lib/api/generated/**",
        "openapi.json",
        "drizzle/**",
      ],
    },
    fmt: {
      ignorePatterns: [
        "src/components/ui/**",
        "src/routeTree.gen.ts",
        "src/lib/api/generated/**",
        "openapi.json",
        "drizzle/**",
        "docs/**",
        "worker-configuration.d.ts",
      ],
    },
  };
});
