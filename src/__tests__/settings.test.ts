import { expect, test } from "vitest";
import { readSettings, voiceName } from "../settings";

test("unknown settings fall back to the first voice of each language, and language always starts automatic", () => {
  const settings = readSettings('{"language":"xx","voices":{"fr":"arthur","de":"nobody"},"speed":9}');
  expect([settings.language, settings.voices.fr, settings.voices.de, settings.speed]).toEqual([null, "arthur", "heidi", 1]);
  expect(readSettings("not json").voices.en).toBe("violet");
  expect(readSettings('{"language":"nl"}').language).toBeNull();
});

test("a voice keeps the accents of its name", () => {
  expect(["victoire", "joao", "kees"].map(voiceName)).toEqual(["Victoire", "João", "Kees"]);
});

test("a person who chose a voice under its old name keeps the same kind of voice", () => {
  expect(["alex", "loic", "amelie", "orlane"].map((fr) => readSettings(JSON.stringify({ voices: { fr } })).voices.fr)).toEqual(["arthur", "arthur", "victoire", "victoire"]);
  expect(["ashley", "brad"].map((en) => readSettings(JSON.stringify({ voices: { en } })).voices.en)).toEqual(["violet", "oliver"]);
});

test("the new women's voices take the place of the ones that are gone", () => {
  const { voices } = readSettings('{"voices":{"en":"ashley","es":"carmen","pt":"maria"}}');
  expect([voices.en, voices.es, voices.pt]).toEqual(["violet", "maria", "cristina"]);
});
