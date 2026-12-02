import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  Object.assign(process.env, env);

  return {
    resolve: { tsconfigPaths: true },
    plugins: [tanstackStart(), viteReact(), tailwindcss()],
    lint: {
      ignorePatterns: ["src/components/ui/**", "src/routeTree.gen.ts"],
    },
    fmt: {
      ignorePatterns: ["src/components/ui/**", "src/routeTree.gen.ts", "docs/**"],
    },
  };
});
