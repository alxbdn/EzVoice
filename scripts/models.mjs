import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import downloads from "../src-tauri/downloads.json" with { type: "json" };
import { sha256 } from "./sha256.mjs";

const app = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri");
const folders = process.argv.slice(2);
const known = ["voices", "dictation", "translation"];
if (!folders.length || folders.some((folder) => !known.includes(folder))) {
  console.error(`Give one or more of: ${known.join(", ")}`);
  process.exit(1);
}

const matches = async (path, file) => existsSync(path) && statSync(path).size === file.size && (await sha256(path)) === file.sha256;

async function get(file) {
  const target = join(app, file.path);
  if (await matches(target, file)) return "kept";
  const partial = `${target}.part`;
  mkdirSync(dirname(target), { recursive: true });
  const url = `${downloads.from}/${file.path.replaceAll("/", "-")}`;
  const { status, error } = spawnSync("curl", [
    "--fail", "--silent", "--show-error", "--location", "--proto", "=https", "--proto-redir", "=https",
    "--connect-timeout", "15", "--retry", "5", "--retry-all-errors", "--output", partial, "--url", url,
  ], { stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) throw new Error(`${file.path}: curl stopped with ${status}`);
  if (!(await matches(partial, file))) {
    rmSync(partial);
    throw new Error(`${file.path}: the download does not match its size and its checksum`);
  }
  renameSync(partial, target);
  return "downloaded";
}

const files = downloads.items.flatMap((item) => item.files).filter(({ path }) => folders.includes(path.split("/")[0]));
for (const file of files) console.log(`${file.path}: ${await get(file)}`);
