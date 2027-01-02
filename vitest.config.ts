import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: [
      "tests/setup/offline-dns.ts",
      "tests/setup/offline-network.ts",
      "tests/setup/chart-cache.ts",
    ],
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Coverage and its gate cover the public core only; src/ops is not measured.
      exclude: ["src/data/**", "src/**/*.d.ts", "src/ops/**"],
      // About 2 points below the core's coverage from tests/tools, tests/utils and tests/data alone
      // (measured 2026-12-07: 72.0 lines, 74.0 functions, 54.1 branches, 69.8 statements). Raise as it improves.
      thresholds: {
        lines: 70,
        functions: 72,
        branches: 52,
        statements: 68,
      },
    },
  },
});
