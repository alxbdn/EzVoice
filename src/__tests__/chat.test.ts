// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import type { Preview } from "../player";
import { type Language, readSettings } from "../settings";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
vi.mock("../book-text", () => ({ bookText: vi.fn() }));
const { Chat } = await import("../chat");

const FRENCH = { language: "fr", lines: ["Bonjour."], whole: true };
const ENGLISH = { language: "en", lines: ["Hello."], whole: true };

function open(extracts: unknown[] = [FRENCH]) {
  invoke.mockImplementation(async (command: string) => {
    if (command === "propose") return extracts;
    if (command === "make_mp3") return { path: "C:/a.mp3", name: "a.mp3", seconds: 2 };
    if (command === "read_text") throw "cannot-read";
    return null;
  });
  const list = document.createElement("ol");
  document.body.replaceChildren(list);
  const heard: Preview[] = [];
  const player = {
    play: async (preview: Preview, show: (state: "loading" | "playing") => void) => {
      heard.push(preview);
      show("loading");
      show("playing");
    },
    stop: vi.fn(),
  };
  const settings = readSettings(null);
  const finished = vi.fn();
  const pick = (language: Language, voice: string) => {
    settings.voices[language] = voice;
    chat.showVoices();
  };
  const chat = new Chat(list, { settings, player, pick, edit: vi.fn(), changed: vi.fn(), made: finished });
  const button = (name: string) => [...list.querySelectorAll("button")].find((found) => found.textContent === name)!;
  return { chat, list, heard, player, button, settings, finished };
}

const made = () => invoke.mock.calls.filter(([command]) => command === "make_mp3").map(([, args]) => args.job);

beforeEach(() => invoke.mockReset());

test("a text is heard before its MP3 is made, with the voice of the last click", async () => {
  const { chat, list, heard, button, finished } = open();
  chat.add({ text: "Bonjour." }, true);
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  expect(heard[0]).toEqual({ lines: ["Bonjour."], language: "fr", voice: "amelie", speed: 1 });
  expect(made()).toEqual([]);
  button("Alex").click();
  expect(heard[1]!.voice).toBe("alex");
  expect(button("Alex").getAttribute("aria-pressed")).toBe("true");
  list.querySelector<HTMLButtonElement>(".btn-primary")!.click();
  await vi.waitFor(() => expect(list.querySelector(".job.done")!.textContent).toContain("a.mp3"));
  expect(finished).toHaveBeenCalledWith(expect.objectContaining({ name: "a.mp3" }));
  expect(made()).toHaveLength(1);
  expect(made()[0]).toMatchObject({ voices: { fr: "alex" }, words: { text: "Bonjour." }, source: null });
});

test("a second click on the voice that speaks stops it", async () => {
  const { chat, heard, player, button } = open();
  chat.add({ text: "Bonjour." }, true);
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  button("Amélie").click();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(heard).toHaveLength(1);
});

test("each language of a text has its own voices", async () => {
  const { chat, list, heard, button } = open([FRENCH, ENGLISH]);
  chat.add({ text: "Bonjour.\nHello." });
  await vi.waitFor(() => expect(list.querySelectorAll(".speaker")).toHaveLength(2));
  expect(heard).toEqual([]);
  button("Brad").click();
  expect(heard[0]).toMatchObject({ lines: ["Hello."], language: "en", voice: "brad" });
});

test("a file that cannot be read says why and never waits for its MP3", async () => {
  const { chat, list } = open();
  chat.add({ text: "Un." });
  chat.add({ text: "Deux." });
  chat.add({ path: "C:/lost.txt" });
  await vi.waitFor(() => expect(list.querySelector(".state.failed")).not.toBeNull());
  expect(chat.waiting).toHaveLength(2);
  chat.waiting[0]!.make();
  expect(chat.waiting).toHaveLength(1);
});

test("the panel changes the language and the speed of every message", async () => {
  const { chat, list, heard, player, settings } = open();
  chat.add({ text: "Bonjour." }, true);
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  settings.speed = 1.5;
  chat.changeSpeed();
  expect(heard[1]!.speed).toBe(1.5);
  settings.language = "en";
  chat.changeLanguage();
  expect(player.stop).toHaveBeenCalled();
  const asked = invoke.mock.calls.filter(([command]) => command === "propose").at(-1)![1].words;
  expect(asked).toMatchObject({ language: "en", text: "Bonjour.", pages: false });
  await vi.waitFor(() => expect(list.querySelectorAll(".speaker")).toHaveLength(1));
});
