import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { sha256 } from "../scripts/sha256.mjs";
import { openApp } from "./app.mjs";

const FOLDERS = ["voices", "dictation", "translation"];
const LEGAL = ["voices/NOTICE.txt", "dictation/NOTICE.txt", "translation/NOTICE.txt", "translation/LICENSE.txt"];
const RUNTIME = ["msvcp140.dll", "msvcp140_1.dll", "vcruntime140.dll", "vcruntime140_1.dll"];
const folder = dirname(resolve(process.env.EZVOICE_EXE));
const inside = (process.env.EZVOICE_MODELS ?? "").split(" ").filter(Boolean);
const { items } = JSON.parse(readFileSync("src-tauri/downloads.json", "utf8"));
const comes = ({ files }) => files.every(({ path }) => inside.includes(path.split("/")[0]));

let app;
before(async () => { app = await openApp(); });
after(() => app?.close());

test("the package has the models it must have, and no other one", async () => {
  const wanted = items.filter(comes).flatMap(({ files }) => files);
  const found = FOLDERS.flatMap((name) => readdirSync(join(folder, name), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1).replaceAll("\\", "/")));
  assert.deepEqual(found.filter((path) => !LEGAL.includes(path)).sort(), wanted.map(({ path }) => path).sort());
  for (const { path, size, sha256: sum } of wanted) {
    assert.deepEqual([statSync(join(folder, path)).size, await sha256(join(folder, path))], [size, sum], path);
  }
});

test("the package has the licenses and the Visual C++ runtime", () => {
  assert.deepEqual([...LEGAL, ...RUNTIME].filter((path) => !existsSync(join(folder, path))), []);
});

test("the app sees its models ready, and offers the others", async (t) => {
  const { ok: offers } = await app.invoke("downloads");
  const ready = offers.filter((offer) => offer.ready).map(({ id }) => id);
  t.diagnostic(`${ready.length} of ${offers.length} are ready: ${ready.join(" ")}`);
  assert.deepEqual(offers.map(({ id }) => id), items.map(({ id }) => id));
  assert.deepEqual(ready, items.filter(comes).map(({ id }) => id));
});

test("the page never raised an error", () => assert.deepEqual(app.problems, []));
