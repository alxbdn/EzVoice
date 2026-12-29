import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, ftruncateSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { openApp } from "./app.mjs";

let app;
before(async () => { app = await openApp(); });
after(() => app?.close());

const value = () => app.run(`document.getElementById("text").value`);

function zip(files) {
  const parts = [];
  const directory = [];
  let at = 0;
  for (const [name, content, times = 1] of files) {
    const data = deflateRawSync(content);
    const names = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(names.length, 26);
    parts.push(local, names, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(content.length, 24);
    entry.writeUInt16LE(names.length, 28);
    entry.writeUInt32LE(at, 42);
    directory.push(entry, names);
    at += 30 + names.length + data.length;
  }
  const listed = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(listed.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, listed, end]);
}

function book(chapters) {
  const ids = chapters.map((_, index) => `c${index}`);
  return zip([
    ["META-INF/container.xml", Buffer.from(`<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="b.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)],
    ["b.opf", Buffer.from(`<package xmlns="http://www.idpf.org/2007/opf"><metadata><language xmlns="http://purl.org/dc/elements/1.1/">en</language></metadata><manifest>${ids.map((id) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${ids.map((id) => `<itemref idref="${id}"/>`).join("")}</spine></package>`)],
    ...chapters.map((body, index) => [`c${index}.xhtml`, Buffer.from(`<html xmlns="http://www.w3.org/1999/xhtml"><body>${body}</body></html>`)]),
  ]);
}

test("the window shows everything it needs, and nothing is cut off", async () => {
  assert.deepEqual(await app.run(`[...document.querySelectorAll("button,select,input,textarea")].filter((item) => !item.hidden
    && !(item.textContent.trim() || item.title || item.labels?.length || item.getAttribute("aria-label"))).map((item) => item.id)`), []);
  assert.equal(await app.run(`document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight`), true);
  assert.equal(await app.run(`document.getElementById("make").disabled && document.getElementById("preview").disabled`), true);
});

test("the app brings the Visual C++ runtime that it needs", () => {
  const loaded = execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${app.child.pid}).Modules.FileName`]).toString().split(/\r?\n/);
  const runtime = loaded.filter((path) => /\\(msvcp|vcruntime)140[^\\]*\.dll$/i.test(path));
  assert.notEqual(runtime.length, 0);
  assert.deepEqual(runtime.filter((path) => dirname(path).toLowerCase() !== dirname(app.child.spawnfile).toLowerCase()), []);
});

test("a dropped file opens, and closes to give the typed text back", async () => {
  await app.type("My own text.");
  await app.drop([app.file("notes.md", "# Harbour\n\nThe *tide* is high.")]);
  await app.until(`document.getElementById("text").value.includes("tide")`);
  assert.equal(await app.text("file-name"), "notes.md");
  await app.click("close-file");
  assert.equal(await value(), "My own text.");
});

test("a book opens in the order of its chapters", async () => {
  await app.drop([app.file("book.epub", book(["<p>One.</p><script>window.hacked = 1</script>", "<p onclick='hacked=1'>Two.</p><img src='x' onerror='window.hacked=1'/>"]))]);
  await app.until(`/One\\.[^]*Two\\./.test(document.getElementById("text").value)`);
  assert.equal(await app.run(`typeof window.hacked`), "undefined");
  await app.click("close-file");
});

test("a broken file says why and the window goes on", async () => {
  const huge = join(app.folder, "huge.txt");
  const file = openSync(huge, "w");
  ftruncateSync(file, 6 * 1024 ** 3);
  closeSync(file);
  mkdirSync(join(app.folder, "folder.txt"));
  const bomb = Buffer.from(`<p>${"a ".repeat(15_000_000)}</p>`).toString();
  const broken = [
    [app.file("empty.txt", ""), /no text/], [app.file("binary.txt", Buffer.from([0, 1, 2, 3])), /Only/], [app.file("program.exe", "MZ"), /Only/],
    [app.file("fake.pdf", "not a pdf"), /./], [app.file("cut.pdf", "%PDF-1.7\n1 0 obj\n<<"), /./], [app.file("fake.epub", "PK"), /open/],
    [app.file("bomb.epub", book(Array(40).fill(bomb))), /too large/], [huge, /too large/], [join(app.folder, "folder.txt"), /open/], [join(app.folder, "lost.txt"), /open/],
  ];
  const long = app.file("long.epub", book(["<p>Hi.</p>".repeat(200_000)]));
  await app.drop([long]);
  await app.until(`document.getElementById("text").value.length > 700_000`);
  await app.click("close-file");
  await app.type("Still here.");
  for (const [path, reason] of broken) {
    await app.drop([path]);
    await app.until(`document.getElementById("reading").classList.contains("failed")`, 10_000).catch(() => assert.fail(`${path} gave no message`));
    assert.match(await app.text("reading"), reason, path);
    assert.equal(await value(), "Still here.", path);
    await app.run(`document.getElementById("reading").classList.remove("failed")`);
  }
  assert.equal(app.child.exitCode, null);
});

test("nothing in the window can reach the network or leave the app", async () => {
  const blocked = (code) => app.run(`Promise.race([(${code}), new Promise((done) => setTimeout(() => done("blocked"), 1500))])`);
  assert.equal(await blocked(`fetch("https://example.com", { mode: "no-cors" }).then(() => "open", () => "blocked")`), "blocked");
  assert.equal(await blocked(`new Promise((done) => { const image = new Image(); image.onload = () => done("open"); image.onerror = () => done("blocked"); image.src = "https://example.com/favicon.ico"; })`), "blocked");
  assert.equal(await blocked(`new Promise((done) => { try { const socket = new WebSocket("wss://example.com"); socket.onopen = () => done("open"); socket.onerror = () => done("blocked"); } catch { done("blocked"); } })`), "blocked");
  assert.equal(await app.run(`(() => { const script = document.createElement("script"); script.textContent = "window.hacked = 1"; document.body.append(script); script.remove(); return typeof window.hacked; })()`), "undefined");
  await app.run(`void window.open("https://example.com")`);
  for (const url of ["https://example.com/?text=secret", "file:///C:/Windows/win.ini", "data:text/html,hello"]) {
    await app.call((address) => void setTimeout(() => { location.href = address; }), url);
    await app.wait(700);
    assert.equal(await app.run(`location.origin`), "http://tauri.localhost", url);
  }
});

test("a command refuses what the window never sends", async () => {
  const secret = app.file("secret.json", "{}");
  const text = { text: "Hello.", pages: false, language: "en", first: "en" };
  const job = { words: text, name: null, source: null, folder: app.folder, voices: {}, speed: 1 };
  const refused = [
    ["read_text", { path: secret }, "unknown-file"], ["read_text", { path: `${secret}:x.txt` }, "cannot-read"], ["read_book", { path: secret }, "unknown-file"],
    ["read_text", { path: join(app.folder, "..", "none", "x.txt") }, "cannot-read"], ["listen", { path: secret }, "cannot-read"],
    ["show_in_folder", { path: "C:\\Windows\\win.ini" }, "cannot-read"], ["listen", { path: "C:\\Windows\\System32\\calc.exe" }, "cannot-read"],
    ["destination", { place: { name: null, source: null, folder: "relative" }, text: "a" }, "no-folder"],
    ["destination", { place: { name: null, source: null, folder: join(app.folder, "gone") }, text: "a" }, "no-folder"],
    ["make_mp3", { job: { ...job, words: { ...text, text: " *** " } }, progress: "__CHANNEL__:1" }],
    ["propose", { words: { ...text, language: "xx" } }], ["propose", { words: { ...text, text: "" } }],
    ["ocr_image", { data: "data:image/png;base64,AAAA", language: "" }], ["ocr_image", { data: "%%%", language: "" }],
    ["plugin:dialog|save", { options: {} }], ["plugin:shell|open", { path: "https://example.com" }], ["plugin:fs|read_file", { path: secret }],
  ];
  for (const [command, args, code] of refused) {
    const { ok, error } = await app.invoke(command, args);
    assert.equal(ok, undefined, `${command} ${JSON.stringify(args)} worked`);
    if (code) assert.equal(error, code, `${command} ${JSON.stringify(args)}`);
  }
  for (const name of ["..\\..\\evil", "C:\\evil", "a/b", "nul", "x:stream", "evil.mp3\u0000.exe"]) {
    const { ok } = await app.invoke("destination", { place: { name, source: null, folder: app.folder }, text: "a" });
    assert.equal(ok.folder, app.folder, name);
    assert.match(ok.name, /^[^\\/:]+\.mp3$/, name);
  }
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
