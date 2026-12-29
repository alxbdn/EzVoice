// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { readSettings } from "../settings";
import { byId, calls, openWindow, type } from "./window";

const invoke = vi.hoisted(() => vi.fn());
const bookText = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
vi.mock("../book-text", () => ({ bookText }));
const { Editor } = await import("../editor");

const field = () => byId<HTMLTextAreaElement>("text");

function open() {
  openWindow();
  return new Editor(readSettings(null), { changed: vi.fn(), replaced: vi.fn() });
}

beforeEach(() => {
  invoke.mockReset().mockImplementation(async (command: string, { path }: { path?: string } = {}) => {
    if (path === "C:/lost.txt") throw "cannot-read";
    return command === "read_text" ? `Text of ${path}` : null;
  });
  bookText.mockReset();
});

test("a file fills the text area, and the typed text comes back when it closes", async () => {
  const editor = open();
  expect(byId("invite").hidden).toBe(false);
  type("My own text.");
  await editor.open(["C:/one.txt", "C:/two.txt"]);
  expect(field().value).toBe("Text of C:/one.txt");
  expect(byId("file-name").textContent).toBe("one.txt");
  expect(byId("reading").hidden).toBe(false);
  expect(editor.place.source).toBe("C:/one.txt");
  await editor.open(["C:/two.txt"]);
  byId("close-file").click();
  expect(field().value).toBe("My own text.");
  expect(byId("file").hidden).toBe(true);
  expect(editor.place.source).toBeNull();
});

test("a file that cannot be read says why and keeps the typed text", async () => {
  const editor = open();
  type("My own text.");
  await editor.open(["C:/lost.txt"]);
  expect(byId("reading").classList.contains("failed")).toBe(true);
  expect(field().value).toBe("My own text.");
  expect(editor.empty).toBe(false);
});

test("a book that closes while it opens never comes back", async () => {
  const editor = open();
  let finish = (_: unknown) => {};
  bookText.mockReturnValue(new Promise((done) => { finish = done; }));
  const opening = editor.open(["C:/book.pdf"]);
  expect(editor.empty).toBe(true);
  expect(editor.words.pages).toBe(true);
  byId("close-file").click();
  finish({ text: "Too late.", language: "" });
  await opening;
  expect(field().value).toBe("");
});

test("a dictated text goes where the cursor is", () => {
  const editor = open();
  type("One. Three.");
  field().setSelectionRange(4, 4);
  editor.insert("Two.");
  expect(field().value).toBe("One. Two. Three.");
});

test("the proposal is asked once per text", async () => {
  const editor = open();
  type("One.");
  await Promise.all([editor.proposal(), editor.proposal()]);
  type("Two.");
  await editor.proposal();
  expect(calls(invoke, "propose").map((args) => args.words.text)).toEqual(["One.", "Two."]);
});
