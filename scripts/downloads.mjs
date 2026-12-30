import { createHash } from "node:crypto";
import { createReadStream, linkSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const RELEASE = "voices-2";
const app = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri");
const ready = join(app, "target", "downloads");

async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

const isLanguage = ({ name }) => /^[a-z]{2}$/.test(name);
const languages = readdirSync(join(app, "voices"), { withFileTypes: true }).filter(isLanguage).map(({ name }) => name);
const wanted = [
  ...languages.map((id) => ({ id, folder: `voices/${id}`, names: ["weights", "tokenizer.json", ...readdirSync(join(app, "voices", id)).filter((name) => name.endsWith(".voice"))] })),
  { id: "dictation", folder: "dictation", names: ["features.onnx", "encoder.onnx", "decoder.onnx", "vocabulary.txt"] },
  { id: "translation", folder: "translation", names: ["weights.gguf", "tokenizer.json"] },
];

rmSync(ready, { recursive: true, force: true });
mkdirSync(ready, { recursive: true });
const place = (path) => linkSync(join(app, path), join(ready, path.replaceAll("/", "-")));
const items = [];
for (const { id, folder, names } of wanted) {
  const files = [];
  for (const path of names.map((name) => `${folder}/${name}`)) {
    place(path);
    files.push({ path, size: statSync(join(app, path)).size, sha256: await sha256(join(app, path)) });
  }
  items.push({ id, files });
}
for (const path of ["voices/NOTICE.txt", "dictation/NOTICE.txt", "translation/NOTICE.txt", "translation/LICENSE.txt"]) place(path);
const from = `https://github.com/alxbdn/EzVoice/releases/download/${RELEASE}`;
writeFileSync(join(app, "downloads.json"), `${JSON.stringify({ from, items }, null, 2)}\n`);
console.log(`src-tauri/downloads.json is written. The files of the release ${RELEASE} are in ${ready}`);
