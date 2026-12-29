import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";
import { readFileSync, readdirSync } from "fs";
import { PDFJS_ASSETS, PDFJS_ASSETS_DIR, shippedFiles, type PdfjsAssetDir } from "./src/pdf/pdf-assets.ts";

const PDFJS_DIST = resolve(import.meta.dirname, "node_modules/pdfjs-dist");

function pdfjsAssets(): Plugin {
  return {
    name: "pdfjs-assets",
    generateBundle() {
      for (const dir of Object.keys(PDFJS_ASSETS) as PdfjsAssetDir[]) {
        for (const name of shippedFiles(dir, readdirSync(resolve(PDFJS_DIST, dir)))) {
          this.emitFile({ type: "asset", fileName: `${PDFJS_ASSETS_DIR}${dir}/${name}`, source: readFileSync(resolve(PDFJS_DIST, dir, name)) });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [pdfjsAssets()],
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  server: { port: 5183, strictPort: true },
  clearScreen: false,
});
