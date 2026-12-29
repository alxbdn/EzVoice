import { spawnSync } from "node:child_process";
import { renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import about from "../package.json" with { type: "json" };

const { version } = about;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const made = join(root, "src-tauri", "target", "release", "bundle", "nsis");
const light = join(made, `EzVoice_${version}_x64-setup.exe`);
const offline = join(made, `EzVoice_${version}_x64-offline-setup.exe`);

function build(...options) {
  const { status } = spawnSync(process.execPath, [join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), "build", ...options], { cwd: root, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

build();
renameSync(light, offline);
build("--config", "src-tauri/light.conf.json");
for (const path of [light, offline]) console.log(`${path}: ${Math.round(statSync(path).size / 1e6)} MB`);
