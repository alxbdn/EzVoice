import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { Chat } from "./chat";
import { Dictation } from "./dictation";
import { errorText, isFrench, type Key, t } from "./i18n";
import { icon } from "./icons";
import { clockText } from "./length";
import { Panel } from "./panel";
import { Player } from "./player";
import { LANGUAGES, loadSettings } from "./settings";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = byId("chat");
const invite = byId("invite");
const composer = byId<HTMLFormElement>("composer");
const text = byId<HTMLTextAreaElement>("text");
const send = byId<HTMLButtonElement>("send");
const dictate = byId<HTMLButtonElement>("dictate");
const hearing = byId("hearing");
const makeAll = byId<HTMLButtonElement>("make-all");
const settings = loadSettings();
const player = new Player();

document.documentElement.lang = isFrench ? "fr" : "en";
for (const el of document.querySelectorAll<HTMLElement>("[data-text]")) el.textContent = t(el.dataset.text as Key);
for (const el of document.querySelectorAll<HTMLElement>("[data-title]")) {
  el.title = t(el.dataset.title as Key);
  el.setAttribute("aria-label", el.title);
}
text.placeholder = t("textHint");
text.setAttribute("aria-label", t("textHint"));
byId("choose").append(icon("attach"));
send.append(icon("send"));
dictate.append(icon("microphone"));

const panel: Panel = new Panel(settings, {
  voices: () => chat.showVoices(), language: () => chat.changeLanguage(), speed: () => chat.changeSpeed(), sample: () => player.stop(),
});
const chat: Chat = new Chat(byId("messages"), {
  settings, player, edit: write, changed, pick: (language, voice) => panel.pick(language, voice), made: (made) => panel.made(made),
});

function changed(grown: boolean): void {
  const waiting = chat.waiting.length;
  invite.hidden = chat.size > 0;
  makeAll.hidden = waiting < 2;
  makeAll.textContent = t("makeAll", { count: waiting });
  if (grown) requestAnimationFrame(() => view.scrollTo({ top: view.scrollHeight }));
}

function addFiles(paths: readonly string[]): void {
  for (const path of paths) chat.add({ path });
}

function write(added: string): void {
  text.value = text.value.trim() ? `${text.value.trimEnd()}\n${added}` : added;
  send.disabled = !text.value.trim();
  text.focus();
}

let since = 0;
const dictation = new Dictation({
  state: (state) => {
    since = Date.now();
    dictate.classList.toggle("on", state === "listening");
    dictate.disabled = state === "writing";
    dictate.title = t(state === "listening" ? "stopDictation" : "dictate");
    dictate.setAttribute("aria-label", dictate.title);
    dictate.style.removeProperty("--level");
    hearing.hidden = state === "idle";
    hearing.classList.remove("failed");
    hearing.textContent = state === "listening" ? t("listening", { time: clockText(0) }) : t("writing");
  },
  level: (level) => {
    dictate.style.setProperty("--level", String(Math.min(1, Math.sqrt(level) * 2)));
    hearing.textContent = t("listening", { time: clockText((Date.now() - since) / 1000) });
  },
  text: (heard) => {
    text.value = text.value && !/\s$/.test(text.value) ? `${text.value} ${heard}` : text.value + heard;
    text.scrollTop = text.scrollHeight;
    send.disabled = false;
  },
  failed: (error) => setTimeout(() => {
    hearing.hidden = false;
    hearing.classList.add("failed");
    hearing.textContent = errorText(error);
  }),
});

function toggleDictation(): void {
  player.stop();
  panel.stopSample();
  if (dictation.state === "idle") dictation.start();
  else void dictation.stop();
  text.focus();
}

composer.addEventListener("submit", async (event) => {
  event.preventDefault();
  await dictation.stop();
  if (!text.value.trim()) return;
  panel.stopSample();
  chat.add({ text: text.value.trim() }, true);
  text.value = "";
  send.disabled = true;
});
text.addEventListener("input", () => { send.disabled = !text.value.trim(); });
text.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  composer.requestSubmit();
});
dictate.addEventListener("click", toggleDictation);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") dictation.forget();
  if (event.key.toLowerCase() !== "d" || !event.ctrlKey || dictate.hidden || dictate.disabled) return;
  event.preventDefault();
  if (!event.repeat) toggleDictation();
});
makeAll.addEventListener("click", () => { for (const message of chat.waiting) message.make(); });
byId("choose").addEventListener("click", async () => {
  const chosen = await open({ multiple: true, filters: [{ name: t("files"), extensions: ["txt", "md", "pdf", "epub"] }] });
  addFiles(chosen ?? []);
});
document.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text/plain") ?? "";
  if (event.target === text || !pasted.trim()) return;
  event.preventDefault();
  write(pasted);
});
document.addEventListener("contextmenu", (event) => { if (event.target !== text) event.preventDefault(); });

void getCurrentWebview().onDragDropEvent(({ payload }) => {
  document.body.classList.toggle("over", payload.type === "enter" || payload.type === "over");
  if (payload.type === "drop") addFiles(payload.paths);
});

text.focus();
void invoke<string[]>("languages").then((ready) => panel.show(LANGUAGES.filter((code) => ready.includes(code))));
void invoke<boolean>("can_dictate").then((ready) => { dictate.hidden = !ready; });
void invoke<string[]>("files_given").then(addFiles);
