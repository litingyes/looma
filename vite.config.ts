import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    process.env[key] ??= value;
  }

  return {
    resolve: { tsconfigPaths: true },
    plugins: [tanstackStart(), viteReact(), tailwindcss()],
    lint: {
      ignorePatterns: [
        "src/components/ui/**",
        "src/routeTree.gen.ts",
        "src/lib/api/generated/**",
        "openapi.json",
      ],
    },
    fmt: {
      ignorePatterns: [
        "src/components/ui/**",
        "src/routeTree.gen.ts",
        "src/lib/api/generated/**",
        "openapi.json",
        "docs/**",
      ],
    },
  };
});
