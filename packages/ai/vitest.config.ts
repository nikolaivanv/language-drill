import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
  },
  resolve: {
    alias: {
      // Listed before the bare package: a string alias also matches subpaths.
      "@language-drill/shared/conversation-scenarios": path.resolve(
        __dirname,
        "../shared/src/conversation-scenarios/index.ts",
      ),
      "@language-drill/shared": path.resolve(
        __dirname,
        "../shared/src/index.ts",
      ),
    },
  },
});
