// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { readSettings } from "../settings";
import type { Told } from "../translate";
import { byId, calls, openWindow, type } from "./window";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
vi.mock("../book-text", () => ({ bookText: vi.fn() }));
const { Editor } = await import("../editor");
const { Jobs } = await import("../jobs");
const { Maker } = await import("../maker");
const { Translation } = await import("../translation");

interface Asked { id: number; whole: boolean; into: string; words: { text: string }; told: { onmessage: (told: Told) => void } }
let answers: { asked: Asked; answer: (translated: { text: string; whole: boolean }) => void; fail: (error: string) => void }[] = [];

function open() {
  openWindow();
  const settings = readSettings(null);
  const editor: InstanceType<typeof Editor> = new Editor(settings, { changed: () => {
    maker.draw();
    translation.draw();
  }, replaced: vi.fn() });
  const player = { play: vi.fn(async () => {}), stop: vi.fn() };
  const maker: InstanceType<typeof Maker> = new Maker(editor, settings, player, new Jobs(byId("latest-files"), byId("progress")), vi.fn());
  const translation: InstanceType<typeof Translation> = new Translation(editor, settings, vi.fn());
  translation.allow(true);
  return { editor, player, settings, translation };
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
const into = (name: string) => [...byId("translate-into").querySelectorAll("button")].find((entry) => entry.textContent === name)!.click();
const sides = () => [...byId("sides").querySelectorAll("button")];
const sentence = "Le vieux port se réveille. ";
const settled = () => new Promise((done) => setTimeout(done));

test("a text is translated in the window, heard, then made in its new language", async () => {
  const { player } = open();
  expect(byId<HTMLButtonElement>("translate").disabled).toBe(true);
  type("Bonjour. Merci.");
  into("German");
  answers[0]!.asked.told.onmessage({ text: "Guten Tag.", share: 0.5 });
  expect(text().value).toBe("Guten Tag.");
  expect(byId("reading").textContent).toBe("Translating… 50 %");
  expect(byId<HTMLButtonElement>("make").disabled).toBe(true);
  answers[0]!.answer({ text: "Guten Tag. Danke.", whole: true });
  await vi.waitFor(() => expect(byId<HTMLButtonElement>("make").disabled).toBe(false));
  expect([text().value, text().readOnly, byId("reading").hidden]).toEqual(["Guten Tag. Danke.", false, true]);
  byId("preview").click();
  await vi.waitFor(() => expect(player.play).toHaveBeenCalledOnce());
  byId("make").click();
  await vi.waitFor(() => expect(calls(invoke, "make_mp3")).toHaveLength(1));
  expect(calls(invoke, "make_mp3")[0].job.words).toMatchObject({ text: "Guten Tag. Danke.", language: "de" });
  expect(answers).toHaveLength(1);
});

test("the original stays one click away, and a change in it forgets the translation", async () => {
  const { editor } = open();
  type("Bonjour.");
  into("German");
  answers[0]!.answer({ text: "Guten Tag.", whole: true });
  await settled();
  expect(sides().map((side) => [side.textContent, side.getAttribute("aria-checked")])).toEqual([["Original", "false"], ["German", "true"]]);
  type("Hallo.");
  sides()[0]!.click();
  expect([text().value, editor.words.language]).toEqual(["Bonjour.", null]);
  sides()[1]!.click();
  expect([text().value, editor.words.language]).toEqual(["Hallo.", "de"]);
  sides()[0]!.click();
  type("Bonsoir.");
  expect(byId("sides").hidden).toBe(true);
  expect(text().value).toBe("Bonsoir.");
});

test("only the start of a long text is translated, and the rest comes with the MP3", async () => {
  const { editor } = open();
  const long = sentence.repeat(200);
  type(long);
  into("German");
  expect(answers[0]!.asked).toMatchObject({ whole: false, into: "de" });
  answers[0]!.answer({ text: "Der alte Hafen erwacht.", whole: false });
  await settled();
  expect(text().readOnly).toBe(true);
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

test("a second click stops the translation and brings the text back", async () => {
  open();
  type("Bonjour.");
  into("German");
  byId("translate").click();
  expect(calls(invoke, "stop_translation")).toEqual([{ id: answers[0]!.asked.id }]);
  expect([text().value, text().readOnly, byId("sides").hidden]).toEqual(["Bonjour.", false, true]);
  answers[0]!.asked.told.onmessage({ text: "Guten Tag.", share: 1 });
  answers[0]!.fail("cancelled");
  await settled();
  expect([text().value, byId("reading").textContent]).toEqual(["Bonjour.", ""]);
});

test("a job that is removed while its text is translated makes no MP3", async () => {
  open();
  type(sentence.repeat(200));
  into("German");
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

test("a failed translation says why and keeps the text", async () => {
  open();
  type("Bonjour.");
  into("German");
  answers[0]!.fail("boom");
  await settled();
  expect(text().value).toBe("Bonjour.");
  expect(byId("reading").textContent).toContain("boom");
  expect(byId("reading").classList.contains("failed")).toBe(true);
});

test("without its model, the button stays in its place and says that the translation comes later", () => {
  const { translation } = open();
  const button = byId<HTMLButtonElement>("translate");
  translation.allow(false);
  type("Bonjour.");
  expect([button.hidden, button.disabled, button.hasAttribute("popovertarget")]).toEqual([false, false, false]);
  button.click();
  expect([byId("reading").textContent, text().value, answers.length]).toEqual(["Translation is coming soon.", "Bonjour.", 0]);
  translation.allow(true);
  expect(button.getAttribute("popovertarget")).toBe("translate-into");
});

test("the menu offers the installed languages, except the one of the text", () => {
  const { settings, translation } = open();
  settings.language = "fr";
  translation.show(["fr", "en", "de"]);
  expect([...byId("translate-into").querySelectorAll("button")].map((entry) => entry.textContent)).toEqual(["English", "German"]);
});
