// @vitest-environment happy-dom
import { expect, test } from "vitest";
import css from "../style.css?raw";
import { icon, type IconName } from "../icons";

const RAW = /#[0-9a-f]{3,8}\b(?=\s*[;,)])|\b(?:rgba?|hsla?|oklch)\(/gi;
const roots = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((found) => found[1]!);
const tokensOf = (block: string) => new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((found) => [found[1]!, found[2]!]));

test("every colour comes from a token", () => {
  const rules = roots.reduce((rest, block) => rest.replace(block, ""), css);
  expect(rules.match(RAW)).toBeNull();
});

test("every token in use exists", () => {
  const known = new Set([...tokensOf(roots[0]!).keys(), "--level", "--cut"]);
  const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((found) => found[1]!);
  expect(used.filter((name) => !known.has(name))).toEqual([]);
});

test("a menu and the veil behind a dialog have their own colours in dark", () => {
  const [light, dark] = roots.map(tokensOf);
  for (const name of ["--popover", "--overlay", "--accent-foreground"]) expect(dark!.get(name), name).not.toBe(light!.get(name));
  expect(css).toMatch(/\.menu \{[^}]*background: var\(--popover\)/);
  expect(css).toMatch(/dialog::backdrop \{ background: var\(--overlay\)/);
});

test("a chosen voice is red only when its language is found in the text", () => {
  expect(css).toMatch(/\n\.choice\[aria-checked="true"\] \{[^}]*color: var\(--foreground\)/);
  expect(css).toMatch(/\.detected \.choice\[aria-checked="true"\] \{ background: var\(--brand\)/);
});

test("the icons of the main actions are solid, the others are lines", () => {
  const isSolid = (name: IconName) => icon(name).querySelector(".solid") !== null;
  for (const name of ["play", "stop", "microphone", "translate", "folder", "copy", "chevronDown", "check"] as const) expect(isSolid(name), name).toBe(true);
  for (const name of ["again", "x"] as const) expect(isSolid(name), name).toBe(false);
});

test("corners are square tokens, never pills", () => {
  expect(css).not.toMatch(/border-radius:\s*(?:999px|50%)/);
  expect(tokensOf(roots[0]!).get("--radius")).toBe("8px");
  expect(tokensOf(roots[0]!).get("--radius-md")).toBe("6px");
  expect(tokensOf(roots[0]!).get("--radius-sm")).toBe("4px");
});
