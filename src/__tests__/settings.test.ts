import { expect, test } from "vitest";
import { readSettings, voiceName } from "../settings";

test("unknown settings fall back to the first voice of each language", () => {
  const settings = readSettings('{"language":"xx","voices":{"fr":"loic","de":"nobody"},"speed":9}');
  expect([settings.language, settings.voices.fr, settings.voices.de, settings.speed]).toEqual([null, "loic", "heidi", 1]);
  expect(readSettings("not json").voices.en).toBe("violet");
  expect(readSettings('{"language":"nl"}').language).toBe("nl");
});

test("a voice keeps the accents of its name", () => {
  expect(["loic", "joao", "kees"].map(voiceName)).toEqual(["Loïc", "João", "Kees"]);
});

test("a person who chose a French voice under its old name keeps the same kind of voice", () => {
  expect(["alex", "amelie"].map((fr) => readSettings(JSON.stringify({ voices: { fr } })).voices.fr)).toEqual(["loic", "orlane"]);
});

test("the new women's voices take the place of the ones that are gone", () => {
  const { voices } = readSettings('{"voices":{"en":"ashley","pt":"maria"}}');
  expect([voices.en, voices.pt]).toEqual(["violet", "cristina"]);
});
