import { defineConfig } from "orval";

export default defineConfig({
  api: {
    input: {
      target: "../api-spec/openapi/openapi.yaml",
    },
    output: {
      mode: "single",
      target: "src/generated/client.ts",
      schemas: {
        path: "src/generated/schemas",
        type: "zod",
        mode: "single",
      },
      client: "fetch",
      override: {
        mutator: {
          path: "src/mutator.ts",
          name: "apiFetch",
        },
        fetch: {
          includeHttpResponseReturnType: false,
        },
        zod: {
          version: 4,
        },
      },
    },
  },
});
