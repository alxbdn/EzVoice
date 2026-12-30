import { expect, test } from "vitest";
import readme from "../../README.md?raw";

const pictures = import.meta.glob<string>("../../.github/readme/*.svg", { query: "?raw", import: "default", eager: true });
const files = Object.keys({
  ...pictures,
  ...import.meta.glob(["../../*.md", "../../LICENSE", "../../.github/*.md", "../../src-tauri/*/NOTICE.txt", "../../src-tauri/icons/*.png"]),
}).map((path) => path.replace("../../", ""));

const targets = [...readme.matchAll(/(?:src|href)="([^"]+)"|\]\(([^)]+)\)/g)].map((found) => found[1] ?? found[2]!);

test("every local link and picture of the README exists", () => {
  const local = targets.filter((target) => !/^(https:|#)/.test(target));
  expect(local.length).toBeGreaterThan(0);
  expect(local.filter((target) => !files.includes(target))).toEqual([]);
});

test("every anchor of the README leads to a title", () => {
  const titles = [...readme.matchAll(/^#+ (.+)$/gm)].map((found) => `#${found[1]!.toLowerCase().replace(/ /g, "-")}`);
  expect(targets.filter((target) => target.startsWith("#") && !titles.includes(target))).toEqual([]);
});

test("every picture of the README works alone on GitHub", () => {
  expect(Object.keys(pictures).length).toBeGreaterThan(0);
  for (const [path, svg] of Object.entries(pictures)) {
    expect(svg, path).toMatch(/role="img" aria-label="[^"]+"/);
    expect(svg, path).not.toMatch(/<script|@import|(?:href|src)="(?!data:|#)|url\((?!#)/);
    if (svg.includes("animation:")) expect(svg, path).toContain("prefers-reduced-motion");
  }
});
