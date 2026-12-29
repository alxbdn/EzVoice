import { open } from "@tauri-apps/plugin-dialog";
import { el, iconButton } from "./elements";
import { languageName, t } from "./i18n";
import { icon } from "./icons";
import { asLanguage, type Language, LANGUAGES, saveSettings, type Settings, VOICES, voiceName } from "./settings";

export interface PanelEvents { voices: () => void; language: () => void; speed: () => void; folder: () => void; sample: () => void }

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Panel {
  private readonly language = byId<HTMLSelectElement>("language");
  private readonly speed = byId<HTMLInputElement>("speed");
  private readonly fold = byId<HTMLButtonElement>("fold");
  private readonly sample = new Audio();
  private installed: readonly Language[] = LANGUAGES;

  constructor(private readonly settings: Settings, private readonly on: PanelEvents) {
    this.language.addEventListener("change", () => {
      settings.language = asLanguage(this.language.value);
      saveSettings(settings);
      this.drawVoices();
      on.language();
    });
    this.speed.addEventListener("input", () => {
      settings.speed = Number(this.speed.value);
      this.sample.playbackRate = settings.speed;
      this.drawSpeed();
    });
    this.speed.addEventListener("change", () => {
      saveSettings(settings);
      on.speed();
    });
    this.drawSpeed();
    this.fold.append(icon("sidebar"));
    this.fold.addEventListener("click", () => {
      settings.folded = !settings.folded;
      saveSettings(settings);
      this.drawFold();
    });
    this.drawFold();
    this.drawFolder();
    this.show(LANGUAGES);
  }

  show(installed: readonly Language[]): void {
    this.installed = installed;
    if (this.settings.language && !installed.includes(this.settings.language)) this.settings.language = null;
    this.language.replaceChildren(
      el("option", "", { value: "", textContent: t("automatic") }),
      ...installed.map((code) => el("option", "", { value: code, textContent: languageName(code) })),
    );
    this.language.value = this.settings.language ?? "";
    this.drawVoices();
  }

  private pick(language: Language, voice: string): void {
    this.stopSample();
    this.settings.voices[language] = voice;
    saveSettings(this.settings);
    this.drawVoices();
    this.on.voices();
  }

  stopSample(): void {
    this.sample.pause();
  }

  private hear(voice: string): void {
    if (!this.sample.paused && this.sample.src.endsWith(`/${voice}.mp3`)) return this.stopSample();
    this.on.sample();
    this.sample.src = `/samples/${voice}.mp3`;
    this.sample.playbackRate = this.sample.defaultPlaybackRate = this.settings.speed;
    void this.sample.play();
  }

  private drawFold(): void {
    const { folded } = this.settings;
    document.body.classList.toggle("folded", folded);
    this.fold.title = t(folded ? "showSettings" : "hideSettings");
    this.fold.setAttribute("aria-label", this.fold.title);
    this.fold.setAttribute("aria-expanded", String(!folded));
  }

  private drawSpeed(): void {
    this.speed.value = String(this.settings.speed);
    byId("speed-value").textContent = `${this.settings.speed.toLocaleString(undefined, { minimumFractionDigits: 2 })} ×`;
  }

  private async chooseFolder(): Promise<void> {
    const chosen = await open({ directory: true, defaultPath: this.settings.folder ?? undefined });
    if (typeof chosen === "string") this.setFolder(chosen);
  }

  private setFolder(folder: string | null): void {
    this.settings.folder = folder;
    saveSettings(this.settings);
    this.drawFolder();
    this.on.folder();
  }

  private drawFolder(): void {
    const { folder } = this.settings;
    const name = folder ? folder.split(/[\\/]/).filter(Boolean).pop() ?? folder : t("automatic");
    const choose = el("button", "btn", { type: "button", title: folder ?? t("automaticFolder") }, icon("folder"), el("span", "", { textContent: name }));
    choose.addEventListener("click", () => void this.chooseFolder());
    byId("folder").replaceChildren(choose, ...(folder ? [iconButton("x", t("forgetFolder"), () => this.setFolder(null))] : []));
  }

  private drawVoices(): void {
    const shown = this.settings.language ? [this.settings.language] : this.installed;
    byId("voices").replaceChildren(...shown.map((of) => {
      const group = el("div", "segment", {}, ...VOICES[of].map((voice) => this.voiceButton(of, voice)));
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", t("voicesOf", { language: languageName(of) }));
      const row = el("div", "speaker", {}, group);
      if (shown.length > 1) row.prepend(el("span", "of", { textContent: languageName(of) }));
      return row;
    }));
  }

  private voiceButton(of: Language, voice: string): HTMLElement {
    const name = voiceName(voice);
    const on = this.settings.voices[of] === voice;
    const pick = el("button", "pick", { type: "button", textContent: name });
    pick.setAttribute("role", "radio");
    pick.setAttribute("aria-checked", String(on));
    pick.addEventListener("click", () => this.pick(of, voice));
    const listen = el("button", "hear", { type: "button", title: t("hear", { name }) }, icon("hear", 14));
    listen.setAttribute("aria-label", listen.title);
    listen.addEventListener("click", () => this.hear(voice));
    const box = el("div", "choice", {}, pick, listen);
    box.classList.toggle("on", on);
    return box;
  }
}
