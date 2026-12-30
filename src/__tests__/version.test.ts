import { expect, test } from "vitest";
import cargo from "../../src-tauri/Cargo.toml?raw";
import lock from "../../src-tauri/Cargo.lock?raw";
import about from "../../package.json";
import npm from "../../package-lock.json";
import tauri from "../../src-tauri/tauri.conf.json";
import notes from "../../.github/release-notes.md?raw";

test("the version is the same in every file", () => {
  const { version } = about;
  expect(tauri.version).toBe(version);
  expect([npm.version, npm.packages[""].version]).toEqual([version, version]);
  expect(/^version = "(.+)"/m.exec(cargo)?.[1]).toBe(version);
  expect(/name = "ezvoice"\r?\nversion = "(.+)"/.exec(lock)?.[1]).toBe(version);
});

test("the release notes name the four files of a release", () => {
  const files = [...notes.matchAll(/^\| `([^`]+)`/gm)].map((found) => found[1]);
  expect(files).toEqual(["setup.exe", "offline-setup.exe", "portable.zip", "portable-translation.zip"].map((end) => `EzVoice_VERSION_x64-${end}`));
});
