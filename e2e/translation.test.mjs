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
  await app.until(`document.getElementById("folder").textContent === "made" && document.getElementById("translate").hasAttribute("popovertarget")`);
});
after(() => app.close());

const value = () => app.run(`document.getElementById("text").value`);
const memory = () => Number(execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${app.child.pid}).PrivateMemorySize64`])) / 1024 ** 2;
const into = (name) => app.call((language) => [...document.querySelectorAll("#translate-into button")].find((entry) => entry.textContent === language).click(), name);
const side = (place) => app.call((at) => document.querySelectorAll("#sides .side")[at].click(), place);
const finished = () => app.until(`!!document.querySelector("#translate[popovertarget]") && document.getElementById("sides").hidden === false`, 60_000);

test("the menu opens above its button, inside the window", async () => {
  await app.type(SENTENCE);
  await app.click("translate");
  await app.until(`document.getElementById("translate-into").matches(":popover-open")`);
  assert.equal(await app.run(`(() => { const box = document.getElementById("translate-into").getBoundingClientRect();
    return box.top >= 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= document.getElementById("translate").getBoundingClientRect().top; })()`), true);
});

test("a text is translated, heard and made, and the original comes back", async () => {
  await into("French");
  await finished();
  assert.match(await value(), /port.*bateaux/i);
  await app.click("preview");
  await app.until(`document.getElementById("preview").classList.contains("playing")`);
  await app.click("make");
  await app.until(`!!document.querySelector("#latest-files .done")`, 60_000);
  assert.match(readdirSync(made)[0], /port.*\.mp3$/i);
  await side(0);
  assert.equal(await value(), SENTENCE);
  await side(1);
  assert.match(await value(), /bateaux/i);
});

test("a stopped translation gives the original back", async () => {
  await side(0);
  await app.type(`${SENTENCE} `.repeat(20));
  await into("German");
  await app.wait(1_500);
  await app.click("translate");
  assert.equal(await value(), `${SENTENCE} `.repeat(20));
  assert.equal(await app.run(`document.getElementById("sides").hidden`), true);
});

test("a long text is translated with its MP3, and a stop leaves no file", async () => {
  const before = readdirSync(made);
  await app.type(Array.from({ length: 150 }, (_, index) => `Boat ${index} leaves the port.`).join("\n\n"));
  await into("Spanish");
  await finished();
  assert.equal(await app.run(`document.getElementById("text").readOnly`), true);
  await app.click("make");
  await app.until(`/Translating/.test(document.querySelector("#latest-files .state").textContent)`);
  await app.run(`document.querySelector("#latest-files .job:not(.done) button").click()`);
  await app.wait(1_500);
  assert.deepEqual(readdirSync(made), before);
  await side(0);
  await app.type(SENTENCE);
  await into("Italian");
  await finished();
  assert.match(await value(), /porto/i);
});

test("a dropped file ends the translation, and the typed text comes back", async () => {
  await side(0);
  await into("Dutch");
  await app.drop([app.file("notes.txt", "Another text.")]);
  await app.until(`document.getElementById("text").value === "Another text."`);
  await app.click("close-file");
  assert.equal(await value(), SENTENCE);
});

test("the voices and the translation stay under 4 GB together", () => {
  const used = Math.round(memory());
  console.log(`memory ${used} MB`);
  assert.ok(used < 4_000, `${used} MB`);
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
