// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { byId, calls, openWindow } from "./window";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, Channel: class { onmessage = null; } }));
const { Downloads, sizeText } = await import("../downloads");

interface Asked { id: number; name: string; progress: { onmessage: (share: number) => void } }
let asked: { given: Asked; done: () => void; fail: (error: string) => void }[] = [];
let ready: string[] = [];

beforeEach(() => {
  openWindow();
  asked = [];
  ready = [];
  invoke.mockReset().mockImplementation((command: string, given: Asked) => {
    if (command === "downloads") return Promise.resolve(["translation", "de", "en", "fr"].map((id) => ({ id, size: id === "translation" ? 1_140_000_000 : 134_000_000, ready: ready.includes(id) })));
    if (command === "download") return new Promise<void>((done, fail) => asked.push({ given, done, fail }));
    return Promise.resolve();
  });
});

const dialog = () => byId<HTMLDialogElement>("downloads");
const box = (id: string) => byId<HTMLInputElement>(`offer-${id}`);
const row = (id: string) => box(id).closest("label")!.textContent;
const settled = () => new Promise((done) => setTimeout(done));

test("without a language, the window offers the one of the computer first", async () => {
  await new Downloads(vi.fn()).show();
  expect(dialog().open).toBe(true);
  expect([...byId("offers").querySelectorAll(".name")].map(({ textContent }) => textContent)).toEqual(["French", "English", "German", "Translation"]);
  expect([box("en").checked, box("fr").checked]).toEqual([true, false]);
  expect(byId("download").textContent).toBe("Download · 134 MB");
  box("en").click();
  expect(byId<HTMLButtonElement>("download").disabled).toBe(true);
});

test("with a language, the rest is offered only when it is asked for", async () => {
  ready = ["fr"];
  const downloads = new Downloads(vi.fn());
  await downloads.show();
  expect([dialog().open, byId("more").hidden, box("fr").disabled]).toEqual([false, false, true]);
  downloads.open("translation");
  expect([dialog().open, box("translation").checked, byId("download").textContent]).toEqual([true, true, "Download · 1.1 GB"]);
});

test("the downloads come one after the other, then the window closes", async () => {
  const added = vi.fn();
  await new Downloads(added).show();
  box("fr").click();
  byId("download").click();
  asked[0]!.given.progress.onmessage(0.5);
  expect([asked[0]!.given.name, row("fr"), byId("more").textContent]).toEqual(["fr", "FrenchVictoire, Arthur50 %", "Downloading… 25 %"]);
  asked[0]!.done();
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  expect([added.mock.calls.length, byId("more").textContent]).toEqual([1, "Downloading… 50 %"]);
  asked[1]!.done();
  await vi.waitFor(() => expect(dialog().open).toBe(false));
  expect([added.mock.calls.length, row("en")]).toEqual([2, "EnglishViolet, OliverInstalled"]);
});

test("a stop ends every download, and a new start asks again", async () => {
  await new Downloads(vi.fn()).show();
  byId("download").click();
  expect(byId("download").textContent).toBe("Stop");
  byId("download").click();
  expect(calls(invoke, "stop_download")).toEqual([{ id: asked[0]!.given.id }]);
  asked[0]!.fail("stopped");
  await settled();
  expect([byId("download-problem").textContent, dialog().open, box("en").checked]).toEqual(["", true, true]);
  byId("download").click();
  expect(asked[1]!.given.id).toBeGreaterThan(asked[0]!.given.id);
});

test("a failed download says why, even when its window was closed", async () => {
  await new Downloads(vi.fn()).show();
  byId("download").click();
  byId("close-downloads").click();
  asked[0]!.fail("no-connection");
  await vi.waitFor(() => expect(dialog().open).toBe(true));
  expect(byId("download-problem").textContent).toMatch(/connection/);
  expect(byId<HTMLButtonElement>("download").disabled).toBe(false);
});

test("a size is short", () => expect([sizeText(134_123_456), sizeText(1_142_609_719)]).toEqual(["134 MB", "1.1 GB"]));
