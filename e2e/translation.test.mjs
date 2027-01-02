import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openApp } from "./app.mjs";

const SENTENCE = "The old port wakes up slowly, and the boats leave one by one.";
let app;
let made;

before(async () => {
  app = await openApp();
  made = join(app.folder, "made");
  mkdirSync(made);
  await app.call((folder) => {
    localStorage.setItem("ezvoice.settings", JSON.stringify({ folder }));
    setTimeout(() => location.reload());
  }, made);
  await app.wait(1000);
  await app.until(`document.getElementById("folder").textContent === "made" && document.querySelectorAll("#target-lang svg").length > 0`);
});
after(() => app.close());

const sourceValue = () => app.run(`document.getElementById("text").value`);
const translatedValue = () => app.run(`document.getElementById("translation").value`);
const memory = () => Number(execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${app.child.pid}).PrivateMemorySize64`])) / 1024 ** 2;
const pickTarget = async (name) => {
  await app.click("target-lang");
  await app.until(`!document.getElementById("target-menu").hidden`);
  await app.call((language) => [...document.querySelectorAll("#target-menu button")].find((entry) => entry.textContent === language).click(), name);
};
const side = (place) => app.call((at) => document.querySelectorAll("#sides .side")[at].click(), place);
const finished = () => app.until(`!document.getElementById("translate").classList.contains("running") && document.getElementById("translation").value.trim().length > 0`, 60_000);

test("the language menu opens below its button, inside the window, with flags", async () => {
  await app.type(SENTENCE);
  await app.click("target-lang");
  await app.until(`!document.getElementById("target-menu").hidden`);
  assert.equal(await app.run(`(() => { const box = document.getElementById("target-menu").getBoundingClientRect();
    return box.top >= document.getElementById("target-lang").getBoundingClientRect().bottom && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight; })()`), true);
  assert.equal(await app.run(`document.querySelectorAll("#target-menu .lang-flag svg").length > 0`), true);
  await app.click("target-lang");
});

test("a text is translated into the right panel, heard and made, while the original stays on the left", async () => {
  await pickTarget("French");
  await app.click("translate");
  await finished();
  assert.equal(await sourceValue(), SENTENCE);
  assert.match(await translatedValue(), /port.*bateaux/i);
  await app.click("preview");
  await app.until(`document.getElementById("preview").classList.contains("playing")`);
  await app.click("make");
  await app.until(`!!document.querySelector("#latest-files .done")`, 60_000);
  assert.match(readdirSync(made)[0], /port.*\.mp3$/i);
  await side(0);
  assert.equal(await sourceValue(), SENTENCE);
  assert.equal(await app.run(`document.getElementById("pane-left").classList.contains("audio-target")`), true);
  await side(1);
  assert.match(await translatedValue(), /bateaux/i);
  assert.equal(await app.run(`document.getElementById("pane-right").classList.contains("audio-target")`), true);
});

test("a stopped translation clears the right panel and keeps the original intact", async () => {
  await side(0);
  await app.type(`${SENTENCE} `.repeat(20));
  await pickTarget("German");
  await app.click("translate");
  await app.wait(1_500);
  await app.click("translate");
  assert.equal(await sourceValue(), `${SENTENCE} `.repeat(20));
  assert.equal(await translatedValue(), "");
});

test("a long text is translated with its MP3, and a stop leaves no file", async () => {
  const before = readdirSync(made);
  await app.type(Array.from({ length: 150 }, (_, index) => `Boat ${index} leaves the port.`).join("\n\n"));
  await pickTarget("Spanish");
  await app.click("translate");
  await finished();
  assert.equal(await app.run(`document.getElementById("translation").readOnly`), true);
  await app.click("make");
  await app.until(`/Translating/.test(document.querySelector("#latest-files .state").textContent)`);
  await app.run(`document.querySelector("#latest-files .job:not(.done) button").click()`);
  await app.wait(1_500);
  assert.deepEqual(readdirSync(made), before);
  await side(0);
  await app.type(SENTENCE);
  await pickTarget("Italian");
  await app.click("translate");
  await finished();
  assert.match(await translatedValue(), /porto/i);
});

test("the voices and the translation stay under 4 GB together", () => {
  const used = Math.round(memory());
  console.log(`memory ${used} MB`);
  assert.ok(used < 4_000, `${used} MB`);
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
