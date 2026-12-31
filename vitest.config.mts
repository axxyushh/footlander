import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/empty.ts") };

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], env: { DATABASE_URL: "postgresql://unused", LOG_LEVEL: "silent" } } },
      {
        resolve: { alias },
        test: { name: "integration", include: ["tests/integration/**/*.test.ts"], globalSetup: "tests/integration/global-setup.ts", setupFiles: "tests/integration/setup.ts", fileParallelism: false, testTimeout: 30_000, hookTimeout: 120_000 },
      },
    ],
  },
});
