// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { readSettings } from "../settings";
import { byId, calls, openWindow, type } from "./window";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
const { Editor } = await import("../editor");

const field = () => byId<HTMLTextAreaElement>("text");

function open() {
  openWindow();
  return new Editor(readSettings(null), vi.fn());
}

beforeEach(() => {
  invoke.mockReset().mockResolvedValue(null);
});

test("an empty window asks to write or paste, and offers no file", () => {
  const editor = open();
  expect(field().placeholder).not.toBe("");
  expect(editor.empty).toBe(true);
  expect(document.querySelectorAll("#sheet button")).toHaveLength(1);
  type("My own text.");
  expect(editor.words).toEqual({ text: "My own text.", language: null, first: "en" });
  expect(editor.place).toEqual({ folder: null });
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

test("changing or inserting text goes back to automatic language detection", () => {
  openWindow();
  const settings = readSettings(null);
  const editor = new Editor(settings, vi.fn());
  type("Bonjour.");
  settings.language = "en";
  expect(editor.words.language).toBe("en");
  type("Bonjour encore.");
  expect(settings.language).toBeNull();
  expect(editor.words.language).toBeNull();
  settings.language = "es";
  editor.insert("Merci.");
  expect(settings.language).toBeNull();
});
