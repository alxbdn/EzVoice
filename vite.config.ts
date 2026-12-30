import { defineConfig } from "vitest/config";

export default defineConfig({
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  server: { port: 5183, strictPort: true },
  test: { css: true },
  clearScreen: false,
});
