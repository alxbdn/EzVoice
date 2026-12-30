import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import downloads from "../../src-tauri/downloads.json";

const voices = downloads.items.flatMap((item) => item.files).filter(({ path }) => path.endsWith(".voice"));

test("the app downloads the same voices as the ones in the repository", () => {
  expect(voices).toHaveLength(14);
  for (const { path, size, sha256 } of voices) {
    const content = readFileSync(`src-tauri/${path}`);
    expect([content.length, createHash("sha256").update(content).digest("hex")], path).toEqual([size, sha256]);
  }
});

test("no two voices come from the same recording", () => {
  const lines = readFileSync("src-tauri/voices/NOTICE.txt", "utf8").split(/\r?\n/);
  const sources = lines.flatMap((line) => /(?:reader \d+|donation \S+|ready voice "\w+"|datasets, "\w+")/.exec(line) ?? []);
  expect(sources.length).toBeGreaterThan(9);
  expect(new Set(sources).size).toBe(sources.length);
});
