import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { openApp } from "./app.mjs";

let app;
before(async () => { app = await openApp(); });
after(() => app?.close());

const value = () => app.run(`document.getElementById("text").value`);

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

async function drop(id, data) {
  const { x, y } = await app.call((name) => {
    const box = document.getElementById(name).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, id);
  for (const type of ["dragEnter", "dragOver", "drop"]) await app.send("Input.dispatchDragEvent", { type, x, y, data: { ...data, dragOperationsMask: 1 } });
}

test("a file cannot be dropped, and the typed text stays", async () => {
  await app.type("My own text.");
  await app.run(`window.refused = []; for (const moment of ["dragover", "drop"]) addEventListener(moment, (event) => refused.push(event.defaultPrevented && event.dataTransfer.dropEffect))`);
  const path = app.file("notes.txt", "Another text.");
  for (const id of ["text", "sidebar"]) {
    await app.run(`void (refused.length = 0)`);
    await drop(id, { items: [], files: [path] });
    await app.until(`refused.length > 0`);
    assert.equal(await app.run(`refused.every((effect) => effect === "none")`), true, id);
    await app.wait(300);
    assert.equal(await app.run(`location.origin`), "http://tauri.localhost", id);
    assert.equal(await value(), "My own text.", id);
  }
});

test("a selected text can be dropped in the frame", async () => {
  await app.type("One. ");
  await drop("text", { items: [{ mimeType: "text/plain", data: "Two." }, { mimeType: "text/html", data: "<b>Two.</b>" }], files: [] });
  await app.until(`document.getElementById("text").value === "One. Two."`);
  assert.equal(await app.run(`document.getElementById("make").disabled`), false);
});

test("a text is pasted from anywhere in the window, and a copied file is not", async () => {
  const paste = (fill) => app.run(`(() => { const clipboardData = new DataTransfer(); ${fill}; document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true })); })()`);
  await app.type("One.");
  await paste(`clipboardData.setData("text/plain", "Two.")`);
  assert.equal(await value(), "One. Two.");
  await paste(`clipboardData.items.add(new File(["Three."], "notes.txt", { type: "text/plain" }))`);
  assert.equal(await value(), "One. Two.");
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
  const text = { text: "Hello.", language: "en", first: "en" };
  const job = { words: text, name: null, folder: app.folder, voices: {}, speed: 1 };
  const refused = [
    ["read_text", { path: secret }], ["read_book", { path: secret }], ["files_given", {}], ["listen", { path: secret }, "cannot-read"],
    ["show_in_folder", { path: "C:\\Windows\\win.ini" }, "cannot-read"], ["listen", { path: "C:\\Windows\\System32\\calc.exe" }, "cannot-read"],
    ["destination", { place: { name: null, folder: "relative" }, text: "a" }, "no-folder"],
    ["destination", { place: { name: null, folder: join(app.folder, "gone") }, text: "a" }, "no-folder"],
    ["make_mp3", { job: { ...job, words: { ...text, text: " *** " } }, progress: "__CHANNEL__:1" }],
    ["propose", { words: { ...text, language: "xx" } }], ["propose", { words: { ...text, text: "" } }],
    ["plugin:dialog|save", { options: {} }], ["plugin:shell|open", { path: "https://example.com" }], ["plugin:fs|read_file", { path: secret }],
  ];
  for (const [command, args, code] of refused) {
    const { ok, error } = await app.invoke(command, args);
    assert.equal(ok, undefined, `${command} ${JSON.stringify(args)} worked`);
    if (code) assert.equal(error, code, `${command} ${JSON.stringify(args)}`);
  }
  for (const name of ["..\\..\\evil", "C:\\evil", "a/b", "nul", "x:stream", "evil.mp3\u0000.exe"]) {
    const { ok } = await app.invoke("destination", { place: { name, folder: app.folder }, text: "a" });
    assert.equal(ok.folder, app.folder, name);
    assert.match(ok.name, /^[^\\/:]+\.mp3$/, name);
  }
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
