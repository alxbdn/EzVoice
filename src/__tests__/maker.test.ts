// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import type { Playing, Preview } from "../player";
import { readSettings } from "../settings";
import { byId, calls, openWindow, type } from "./window";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
const { Editor } = await import("../editor");
const { Jobs } = await import("../jobs");
const { Maker } = await import("../maker");

const LINES = [{ text: "Bonjour.", language: "fr" }, { text: "Hello.", language: "en" }];

function open() {
  openWindow();
  const heard: Preview[] = [];
  const found = vi.fn();
  let show = (_: Playing) => {};
  const player = {
    play: async (preview: Preview, onState: (state: Playing) => void) => {
      heard.push(preview);
      show = onState;
      show("playing");
    },
    stop: vi.fn(() => show("stopped")),
  };
  const settings = { ...readSettings(null), folder: "D:/Sounds" };
  const editor = new Editor(settings, () => maker.draw());
  const maker: InstanceType<typeof Maker> = new Maker(editor, settings, player, new Jobs(byId("latest-files"), byId("progress")), vi.fn(), found);
  return { found, heard, maker, player, settings };
}

let made = 0;
beforeEach(() => {
  made = 0;
  invoke.mockReset().mockImplementation(async (command: string) => {
    if (command === "propose") return { extract: { lines: LINES, whole: true }, seconds: 90 };
    if (command === "destination") return { name: "Bonjour.mp3", folder: "D:\\Sounds" };
    if (command === "make_mp3") return { path: `D:/${++made}.mp3`, name: `${made}.mp3`, seconds: 2 };
    return null;
  });
});

test("a text is heard, then made with the same voices in the chosen folder", async () => {
  const { heard, maker, player, settings } = open();
  expect(byId<HTMLButtonElement>("make").disabled).toBe(true);
  type("Bonjour. Hello.");
  byId("preview").click();
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  expect(document.querySelector("#preview .wave")).not.toBeNull();
  expect(document.querySelector("#preview svg")).toBeNull();
  expect(heard[0]).toMatchObject({ lines: LINES, voices: { fr: "amelie", en: "ashley" }, speed: 1 });
  settings.voices.fr = "alex";
  maker.replay();
  await vi.waitFor(() => expect(heard).toHaveLength(2));
  expect(calls(invoke, "make_mp3")).toEqual([]);
  byId("make").click();
  expect(player.stop).toHaveBeenCalled();
  expect(document.querySelector("#preview .wave")).toBeNull();
  expect(byId("progress").textContent).not.toBe("");
  await vi.waitFor(() => expect(document.querySelector(".job.done")).not.toBeNull());
  expect(byId("progress").textContent).toBe("");
  expect(calls(invoke, "make_mp3")[0].job).toMatchObject({ words: { text: "Bonjour. Hello." }, voices: { fr: "alex" }, folder: "D:/Sounds" });
});

test("a second click on the preview stops it", async () => {
  const { heard, player } = open();
  type("Bonjour.");
  byId("preview").click();
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  expect(byId("preview").textContent).toBe("Preview");
  byId("preview").click();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(heard).toHaveLength(1);
});

test("the window proposes a name, and says how long the MP3 is", async () => {
  open();
  type("Bonjour.");
  await vi.waitFor(() => expect(byId<HTMLInputElement>("name").placeholder).toBe("Bonjour"));
  expect(byId("destination").textContent).toBe("Estimated length: 1 min 30 s");
  expect(byId("destination").title).toBe("D:\\Sounds\\Bonjour.mp3");
});

test("a chosen name is used for one MP3 only", async () => {
  open();
  type("Bonjour.");
  byId<HTMLInputElement>("name").value = " Chapter 1 ";
  byId("name").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(byId<HTMLInputElement>("name").value).toBe("");
  byId("make").click();
  await vi.waitFor(() => expect(calls(invoke, "make_mp3").map(({ job }) => job.name)).toEqual(["Chapter 1", null]));
});

test("only the two latest MP3 files stay, the newest first", async () => {
  open();
  type("Bonjour.");
  for (let click = 0; click < 3; click++) byId("make").click();
  await vi.waitFor(() => expect(made).toBe(3));
  await vi.waitFor(() => expect([...document.querySelectorAll("#latest-files li")].map((row) => row.textContent!.split(" ")[0])).toEqual(["3.mp3", "2.mp3"]));
});

test("the languages found in the text are told, and forgotten with the text", async () => {
  const { found } = open();
  type("Bonjour. Hello.");
  await vi.waitFor(() => expect(found).toHaveBeenLastCalledWith(["fr", "en"]));
  type("");
  expect(found).toHaveBeenLastCalledWith([]);
});
