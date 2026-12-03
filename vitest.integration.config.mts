import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/**
 * Integration tests run against the real database from .env (DATABASE_URL).
 * They create and clean up their own rival tenant; the seeded demo data must exist (`npm run db:seed`).
 */
export default defineConfig({
  // tsconfig keeps "jsx": "preserve" for Next; tests (e.g. React-PDF templates) need a real JSX transform.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    env: loadEnv("", process.cwd(), ""),
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
