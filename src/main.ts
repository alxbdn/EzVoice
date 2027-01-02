import { invoke } from "@tauri-apps/api/core";
import { Dictation } from "./dictation";
import { Downloads } from "./downloads";
import { Editor } from "./editor";
import { Hearing } from "./hearing";
import { isFrench, type Key, t } from "./i18n";
import { icon } from "./icons";
import { Jobs } from "./jobs";
import { Maker } from "./maker";
import { Panel } from "./panel";
import { Player } from "./player";
import { LANGUAGES, loadSettings } from "./settings";
import { Translation } from "./translation";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const text = byId<HTMLTextAreaElement>("text");
const translated = byId<HTMLTextAreaElement>("translation");
const dictate = byId<HTMLButtonElement>("dictate");
const settings = loadSettings();
const player = new Player();

document.documentElement.lang = isFrench ? "fr" : "en";
for (const el of document.querySelectorAll<HTMLElement>("[data-text]")) el.textContent = t(el.dataset.text as Key);
for (const el of document.querySelectorAll<HTMLElement>("[data-title]")) {
  el.title = t(el.dataset.title as Key);
  el.setAttribute("aria-label", el.title);
}
text.setAttribute("aria-label", t("textHint"));
translated.setAttribute("aria-label", t("translationHint"));
dictate.append(icon("microphone"));

const editor: Editor = new Editor(settings, () => {
  maker.draw();
  translation.draw();
});
const maker: Maker = new Maker(editor, settings, player, new Jobs(byId("latest-files"), byId("progress")), () => panel.stopSample(), (languages) => {
  panel.detect(languages);
  if (!editor.translation?.shown && editor.setSourceLanguage(languages[0] ?? null)) {
    translation.syncSourceLanguage(languages[0] ?? null);
  }
});
const translation: Translation = new Translation(editor, settings, () => player.stop(), () => downloads.open("translation"));
const panel: Panel = new Panel(settings, {
  voices: () => maker.replay() || dictation.state !== "idle",
  language: (picked) => {
    const active = editor.translation;
    if (active?.ready && active.shown && picked === editor.sourceLanguage) {
      settings.language = null;
      editor.turn(false);
    } else if (active?.ready && !active.shown && picked === active.into) {
      settings.language = null;
      editor.turn(true);
    } else {
      editor.changed();
    }
    return maker.replay() || dictation.state !== "idle";
  },
  folder: () => maker.draw(),
  sample: () => player.stop(),
});

const downloads = new Downloads(() => void refresh());
let canDictate = false;
const hearing = new Hearing();
const dictation = new Dictation({
  state: (state) => hearing.show(state),
  level: (level) => hearing.hear(level),
  text: (heard) => editor.insert(heard),
  failed: (error) => setTimeout(() => hearing.fail(error)),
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
document.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text/plain") ?? "";
  if (event.target === text || event.target === translated || event.target === byId("name") || !pasted.trim()) return;
  event.preventDefault();
  editor.insert(pasted);
  editor.focus();
});
document.addEventListener("contextmenu", (event) => {
  if (event.target !== text && event.target !== translated && event.target !== byId("name")) event.preventDefault();
});

for (const moment of ["dragenter", "dragover", "drop"] as const) document.addEventListener(moment, (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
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
