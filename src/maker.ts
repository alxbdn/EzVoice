import { invoke } from "@tauri-apps/api/core";
import type { Editor } from "./editor";
import { errorText, t } from "./i18n";
import { el } from "./elements";
import { icon } from "./icons";
import type { Jobs } from "./jobs";
import { lengthText } from "./length";
import type { Player, Playing } from "./player";
import type { Language, Settings } from "./settings";
import { SLICE, Wave } from "./wave";

const PAUSE_IN_TYPING = 300;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Maker {
  private readonly preview = byId<HTMLButtonElement>("preview");
  private readonly name = byId<HTMLInputElement>("name");
  private readonly make = byId<HTMLButtonElement>("make");
  private readonly destination = byId("destination");
  private readonly wave = new Wave(() => this.player.level(SLICE));
  private state: Playing = "stopped";
  private asked = 0;
  private timer = 0;

  constructor(
    private readonly editor: Pick<Editor, "empty" | "work" | "place" | "title" | "proposal">, private readonly settings: Settings,
    private readonly player: Pick<Player, "play" | "stop" | "level">, private readonly jobs: Pick<Jobs, "add">, private readonly onPreview: () => void,
    private readonly onLanguages: (languages: readonly Language[]) => void,
  ) {
    this.preview.addEventListener("click", () => {
      if (this.state === "stopped") void this.play();
      else player.stop();
    });
    this.make.addEventListener("click", () => {
      player.stop();
      jobs.add({ ...editor.work, voices: { ...settings.voices }, speed: settings.speed, ...this.place });
      this.forgetName();
    });
    this.name.addEventListener("input", () => this.draw());
    this.name.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.isComposing) this.make.click(); });
    this.name.placeholder = t("name");
    this.show("stopped");
  }

  forgetName(): void {
    this.name.value = "";
    this.draw();
  }

  private get place() {
    return { ...this.editor.place, name: this.name.value.trim() || null };
  }

  draw(): void {
    const { empty } = this.editor;
    this.make.disabled = empty;
    this.preview.disabled = empty && this.state === "stopped";
    clearTimeout(this.timer);
    this.asked++;
    if (empty) {
      this.name.placeholder = t("name");
      this.say("", "");
      this.onLanguages([]);
    } else this.timer = window.setTimeout(() => void this.announce(), PAUSE_IN_TYPING);
  }

  replay(): boolean {
    if (this.state === "stopped") return false;
    void this.play();
    return true;
  }

  private async announce(): Promise<void> {
    const asked = ++this.asked;
    try {
      const { extract, seconds } = await this.editor.proposal();
      if (asked !== this.asked) return;
      this.onLanguages(extract.lines.map(({ language }) => language));
      const { name, folder } = await invoke<{ name: string; folder: string }>("destination", { place: this.place, text: this.editor.title });
      if (asked !== this.asked) return;
      if (!this.name.value.trim()) this.name.placeholder = name.replace(/\.mp3$/, "");
      this.say(t("length", { length: lengthText(seconds / this.settings.speed) }), `${folder}\\${name}`);
    } catch (error) {
      if (asked === this.asked) this.say(errorText(error), "", true);
    }
  }

  private async play(): Promise<void> {
    this.onPreview();
    try {
      const { extract } = await this.editor.proposal();
      const { voices, speed } = this.settings;
      await this.player.play({ lines: extract.lines, voices: { ...voices }, speed }, (state) => this.show(state));
    } catch (error) {
      this.say(errorText(error), "", true);
    }
  }

  private show(state: Playing): void {
    this.state = state;
    const stopped = state === "stopped";
    this.preview.className = `btn ${state}`;
    this.preview.replaceChildren(icon("play"), el("span", "", { textContent: t("preview") }), ...(stopped ? [] : [this.wave.el]));
    if (state === "playing") this.wave.start();
    else this.wave.stop();
    this.preview.title = t(stopped ? "previewHint" : "stopPreview");
    this.preview.setAttribute("aria-label", stopped ? t("preview") : this.preview.title);
    this.preview.setAttribute("aria-pressed", String(!stopped));
    this.preview.disabled = stopped && this.editor.empty;
  }

  private say(text: string, title: string, failed = false): void {
    this.destination.textContent = text;
    this.destination.title = title;
    this.destination.classList.toggle("failed", failed);
  }
}
