import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { Dictation } from "./dictation";
import { Downloads } from "./downloads";
import { Editor } from "./editor";
import { errorText, isFrench, type Key, t } from "./i18n";
import { icon } from "./icons";
import { Jobs } from "./jobs";
import { clockText } from "./length";
import { Maker } from "./maker";
import { Panel } from "./panel";
import { Player } from "./player";
import { LANGUAGES, loadSettings } from "./settings";
import { Translation } from "./translation";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const text = byId<HTMLTextAreaElement>("text");
const dictate = byId<HTMLButtonElement>("dictate");
const hearing = byId("hearing");
const settings = loadSettings();
const player = new Player();

document.documentElement.lang = isFrench ? "fr" : "en";
for (const el of document.querySelectorAll<HTMLElement>("[data-text]")) el.textContent = t(el.dataset.text as Key);
for (const el of document.querySelectorAll<HTMLElement>("[data-title]")) {
  el.title = t(el.dataset.title as Key);
  el.setAttribute("aria-label", el.title);
}
text.setAttribute("aria-label", t("textHint"));
byId("choose").append(icon("attach"));
byId("close-file").append(icon("x", 14));
dictate.append(icon("microphone"));

const editor: Editor = new Editor(settings, { changed: () => {
  maker.draw();
  translation.draw();
}, replaced: () => {
  player.stop();
  dictation.forget();
  maker.forgetName();
} });
const maker: Maker = new Maker(editor, settings, player, new Jobs(byId("latest-files"), byId("progress")), () => panel.stopSample());
const translation: Translation = new Translation(editor, settings, () => player.stop(), () => downloads.open("translation"));
const panel: Panel = new Panel(settings, {
  voices: () => maker.replay(),
  language: () => {
    player.stop();
    editor.forgetTranslation();
  },
  speed: () => {
    maker.draw();
    maker.replay();
  },
  folder: () => maker.draw(),
  sample: () => player.stop(),
});

const downloads = new Downloads(() => void refresh());
let canDictate = false;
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
  text: (heard) => editor.insert(heard),
  failed: (error) => setTimeout(() => {
    hearing.hidden = false;
    hearing.classList.add("failed");
    hearing.textContent = errorText(error);
  }),
});

function toggleDictation(): void {
  if (!canDictate) return downloads.open("dictation");
  player.stop();
  panel.stopSample();
  if (dictation.state === "idle") dictation.start();
  else void dictation.stop();
  editor.focus();
}

dictate.addEventListener("click", toggleDictation);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") dictation.forget();
  if (event.key.toLowerCase() !== "d" || !event.ctrlKey || dictate.disabled) return;
  event.preventDefault();
  if (!event.repeat) toggleDictation();
});
byId("choose").addEventListener("click", async () => {
  const chosen = await open({ multiple: false, filters: [{ name: t("files"), extensions: ["txt", "md", "pdf", "epub"] }] });
  if (chosen) void editor.open([chosen]);
});
document.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text/plain") ?? "";
  if (event.target === text || !pasted.trim()) return;
  event.preventDefault();
  editor.insert(pasted);
  editor.focus();
});
document.addEventListener("contextmenu", (event) => { if (event.target !== text) event.preventDefault(); });

void getCurrentWebview().onDragDropEvent(({ payload }) => {
  document.body.classList.toggle("over", payload.type === "enter" || payload.type === "over");
  if (payload.type === "drop") void editor.open(payload.paths);
});

editor.focus();
async function refresh(): Promise<void> {
  const [ready, dictates, translates] = await Promise.all([invoke<string[]>("languages"), invoke<boolean>("can_dictate"), invoke<boolean>("can_translate")]);
  const installed = LANGUAGES.filter((code) => ready.includes(code));
  canDictate = dictates;
  panel.show(installed);
  translation.show(installed);
  translation.allow(translates);
  editor.changed();
}

void refresh();
void downloads.show();
void invoke<string[]>("files_given").then((paths) => editor.open(paths));
