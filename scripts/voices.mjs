import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import sources from "./originals.json" with { type: "json" };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const originals = join(root, "originals");
const voices = join(root, "src-tauri", "voices");
const manifest = join(root, "src-tauri", "voice", "Cargo.toml");

async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

async function fetchOriginal({ folder, repository, revision }, { name, path, sha256: wanted }) {
  const target = join(root, folder, name);
  if (existsSync(target) && (await sha256(target)) === wanted) return "kept";
  mkdirSync(dirname(target), { recursive: true });
  const answer = await fetch(`https://huggingface.co/${repository}/resolve/${revision}/${path}`);
  if (!answer.ok) throw new Error(`${name}: the download answered ${answer.status}`);
  const partial = `${target}.part`;
  await pipeline(Readable.fromWeb(answer.body), createWriteStream(partial));
  if ((await sha256(partial)) !== wanted) {
    rmSync(partial);
    throw new Error(`${name}: the download does not match its checksum`);
  }
  renameSync(partial, target);
  return "downloaded";
}

for (const source of sources.filter(({ only }) => !only || process.argv.includes(only))) {
  for (const file of source.files) console.log(`${file.name}: ${await fetchOriginal(source, file)}`);
}
const packed = spawnSync("cargo", ["run", "--release", "--manifest-path", manifest, "--bin", "ezvoice-pack", "--", originals, voices], { stdio: "inherit" });
if (packed.error) throw packed.error;
process.exit(packed.status ?? 1);
