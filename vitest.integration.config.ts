import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Isolated Vitest configuration for live Neon PostgreSQL integration tests.
 * Never executed by `npm run test`, `npm run build`, or `npm run lint`.
 * Requires explicit `RUN_LIVE_DB_TESTS=1` gate and `npm run test:integration`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "server-only": path.resolve(
        import.meta.dirname,
        "./tests/mocks/server-only.ts"
      ),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.integration.test.ts"],
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
