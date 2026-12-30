import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openApp } from "./app.mjs";

const SENTENCES = {
  fr: "Le vieux port se réveille doucement.", en: "The old port wakes up slowly.", es: "El viejo puerto se despierta despacio.", de: "Der alte Hafen wacht langsam auf.",
  it: "Il vecchio porto si sveglia piano.", pt: "O velho porto acorda devagar.", nl: "De oude haven wordt langzaam wakker.",
};
const sounds = mkdtempSync(join(tmpdir(), "ezvoice-sound-"));
const microphone = join(sounds, "said.raw");
let app;
let made;

before(async () => {
  app = await openApp({ env: { EZVOICE_MICROPHONE: microphone } });
  made = join(app.folder, "made");
  mkdirSync(made);
  await app.call((folder) => {
    localStorage.setItem("ezvoice.settings", JSON.stringify({ folder }));
    setTimeout(() => location.reload());
  }, made);
  await app.wait(1000);
  await app.until(`document.getElementById("folder").textContent === "made" && !document.getElementById("dictate").hidden`);
});
after(async () => {
  await app?.close();
  rmSync(sounds, { recursive: true, force: true });
});

const memory = () => Number(execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${app.child.pid}).PrivateMemorySize64`])) / 1024 ** 2;
const heard = () => app.until(`document.getElementById("preview").classList.contains("playing")`);
const quiet = () => app.until(`!/playing|loading/.test(document.getElementById("preview").className)`);
const rows = (kind) => app.run(`document.querySelectorAll("#latest-files .${kind}").length`);
const idle = (ms) => app.until(`!document.querySelector("#latest-files .job:not(.done)")`, ms);

async function make(name, text, ms = 60_000) {
  await app.type(text);
  await app.run(`document.getElementById("name").focus()`);
  await app.send("Input.insertText", { text: name });
  await app.click("make");
  await idle(ms);
  return readFileSync(join(made, `${name}.mp3`));
}

const sound = (language, text) => app.call((of, words) => new Promise((done, failed) => {
  const internals = window.__TAURI_INTERNALS__;
  const parts = [];
  let wanted = Infinity;
  const finish = () => { if (parts.filter(Boolean).length >= wanted) done(parts.flatMap((part) => [...part])); };
  const id = internals.transformCallback(({ message, index }) => {
    if (message === undefined) return;
    parts[index] = new Float32Array(message instanceof ArrayBuffer ? message : new Uint8Array(message).buffer);
    finish();
  });
  internals.invoke("preview", { preview: { lines: [{ text: words, language: of }], voices: {}, speed: 1 }, sound: "__CHANNEL__:" + id })
    .then((count) => { wanted = count; finish(); }, failed);
}), language, text);

test("a text is heard, then made with its name in the chosen folder", async () => {
  await app.type(SENTENCES.en);
  await app.click("preview");
  await heard();
  const mp3 = await make("Chapter 1", SENTENCES.en);
  await quiet();
  assert.equal(mp3[0], 0xff);
  assert.ok(mp3.length > 10_000, `${mp3.length} bytes`);
  await make("Chapter 1", SENTENCES.en);
  assert.deepEqual(readdirSync(made).sort(), ["Chapter 1 (2).mp3", "Chapter 1.mp3"]);
});

test("a dictation gives back what a voice says", async () => {
  const said = await sound("en", "Hello, this is a short dictation test.");
  const slower = Float32Array.from({ length: Math.floor(said.length / 1.5) }, (_, at) => {
    const place = Math.floor(at * 1.5);
    return at % 2 ? (said[place] + said[place + 1]) / 2 : said[place];
  });
  writeFileSync(microphone, Buffer.from(slower.buffer));
  await app.type("Before.");
  await app.click("dictate");
  await app.until(`[...document.querySelectorAll("#voice i")].some((column) => column.style.getPropertyValue("--cut") === "0px")`);
  await app.wait(4_000);
  await app.click("dictate");
  await app.until(`document.getElementById("hearing").hidden`);
  assert.match(await app.run(`document.getElementById("text").value`), /^Before\. .*short dictation test/i);
});

test("a preview and a dictation work while an MP3 is made, and a stopped MP3 leaves no file", async () => {
  const before = readdirSync(made);
  await app.type(`${SENTENCES.en} `.repeat(3_000));
  await app.click("make");
  await app.until(`/[1-9]|0 %/.test(document.querySelector("#latest-files .state").textContent)`);
  await app.click("preview");
  await heard();
  await app.click("dictate");
  await app.wait(2_000);
  await app.click("dictate");
  await app.until(`document.getElementById("hearing").hidden`, 30_000);
  assert.equal(await rows("failed"), 0);
  assert.equal(readdirSync(made).filter((name) => name.endsWith(".part")).length, 1);
  await app.run(`document.querySelector("#latest-files .job:not(.done) button").click()`);
  await app.wait(1_500);
  assert.deepEqual(readdirSync(made), before);
});

test("strange texts end with a sound or a reason", async () => {
  const strange = {
    emoji: "🎉🎉🎉 👩‍👩‍👧 !!! 🎉", marks: "?!… — « » *** ###", word: "a".repeat(3_000), digits: "9".repeat(400), rtl: "مرحبا שלום", accents: "e\u0301\u0301\u0301\u0301".repeat(50),
    hidden: "\u200b\u200e\u0000a\ufeff", lines: "\n".repeat(5_000) + "End.", chinese: "你好，世界。", tags: "<script>alert(1)</script> <speak>hi</speak>",
  };
  for (const [name, text] of Object.entries(strange)) {
    const { ok, error } = await app.invoke("propose", { words: { text, language: null, first: "en" } });
    assert.ok(error || ok, name);
    if (error) continue;
    await app.type(text);
    const start = Date.now();
    await app.click("make");
    await app.until(`!document.querySelector("#latest-files .job:not(.done):not(.failed)")`, 40_000).catch(() => assert.fail(`${name} never ends`));
    console.log(`${name}: ${((Date.now() - start) / 1000).toFixed(1)} s, ${await app.run(`document.querySelector("#latest-files .state").textContent`)}`);
    await app.run(`document.querySelectorAll("#latest-files .failed button[title=Remove]").forEach((button) => button.click())`);
  }
  assert.equal(app.child.exitCode, null);
});

test("the memory stays bounded with every language and 100 hurried previews", async () => {
  const used = [];
  for (const [language, text] of Object.entries(SENTENCES)) {
    assert.ok((await sound(language, text)).length > 24_000, language);
    used.push(Math.round(memory()));
  }
  await app.type(SENTENCES.en);
  for (let click = 0; click < 100; click++) {
    await app.click("preview");
    await app.wait(20);
  }
  await quiet().catch(() => app.click("preview"));
  await app.click("preview");
  await heard();
  await quiet();
  const end = Math.round(memory());
  console.log(`memory per language ${used.join(", ")} MB, at the end ${end} MB`);
  assert.ok(Math.max(...used, end) < 3_000, `${Math.max(...used, end)} MB`);
  assert.ok(end < Math.max(...used) + 300, `${end} MB after ${used}`);
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
