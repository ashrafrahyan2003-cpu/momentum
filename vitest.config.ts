import path from "path"
import { defineConfig } from "vitest/config"

// Unit tests run in plain Node against the pure logic in src/lib — no DOM,
// no React plugin, just the "@" alias so imports resolve the same way as the app.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
