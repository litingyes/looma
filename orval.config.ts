import { defineConfig } from "orval";

export default defineConfig({
  looma: {
    input: {
      target: "./openapi.json",
    },
    output: {
      mode: "tags-split",
      target: "./src/lib/api/generated/endpoints.ts",
      schemas: "./src/lib/api/generated/models",
      client: "react-query",
      httpClient: "fetch",
      clean: true,
      override: {
        mutator: {
          path: "./src/lib/api/mutator.ts",
          name: "apiFetch",
        },
      },
    },
  },
});
