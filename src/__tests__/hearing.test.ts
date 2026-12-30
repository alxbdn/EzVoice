// @vitest-environment happy-dom
import { beforeEach, expect, test } from "vitest";
import { Hearing, loudness } from "../hearing";
import css from "../style.css?raw";
import { byId, openWindow } from "./window";

let hearing: Hearing;
const cuts = () => [...byId("voice").querySelectorAll("i")].map((column) => column.style.getPropertyValue("--cut"));

beforeEach(() => {
  openWindow();
  hearing = new Hearing();
});

test("the bar shows only while the microphone listens", () => {
  expect(byId("voice").hidden).toBe(true);
  hearing.show("listening");
  expect(byId("voice").hidden).toBe(false);
  hearing.show("writing");
  expect(byId("voice").hidden).toBe(true);
  expect(byId("hearing").hidden).toBe(false);
});

test("the bar follows the voice, and stays flat when the microphone hears nothing", () => {
  hearing.show("listening");
  for (const level of [0, 0.03, 0.3]) hearing.hear(level);
  expect(cuts().slice(-3)).toEqual(["12px", "6px", "0px"]);
  for (let at = 0; at < 3; at++) hearing.hear(0);
  expect(cuts().slice(-3)).toEqual(["12px", "12px", "12px"]);
  expect(byId("dictate").style.getPropertyValue("--level")).toBe("0");
});

test("a new dictation starts with a flat bar", () => {
  hearing.show("listening");
  hearing.hear(0.3);
  hearing.show("idle");
  hearing.show("listening");
  expect(new Set(cuts())).toEqual(new Set([""]));
});

test("a quiet voice is seen, and the noise of a room is not", () => {
  expect(loudness(0.02)).toBeGreaterThan(0.4);
  expect(loudness(0.002)).toBe(0);
  expect(loudness(1)).toBe(1);
});

test("the microphone button moves only with the voice", () => {
  expect(css).toMatch(/#dictate\.on \{[^}]*var\(--level, 0\)/);
  expect(css).not.toMatch(/#dictate\.on[^{]*\{[^}]*animation/);
});

test("a problem with the microphone is said in place of the bar", () => {
  hearing.show("listening");
  hearing.show("idle");
  hearing.fail("no-microphone");
  expect(byId("voice").hidden).toBe(true);
  expect(byId("hearing").hidden).toBe(false);
  expect(byId("hearing").classList.contains("failed")).toBe(true);
});
