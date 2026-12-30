import { expect, test } from "vitest";
import originals from "../../scripts/originals.json";

test("every pinned model source has a full revision and sha256 checksum", () => {
  for (const source of originals) {
    expect(source.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(source.files.length).toBeGreaterThan(0);
    for (const file of source.files) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  }
});

test("translation downloads the fine-tuned weights and tokenizer", () => {
  const translation = originals.filter((source) => source.folder === "src-tauri/translation");
  const files = translation.flatMap((source) => source.files.map((file) => ({ ...file, repository: source.repository })));
  expect(files.map((file) => file.name).sort()).toEqual(["tokenizer.json", "weights.gguf"]);
  expect(files.find((file) => file.name === "weights.gguf")?.repository).toBe("alxbdn/ezvoice");
});
