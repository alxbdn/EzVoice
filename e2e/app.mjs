import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const EXE = resolve(process.env.EZVOICE_EXE ?? "src-tauri/target/debug/ezvoice.exe");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let port = 9400;

async function pageOf(at) {
  let seen = "no answer";
  for (let tries = 0; tries < 150; tries++) {
    try {
      const pages = seen = await (await fetch(`http://127.0.0.1:${at}/json`)).json();
      const page = pages.find(({ type, url }) => type === "page" && URL.parse(url)?.origin === "http://tauri.localhost");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await wait(200);
  }
  throw new Error(`the window did not open: ${JSON.stringify(seen)}`);
}

export async function openApp({ files = [], env = {}, offers = null } = {}) {
  if (!existsSync(EXE)) throw new Error(`${EXE} is missing: run "npm run e2e:build"`);
  const folder = mkdtempSync(join(tmpdir(), "ezvoice-e2e-"));
  if (offers) writeFileSync(join(folder, "downloads.json"), JSON.stringify(offers));
  const at = port++;
  const child = spawn(EXE, files, {
    stdio: "ignore",
    env: {
      ...process.env, ...env, WEBVIEW2_USER_DATA_FOLDER: join(folder, "webview"), EZVOICE_DOWNLOADS: folder,
      EZVOICE_BROWSER_ARGUMENTS: `--autoplay-policy=no-user-gesture-required --remote-debugging-port=${at} --mute-audio --lang=en-US`,
    },
  });
  const debugged = await pageOf(at).catch((error) => {
    child.kill();
    throw error;
  });
  const socket = new WebSocket(debugged);
  await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed; });
  const answers = new Map();
  const problems = [];
  let last = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    const answer = answers.get(id);
    if (typeof answer === "function") {
      answers.delete(id);
      answer(error ? { error } : result);
    }
    if (method === "Runtime.exceptionThrown") problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((done) => {
    answers.set(++last, done);
    socket.send(JSON.stringify({ id: last, method, params }));
  });
  await send("Runtime.enable");
  const valueOf = ({ result, exceptionDetails, error }) => {
    if (exceptionDetails || error) throw new Error(exceptionDetails?.exception?.description ?? JSON.stringify(exceptionDetails ?? error));
    return result.value;
  };
  const options = { awaitPromise: true, returnByValue: true, userGesture: true };
  const run = async (expression) => valueOf(await send("Runtime.evaluate", { ...options, expression }));
  const call = async (work, ...values) => {
    const { result } = await send("Runtime.evaluate", { expression: "globalThis" });
    return valueOf(await send("Runtime.callFunctionOn", {
      ...options, functionDeclaration: String(work), objectId: result.objectId, arguments: values.map((value) => ({ value })),
    }));
  };
  const until = async (expression, ms = 20_000) => {
    const start = Date.now();
    for (;;) {
      const value = await run(expression);
      if (value) return value;
      if (Date.now() - start > ms) throw new Error(`never true: ${expression}`);
      await wait(50);
    }
  };
  const invoke = (command, args = {}) => call((name, values) => window.__TAURI_INTERNALS__.invoke(name, values)
    .then((ok) => ({ ok: ok ?? null }), (error) => ({ error: String(error?.message ?? error) })), command, args);
  await until(`document.querySelectorAll("#language option").length > 0`);
  await until(`document.querySelectorAll(".offer").length > 0`);
  if (!offers) await run(`document.getElementById("downloads").close()`);
  return {
    call, child, folder, invoke, problems, run, send, until, wait,
    file(name, content) {
      const path = join(folder, name);
      writeFileSync(path, content);
      return path;
    },
    type: async (text) => {
      await run(`document.getElementById("text").select()`);
      await send("Input.insertText", { text });
    },
    click: (id) => call((name) => document.getElementById(name).click(), id),
    text: (id) => call((name) => document.getElementById(name).textContent, id),
    drop: (paths) => invoke("plugin:event|emit_to", {
      target: { kind: "Webview", label: "main" }, event: "tauri://drag-drop", payload: { paths, position: { x: 10, y: 10 } },
    }),
    async close() {
      socket.close();
      if (child.exitCode === null) {
        const gone = new Promise((done) => child.once("exit", done));
        child.kill();
        await gone;
      }
      await wait(500);
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },
  };
}
