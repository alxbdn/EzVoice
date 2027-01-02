// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { readSettings } from "../settings";
import type { Told } from "../translate";
import { byId, calls, openWindow, type } from "./window";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
const { Editor } = await import("../editor");
const { Jobs } = await import("../jobs");
const { Maker } = await import("../maker");
const { Translation } = await import("../translation");

interface Asked { id: number; whole: boolean; into: string; words: { text: string }; told: { onmessage: (told: Told) => void } }
let answers: { asked: Asked; answer: (translated: { text: string; whole: boolean }) => void; fail: (error: string) => void }[] = [];

function open() {
  openWindow();
  const settings = readSettings(null);
  const editor: InstanceType<typeof Editor> = new Editor(settings, () => {
    maker.draw();
    translation.draw();
  });
  const missing = vi.fn();
  const player = { play: vi.fn(async () => {}), stop: vi.fn(), level: () => 0 };
  const maker: InstanceType<typeof Maker> = new Maker(editor, settings, player, new Jobs(byId("latest-files"), byId("progress")), vi.fn(), vi.fn());
  const translation: InstanceType<typeof Translation> = new Translation(editor, settings, vi.fn(), missing);
  translation.allow(true);
  return { editor, missing, player, settings, translation };
}

beforeEach(() => {
  answers = [];
  invoke.mockReset().mockImplementation((command: string, given: Asked) => {
    if (command === "translate") return new Promise((answer, fail) => answers.push({ asked: given, answer, fail }));
    if (command === "propose") return Promise.resolve({ extract: { lines: [{ text: given.words.text.slice(0, 20), language: "de" }], whole: true }, seconds: given.words.text.length });
    if (command === "make_mp3") return Promise.resolve({ path: "D:/1.mp3", name: "1.mp3", seconds: 2 });
    return Promise.resolve({ name: "1.mp3", folder: "D:" });
  });
});

const text = () => byId<HTMLTextAreaElement>("text");
const output = () => byId<HTMLTextAreaElement>("translation");
const pickTarget = (name: string) => {
  byId("target-lang").click();
  [...byId("target-menu").querySelectorAll("button")].find((entry) => entry.textContent === name)!.click();
};
const translateInto = (name: string) => {
  pickTarget(name);
  byId("translate").click();
};
const sides = () => [...byId("sides").querySelectorAll<HTMLButtonElement>("button")];
const sentence = "Le vieux port se réveille. ";
const settled = () => new Promise((done) => setTimeout(done));

test("a text is translated into the right panel without changing the left, then heard and made", async () => {
  const { player } = open();
  expect(byId<HTMLButtonElement>("translate").disabled).toBe(true);
  type("Bonjour. Merci.");
  translateInto("German");
  answers[0]!.asked.told.onmessage({ text: "Guten Tag.", share: 0.5 });
  expect(text().value).toBe("Bonjour. Merci.");
  expect(output().value).toBe("Guten Tag.");
  expect(byId("translating").textContent).toBe("Translating… 50 %");
  expect(byId<HTMLButtonElement>("make").disabled).toBe(true);
  answers[0]!.answer({ text: "Guten Tag. Danke.", whole: true });
  await vi.waitFor(() => expect(byId<HTMLButtonElement>("make").disabled).toBe(false));
  expect([text().value, output().value, output().readOnly, byId("translating").hidden]).toEqual(["Bonjour. Merci.", "Guten Tag. Danke.", false, true]);
  expect(byId<HTMLButtonElement>("copy").disabled).toBe(false);
  byId("preview").click();
  await vi.waitFor(() => expect(player.play).toHaveBeenCalledOnce());
  byId("make").click();
  await vi.waitFor(() => expect(calls(invoke, "make_mp3")).toHaveLength(1));
  expect(calls(invoke, "make_mp3")[0].job.words).toMatchObject({ text: "Guten Tag. Danke.", language: "de" });
  expect(answers).toHaveLength(1);
});

