import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": new URL("src", import.meta.url).pathname,
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "cloudflare/**/*.test.ts"],
    environment: "node",
    pool: "forks",
  },
});
