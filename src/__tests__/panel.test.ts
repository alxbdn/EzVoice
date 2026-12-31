// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";
import { readSettings } from "../settings";
import { byId, openWindow } from "./window";

const chosen = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: chosen }));
const { Panel } = await import("../panel");
const events = () => ({ voices: vi.fn(), language: vi.fn(), speed: vi.fn(), folder: vi.fn(), sample: vi.fn() });

beforeEach(openWindow);

test("a language that is not installed goes back to automatic", () => {
  const settings = readSettings('{"language":"nl"}');
  const panel = new Panel(settings, events());
  expect(document.querySelectorAll("#voices .speaker")).toHaveLength(1);
  panel.show(["fr", "en"]);
  expect(settings.language).toBeNull();
  expect(document.querySelectorAll("#voices .speaker")).toHaveLength(2);
});

test("the chosen folder stays until the person goes back to automatic", async () => {
  const settings = readSettings(null);
  const on = events();
  new Panel(settings, on);
  chosen.mockResolvedValueOnce(null).mockResolvedValueOnce("D:\\My sounds");
  byId("folder").querySelector("button")!.click();
  await vi.waitFor(() => expect(chosen).toHaveBeenCalledOnce());
  expect(settings.folder).toBeNull();
  byId("folder").querySelector("button")!.click();
  await vi.waitFor(() => expect(settings.folder).toBe("D:\\My sounds"));
  expect(byId("folder").textContent).toBe("My sounds");
  expect(readSettings(localStorage.getItem("ezvoice.settings")).folder).toBe("D:\\My sounds");
  byId("folder").querySelectorAll("button")[1]!.click();
  expect(settings.folder).toBeNull();
  expect(on.folder).toHaveBeenCalledTimes(2);
});

test("the sidebar folds, and stays folded", () => {
  const settings = readSettings(null);
  new Panel(settings, events());
  byId("fold").click();
  expect(document.body.classList.contains("folded")).toBe(true);
  expect(readSettings(localStorage.getItem("ezvoice.settings")).folded).toBe(true);
  byId("fold").click();
  expect(document.body.classList.contains("folded")).toBe(false);
});

const voice = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("#voices button")].find((button) => button.textContent === name)!;
const detected = () => [...document.querySelectorAll<HTMLElement>("#voices .detected")].map((row) => row.dataset.language);

test("a voice is one button, which chooses it and lets the person hear it", () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const settings = readSettings(null);
  const on = events();
  new Panel(settings, on);
  expect(document.querySelectorAll("#voices button")).toHaveLength(14);
  expect(document.querySelector("#voices svg")).toBeNull();
  voice("Oliver").click();
  expect(settings.voices.en).toBe("oliver");
  expect(voice("Oliver").getAttribute("aria-checked")).toBe("true");
  expect(play).toHaveBeenCalledOnce();
  on.voices.mockReturnValue(true);
  voice("Violet").click();
  expect(settings.voices.en).toBe("violet");
  expect(play).toHaveBeenCalledOnce();
  play.mockRestore();
});

test("the languages found in the text stand out, unless the person chose one", () => {
  const settings = readSettings(null);
  const panel = new Panel(settings, events());
  expect(detected()).toEqual([]);
  panel.detect(["en", "fr", "en"]);
  expect(detected()).toEqual(["fr", "en"]);
  voice("Oliver").click();
  expect(detected()).toEqual(["fr", "en"]);
  byId<HTMLSelectElement>("language").value = "en";
  byId("language").dispatchEvent(new Event("change"));
  expect(detected()).toEqual([]);
});
