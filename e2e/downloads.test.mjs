import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openApp } from "./app.mjs";

const NAMES = ["weights", "tokenizer.json", "victoire.voice", "arthur.voice"];
const content = (name) => Buffer.from(name.repeat(20_000));
const asked = [];
const server = createServer((request, response) => {
  const name = request.url.replace("/voices-fr-", "");
  const start = Number(/bytes=(\d+)-/.exec(request.headers.range ?? "")?.[1] ?? 0);
  const cut = name === "weights" && !asked.some((one) => one.name === name);
  asked.push({ name, start, headers: request.headers });
  if (!NAMES.includes(name)) return response.writeHead(404).end();
  const all = content(name);
  response.writeHead(start ? 206 : 200, { "content-length": all.length - start, "content-range": `bytes ${start}-${all.length - 1}/${all.length}` });
  if (cut) return response.write(all.subarray(0, 50_000), () => setTimeout(() => response.destroy(), 100));
  response.end(all.subarray(start));
});

let app;
before(async () => {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const files = NAMES.map((name) => ({ path: `voices/fr/${name}`, size: content(name).length, sha256: createHash("sha256").update(content(name)).digest("hex") }));
  const broken = [{ path: "voices/en/weights", size: 5, sha256: "0".repeat(64) }];
  app = await openApp({ offers: { from: `http://127.0.0.1:${server.address().port}`, items: [{ id: "fr", files }, { id: "en", files: broken }] } });
});
after(async () => {
  await app?.close();
  server.close();
});

const pick = (...names) => app.call((wanted) => {
  for (const box of document.querySelectorAll("#offers input:not(:disabled)")) if (box.checked !== wanted.includes(box.id.slice(6))) document.getElementById(box.id).click();
}, names);

test("without a voice, the app opens on the list of languages, and it fits", async () => {
  await app.until(`document.getElementById("downloads").open`);
  assert.equal(await app.run(`document.getElementById("offer-en").checked`), true);
  assert.equal(await app.run(`(() => { const { top, bottom } = document.getElementById("downloads").getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; })()`), true);
});

test("a file that is not on the server says so, and the app goes on", async () => {
  await pick("en");
  await app.click("download");
  await app.until(`document.getElementById("download-problem").textContent.includes("connection")`);
  assert.deepEqual((await app.invoke("languages")).ok, []);
});

test("a language comes, even when the connection is cut, and the app can use it at once", async () => {
  await app.run(`document.getElementById("text").value = "Bonjour."; document.getElementById("text").dispatchEvent(new Event("input"))`);
  await app.until(`document.getElementById("destination").textContent.includes("Add a language")`);
  await pick("fr");
  await app.click("download");
  await app.until(`!document.getElementById("downloads").open`);
  assert.deepEqual((await app.invoke("languages")).ok, ["fr"]);
  await app.until(`document.getElementById("destination").textContent.includes("Estimated length")`);
  assert.deepEqual(asked.filter(({ name }) => name === "weights").map(({ start }) => start > 0), [false, true]);
  for (const name of NAMES) assert.deepEqual(readFileSync(join(app.folder, "models", "voices", "fr", name)), content(name));
  assert.equal(existsSync(join(app.folder, "models", "voices", "fr", "weights.part")), false);
});

test("a download says nothing about the person or the text", () => {
  for (const { headers } of asked) assert.deepEqual(Object.keys(headers).filter((name) => !["host", "user-agent", "accept", "range"].includes(name)), []);
});

test("a command only downloads what is in the list", async () => {
  for (const name of ["", "../fr", "https://example.com/a", "xx"]) {
    assert.equal((await app.invoke("download", { id: Date.now(), name, progress: "__CHANNEL__:1" })).error, "unknown-download", name);
  }
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
