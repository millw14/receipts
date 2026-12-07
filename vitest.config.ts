import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    env: { PGLITE_DATA_DIR: "memory://" },
    testTimeout: 30_000,
    // PGlite boots in beforeAll; under a loaded machine (other lanes building) that hook
    // passed 10 s and failed 3 files that pass alone (r18 integration, 2026-12-07).
    hookTimeout: 30_000,
  },
});
