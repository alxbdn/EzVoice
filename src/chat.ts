import { invoke } from "@tauri-apps/api/core";
import { bookText } from "./book-text";
import { el, iconButton } from "./elements";
import { errorText, isFrench, languageName, t } from "./i18n";
import { icon } from "./icons";
import { Jobs, type Made, type Row } from "./jobs";
import type { Extract, Player, Playing } from "./player";
import { asLanguage, type Language, type Settings, VOICES, voiceName } from "./settings";

export type Source = { path: string } | { text: string };

export interface Studio {
  settings: Settings;
  player: Pick<Player, "play" | "stop">;
  pick: (language: Language, voice: string) => void;
  edit: (text: string) => void;
  changed: (grown: boolean) => void;
  made: (made: Made) => void;
}

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
const isBook = (path: string): boolean => /\.(pdf|epub)$/i.test(path);

export class Chat {
  private readonly jobs: Jobs;
  private readonly messages = new Set<Message>();
  private turn: Promise<void> = Promise.resolve();

  constructor(private readonly list: HTMLElement, private readonly studio: Studio) {
    this.jobs = new Jobs(studio.made);
  }

  add(source: Source, playing = false): void {
    const message = new Message(source, this.studio, this.jobs, () => {
      this.messages.delete(message);
      this.studio.changed(false);
    });
    this.messages.add(message);
    this.list.append(message.el);
    this.studio.changed(true);
    this.turn = this.turn.then(() => message.read(playing));
  }

  get size(): number {
    return this.messages.size;
  }

  get waiting(): Message[] {
    return [...this.messages].filter((message) => message.waiting);
  }

  showVoices(): void {
    for (const message of this.messages) message.drawVoices();
  }

  changeLanguage(): void {
    this.studio.player.stop();
    for (const message of this.messages) void message.propose();
  }

  changeSpeed(): void {
    for (const message of this.messages) message.replay();
  }
}

class Message {
  private readonly answer = el("div", "answer");
  private readonly voiceRows = el("div", "voices");
  private readonly extractText = el("p", "extract");
  private readonly made = el("ul", "made");
  readonly el: HTMLElement;
  private readonly rows = new Set<Row>();
  private text: string | null = null;
  private first: Language = isFrench ? "fr" : "en";
  private extracts: Extract[] = [];
  private playing: { language: Language; state: Playing } | null = null;
  private asked = 0;
  private removed = false;
  waiting = false;

  constructor(
    private readonly source: Source, private readonly studio: Studio, private readonly jobs: Jobs, private readonly onRemove: () => void,
  ) {
    const said = "path" in source
      ? el("div", "said file", { title: source.path }, icon("file"), el("span", "", { textContent: fileName(source.path) }))
      : el("div", "said", { textContent: source.text });
    const actions = el("div", "actions", {}, iconButton("x", t("remove"), () => this.remove()));
    if ("text" in source) actions.prepend(iconButton("edit", t("edit"), () => studio.edit(source.text)));
    this.el = el("li", "message", {}, el("div", "sent", {}, actions, said), this.answer);
    this.say(t("reading"));
  }

  async read(playing: boolean): Promise<void> {
    if (this.removed) return;
    try {
      const { text, language } = await this.sourceText();
      if (this.removed) return;
      this.text = text;
      this.first = asLanguage(language) ?? this.first;
    } catch (error) {
      return this.fail(error);
    }
    await this.propose();
    const [main] = this.extracts;
    if (playing && main) void this.play(main);
  }

  make(): void {
    this.studio.player.stop();
    this.waiting = false;
    const { voices, speed } = this.studio.settings;
    const source = "path" in this.source ? this.source.path : null;
    this.rows.add(this.jobs.add(this.made, { words: this.words(), voices: { ...voices }, speed, source }));
    this.studio.changed(false);
  }

  async propose(): Promise<void> {
    if (this.text === null) return;
    const asked = ++this.asked;
    try {
      const extracts = await invoke<Extract[]>("propose", { words: this.words() });
      if (this.removed || asked !== this.asked) return;
      this.extracts = extracts;
      if (!this.voiceRows.isConnected) this.showControls();
      this.drawVoices();
    } catch (error) {
      if (asked === this.asked) this.fail(error);
    }
  }

  replay(): void {
    const heard = this.extracts.find((extract) => extract.language === this.playing?.language);
    if (heard) void this.play(heard);
  }

  drawVoices(): void {
    this.voiceRows.replaceChildren(...this.extracts.map((extract) => {
      const { language } = extract;
      const group = el("div", "segment", {}, ...VOICES[language].map((voice) => this.voiceButton(extract, voice)));
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", t("voicesOf", { language: languageName(language) }));
      return el("div", "speaker", {}, el("span", "of", { textContent: languageName(language) }), group);
    }));
  }

  private words() {
    return {
      text: this.text ?? "", pages: "path" in this.source && isBook(this.source.path), language: this.studio.settings.language, first: this.first,
    };
  }

  private async sourceText(): Promise<{ text: string; language: string }> {
    if ("text" in this.source) return { text: this.source.text, language: "" };
    const { path } = this.source;
    if (!isBook(path)) return { text: await invoke<string>("read_text", { path }), language: "" };
    return bookText(path, (part, page, pages) => {
      this.say(t(part, { page, pages }));
      return !this.removed;
    });
  }

  private showControls(): void {
    const [main] = this.extracts;
    this.extractText.hidden = !main || "text" in this.source;
    this.extractText.textContent = main ? main.lines.join(" · ") + (main.whole ? "" : " …") : "";
    const make = el("button", "btn btn-primary", { type: "button", textContent: t("makeMp3") });
    make.addEventListener("click", () => this.make());
    this.answer.replaceChildren(this.extractText, this.voiceRows, make, this.made);
    this.waiting = true;
    this.studio.changed(true);
  }

  private voiceButton(extract: Extract, voice: string): HTMLButtonElement {
    const chosen = this.studio.settings.voices[extract.language] === voice;
    const state = chosen && this.playing?.language === extract.language ? this.playing.state : "stopped";
    const title = state === "stopped" ? t("hearText", { name: voiceName(voice) }) : t("stop");
    const button = el("button", `voice ${state}`, { type: "button", title }, icon(state === "stopped" ? "play" : "stop", 14), voiceName(voice));
    button.classList.toggle("on", chosen);
    button.setAttribute("aria-pressed", String(chosen));
    button.addEventListener("click", () => {
      if (state !== "stopped") return this.studio.player.stop();
      this.studio.pick(extract.language, voice);
      void this.play(extract);
    });
    return button;
  }

  private async play({ language, lines }: Extract): Promise<void> {
    const playing = { language, state: "loading" as Playing };
    const { voices, speed } = this.studio.settings;
    try {
      await this.studio.player.play({ lines, language, voice: voices[language], speed }, (state) => {
        playing.state = state;
        if (state === "loading") this.playing = playing;
        else if (state === "stopped" && this.playing === playing) this.playing = null;
        this.drawVoices();
      });
    } catch (error) {
      this.extractText.hidden = false;
      this.extractText.textContent = errorText(error);
    }
  }

  private say(text: string): void {
    this.answer.replaceChildren(el("p", "state", { textContent: text }));
  }

  private fail(error: unknown): void {
    if (this.removed) return;
    this.waiting = false;
    this.answer.replaceChildren(el("p", "state failed", { textContent: errorText(error) }));
    this.studio.changed(true);
  }

  private remove(): void {
    this.removed = true;
    if (this.playing) this.studio.player.stop();
    for (const row of this.rows) row.remove();
    this.el.remove();
    this.onRemove();
  }
}
