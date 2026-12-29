import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { isFrench, type Key, languageName, t } from "./i18n";
import { icon } from "./icons";
import { Jobs } from "./jobs";
import { asLanguage, type Language, LANGUAGES, loadSettings, saveSettings, VOICES } from "./settings";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const settings = loadSettings();
const jobs = new Jobs(byId("jobs"), () => settings);
const drop = byId("drop");
const invite = byId("invite");
const writing = byId<HTMLFormElement>("writing");
const text = byId<HTMLTextAreaElement>("text");
const make = byId<HTMLButtonElement>("make");
const language = byId<HTMLSelectElement>("language");
const speed = byId<HTMLInputElement>("speed");
const sample = new Audio();
let installed: readonly Language[] = LANGUAGES;

document.documentElement.lang = isFrench ? "fr" : "en";
for (const el of document.querySelectorAll<HTMLElement>("[data-text]")) el.textContent = t(el.dataset.text as Key);
text.placeholder = t("textHint");

function addFiles(paths: readonly string[]): void {
  for (const path of paths) jobs.add({ path });
}

function showWriting(shown: boolean, start = ""): void {
  writing.hidden = !shown;
  invite.hidden = shown;
  drop.classList.toggle("writing", shown);
  text.value = start;
  make.disabled = !start.trim();
  if (shown) text.focus();
}

function hear(voice: string): void {
  if (!sample.paused && sample.src.endsWith(`/${voice}.mp3`)) return sample.pause();
  sample.src = `/samples/${voice}.mp3`;
  sample.playbackRate = sample.defaultPlaybackRate = settings.speed;
  void sample.play();
}

function voiceButton(of: Language, voice: string): HTMLElement {
  const name = voice[0]!.toUpperCase() + voice.slice(1);
  const box = Object.assign(document.createElement("div"), { className: "voice" });
  const pick = Object.assign(document.createElement("button"), { className: "pick", type: "button", textContent: name });
  const listen = Object.assign(document.createElement("button"), { className: "hear", type: "button", title: t("hear", { name }) });
  const on = settings.voices[of] === voice;
  box.classList.toggle("on", on);
  pick.setAttribute("role", "radio");
  pick.setAttribute("aria-checked", String(on));
  listen.setAttribute("aria-label", listen.title);
  listen.append(icon("hear", 14));
  pick.addEventListener("click", () => {
    settings.voices[of] = voice;
    saveSettings(settings);
    drawVoices();
  });
  listen.addEventListener("click", () => hear(voice));
  box.append(pick, listen);
  return box;
}

function drawVoices(): void {
  const shown = settings.language ? [settings.language] : installed;
  byId("voices").replaceChildren(...shown.map((of) => {
    const row = Object.assign(document.createElement("div"), { className: "speaker" });
    const group = Object.assign(document.createElement("div"), { className: "segment" });
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", t("voicesOf", { language: languageName(of) }));
    group.append(...VOICES[of].map((voice) => voiceButton(of, voice)));
    if (shown.length > 1) row.append(Object.assign(document.createElement("span"), { className: "of", textContent: languageName(of) }));
    row.append(group);
    return row;
  }));
}

function drawLanguages(): void {
  if (settings.language && !installed.includes(settings.language)) settings.language = null;
  language.replaceChildren(new Option(t("automatic"), ""), ...installed.map((code) => new Option(languageName(code), code)));
  language.value = settings.language ?? "";
}

function drawSpeed(): void {
  speed.value = String(settings.speed);
  byId("speed-value").textContent = `${settings.speed.toLocaleString(undefined, { minimumFractionDigits: 2 })} ×`;
}

language.addEventListener("change", () => {
  settings.language = asLanguage(language.value);
  saveSettings(settings);
  drawVoices();
});
speed.addEventListener("input", () => {
  settings.speed = Number(speed.value);
  sample.playbackRate = settings.speed;
  saveSettings(settings);
  drawSpeed();
});
byId("choose").addEventListener("click", async () => {
  const chosen = await open({ multiple: true, filters: [{ name: t("files"), extensions: ["txt", "md", "pdf", "epub"] }] });
  addFiles(chosen ?? []);
});
byId("write").addEventListener("click", () => showWriting(true));
byId("leave").addEventListener("click", () => showWriting(false));
text.addEventListener("input", () => { make.disabled = !text.value.trim(); });
writing.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!text.value.trim()) return;
  jobs.add({ text: text.value });
  showWriting(false);
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !writing.hidden) showWriting(false); });
document.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text/plain") ?? "";
  if (!writing.hidden || !pasted.trim()) return;
  event.preventDefault();
  showWriting(true, pasted);
});
document.addEventListener("contextmenu", (event) => { if (event.target !== text) event.preventDefault(); });

void getCurrentWebview().onDragDropEvent(({ payload }) => {
  drop.classList.toggle("over", payload.type === "enter" || payload.type === "over");
  if (payload.type === "drop") addFiles(payload.paths);
});

drawSpeed();
void invoke<string[]>("languages").then((ready) => {
  installed = LANGUAGES.filter((code) => ready.includes(code));
  drawLanguages();
  drawVoices();
});
void invoke<string[]>("files_given").then(addFiles);
