import type { KnipConfig } from "knip";

const config: KnipConfig = {
  workspaces: {
    ".": {
      // Agent scripts are launched by workflows. Explicit entries keep them visible even when a
      // workflow checks out PR code into an isolated `path: pr` directory for trusted-scripts isolation.
      entry: ["scripts/agent/*.mjs"],
    },
  },
  ignore: [
    // Vendored code of installed skills: their file layout is set by the skill authors.
    ".agents/**",
  ],
  ignoreDependencies: [
    // Imported from packages/api-spec/main.tsp; Knip does not parse TypeSpec.
    "@typespec/http",
    "@typespec/openapi",
    "@typespec/openapi3",
    // Referenced by name in apps/api/src/app.ts as the pino transport target.
    "pino-pretty",
  ],
  ignoreBinaries: [
    // Installed by mise, invoked from scripts/lint-workflows.mjs.
    "jactionlint",
  ],
  ignoreIssues: {
    // shadcn/ui primitives expose variant helpers and the full component set for reuse.
    "apps/web/src/components/ui/button.tsx": ["exports"],
    "apps/web/src/components/ui/badge.tsx": ["exports"],
    "apps/web/src/components/ui/card.tsx": ["exports"],
  },
};

export default config;
