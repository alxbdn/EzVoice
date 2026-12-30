// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Wave } from "../wave";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const cuts = (wave: Wave) => [...wave.el.children].map((column) => (column as HTMLElement).style.getPropertyValue("--cut"));

test("the wave follows the level of the sound, the newest at the end", () => {
  const levels = [0, 0.28, 0.9];
  const wave = new Wave();
  wave.start(() => levels.shift() ?? 0);
  vi.advanceTimersByTime(150);
  expect(cuts(wave).slice(-4)).toEqual(["12px", "12px", "6px", "0px"]);
  vi.advanceTimersByTime(50);
  expect(cuts(wave).slice(-4)).toEqual(["12px", "6px", "0px", "12px"]);
});

test("a stopped wave is flat and asks for no level", () => {
  const level = vi.fn(() => 1);
  const wave = new Wave();
  wave.start(level);
  vi.advanceTimersByTime(100);
  wave.stop();
  vi.advanceTimersByTime(500);
  expect(level).toHaveBeenCalledTimes(2);
  expect(new Set(cuts(wave))).toEqual(new Set([""]));
});
