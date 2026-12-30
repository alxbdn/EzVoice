import { expect, test } from "vitest";
import { readSettings, voiceName } from "../settings";

test("unknown settings fall back to the first voice of each language", () => {
  const settings = readSettings('{"language":"xx","voices":{"fr":"alex","de":"nobody"},"speed":9}');
  expect([settings.language, settings.voices.fr, settings.voices.de, settings.speed]).toEqual([null, "alex", "heidi", 1]);
  expect(readSettings("not json").voices.en).toBe("ashley");
  expect(readSettings('{"language":"nl"}').language).toBe("nl");
});

test("a voice keeps the accents of its name", () => {
  expect(["amelie", "joao", "kees"].map(voiceName)).toEqual(["Amélie", "João", "Kees"]);
});
