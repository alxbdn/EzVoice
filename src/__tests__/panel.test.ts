// @vitest-environment happy-dom
import { expect, test, vi } from "vitest";
import { readSettings } from "../settings";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
document.body.innerHTML = `<select id="language"></select><div id="voices"></div><input id="speed" type="range" min="0.5" max="2" step="0.05" />
  <output id="speed-value"></output><div id="latest" hidden><ul id="latest-files"></ul></div>`;
const { Panel } = await import("../panel");

test("the panel shows the two latest MP3 files, the newest first", () => {
  const panel = new Panel(readSettings(null), { voices: vi.fn(), language: vi.fn(), speed: vi.fn(), sample: vi.fn() });
  for (const name of ["a.mp3", "b.mp3", "c.mp3"]) panel.made({ path: `C:/${name}`, name, seconds: 2 });
  const rows = [...document.querySelectorAll("#latest-files li")];
  expect(rows.map((row) => row.textContent!.split(" ")[0])).toEqual(["c.mp3", "b.mp3"]);
  expect(document.getElementById("latest")!.hidden).toBe(false);
});

test("a language that is not installed goes back to automatic", () => {
  const settings = readSettings('{"language":"nl"}');
  const panel = new Panel(settings, { voices: vi.fn(), language: vi.fn(), speed: vi.fn(), sample: vi.fn() });
  expect(document.querySelectorAll("#voices .speaker")).toHaveLength(1);
  panel.show(["fr", "en"]);
  expect(settings.language).toBeNull();
  expect(document.querySelectorAll("#voices .speaker")).toHaveLength(2);
});
