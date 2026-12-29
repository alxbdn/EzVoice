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