test("audio can switch between left and right panels while keeping both texts visible", async () => {
  const { editor } = open();
  type("Bonjour.");
  translateInto("German");
  answers[0]!.answer({ text: "Guten Tag.", whole: true });
  await settled();
  expect(sides().map((side) => [side.textContent, side.getAttribute("aria-checked")])).toEqual([["Original", "false"], ["German", "true"]]);
  output().value = "Hallo.";
  output().dispatchEvent(new Event("input"));
  sides()[0]!.click();
  expect([text().value, output().value, editor.words.text, editor.words.language]).toEqual(["Bonjour.", "Hallo.", "Bonjour.", null]);
  sides()[1]!.click();
  expect([text().value, output().value, editor.words.text, editor.words.language]).toEqual(["Bonjour.", "Hallo.", "Hallo.", "de"]);
});

test("only the start of a long text is translated on the right, and the rest comes with the MP3", async () => {
  const { editor } = open();
  const long = sentence.repeat(200);
  type(long);
  translateInto("German");
  expect(answers[0]!.asked).toMatchObject({ whole: false, into: "de" });
  answers[0]!.answer({ text: "Der alte Hafen erwacht.", whole: false });
  await settled();
  expect(text().value).toBe(long);
  expect(output().readOnly).toBe(true);
  expect((await editor.proposal()).seconds).toBe(long.length);
  expect((await editor.proposal()).extract.lines[0]!.text).toBe("Der alte Hafen erwac");
  byId("make").click();
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  expect(answers[1]!.asked).toMatchObject({ whole: true, words: { text: long } });
  answers[1]!.asked.told.onmessage({ text: "", share: 0.25 });
  expect(byId("progress").textContent).toBe("Translating… 25 %");
  answers[1]!.answer({ text: "Alles.", whole: true });
  await vi.waitFor(() => expect(calls(invoke, "make_mp3")).toHaveLength(1));
  expect(calls(invoke, "make_mp3")[0].job.words).toMatchObject({ text: "Alles.", language: "de" });
});

test("a second click stops the translation and keeps the original intact", async () => {
  open();
  type("Bonjour.");
  translateInto("German");
  byId("translate").click();
  expect(calls(invoke, "stop_translation")).toEqual([{ id: answers[0]!.asked.id }]);
  expect([text().value, output().value, output().readOnly]).toEqual(["Bonjour.", "", false]);
  answers[0]!.asked.told.onmessage({ text: "Guten Tag.", share: 1 });
  answers[0]!.fail("cancelled");
  await settled();
  expect([text().value, output().value, byId("translating").textContent]).toEqual(["Bonjour.", "", ""]);
});

test("a job that is removed while its text is translated makes no MP3", async () => {
  open();
  type(sentence.repeat(200));
  translateInto("German");
  answers[0]!.answer({ text: "Der alte Hafen erwacht.", whole: false });
  await settled();
  byId("make").click();
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  document.querySelector<HTMLButtonElement>(".job .icon-btn")!.click();
  expect(calls(invoke, "stop_translation")).toEqual([{ id: answers[1]!.asked.id }]);
  answers[1]!.fail("cancelled");
  await settled();
  expect(calls(invoke, "make_mp3")).toEqual([]);
});

test("a failed translation says why and keeps the original text", async () => {
  open();
  type("Bonjour.");
  translateInto("German");
  answers[0]!.fail("boom");
  await settled();
  expect(text().value).toBe("Bonjour.");
  expect(output().value).toBe("");
  expect(byId("translating").textContent).toContain("boom");
  expect(byId("translating").classList.contains("failed")).toBe(true);
});

test("without its model, the translate button asks to download it", () => {
  const { missing, translation } = open();
  const button = byId<HTMLButtonElement>("translate");
  translation.allow(false);
  type("Bonjour.");
  expect([button.hidden, button.disabled]).toEqual([false, false]);
  button.click();
  expect([missing.mock.calls.length, text().value, answers.length]).toEqual([1, "Bonjour.", 0]);
});

test("the target picker lists installed languages with flags, except the forced source language", () => {
  const { settings, translation } = open();
  settings.language = "fr";
  translation.show(["fr", "en", "de"]);
  byId("target-lang").click();
  const items = [...byId("target-menu").querySelectorAll("button")];
  expect(items.map((entry) => entry.textContent)).toEqual(["English", "German"]);
  expect(items.every((entry) => entry.querySelector(".lang-flag svg") !== null)).toBe(true);
});
