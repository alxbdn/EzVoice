import { spawnSync } from "node:child_process";
import { renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import about from "../package.json" with { type: "json" };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const made = join(root, "src-tauri", "target", "release", "bundle", "nsis");
const light = join(made, `EzVoice_${about.version}_x64-setup.exe`);
const offline = join(made, `EzVoice_${about.version}_x64-offline-setup.exe`);

function tauri(...options) {
  const { status } = spawnSync(process.execPath, [join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), ...options], { cwd: root, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

const makers = {
  app: () => tauri("build", "--no-bundle"),
  offline: () => {
    tauri("bundle");
    renameSync(light, offline);
  },
  light: () => tauri("bundle", "--config", "src-tauri/light.conf.json"),
};
const wanted = process.argv.length > 2 ? process.argv.slice(2) : ["app", "offline", "light"];
const unknown = wanted.filter((name) => !Object.hasOwn(makers, name));
if (unknown.length) {
  console.error(`Unknown: ${unknown.join(", ")}. Give one or more of: ${Object.keys(makers).join(", ")}`);
  process.exit(1);
}
for (const name of wanted) makers[name]();
for (const [name, path] of Object.entries({ offline, light })) if (wanted.includes(name)) console.log(`${path}: ${Math.round(statSync(path).size / 1e6)} MB`);
