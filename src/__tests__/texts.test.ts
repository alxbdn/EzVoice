import { expect, test } from "vitest";
import { errorText } from "../i18n";
import { clockText, lengthText } from "../length";

test("a length reads like a clock", () => {
  expect([0.2, 59.6, 192, 3725].map(lengthText)).toEqual(["1 s", "1 min 00 s", "3 min 12 s", "1 h 02 min"]);
  expect([0, 9.9, 75].map(clockText)).toEqual(["0:00", "0:09", "1:15"]);
});

test("an error code becomes a sentence, any other error is quoted", () => {
  expect(errorText("no-text")).not.toContain("no-text");
  expect(errorText(new Error("boom"))).toContain("boom");
});
