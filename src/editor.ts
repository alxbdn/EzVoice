import { invoke } from "@tauri-apps/api/core";
import { flag } from "./flags";
import { isFrench, languageName, t } from "./i18n";
import type { Words } from "./jobs";
import type { Extract } from "./player";
import type { Language, Settings } from "./settings";

export interface Proposal { extract: Extract; seconds: number }
export interface Translated { into: Language; text: string; whole: boolean; ready: boolean }

const LONGEST_TITLE = 2_000;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const FIRST: Language = isFrench ? "fr" : "en";

export class Editor {
  private readonly field = byId<HTMLTextAreaElement>("text");
  private readonly output = byId<HTMLTextAreaElement>("translation");
  private readonly paneLeft = byId("pane-left");
  private readonly paneRight = byId("pane-right");
  private readonly srcLabel = byId("src-lang");
  private readonly status = byId("translating");
  private known: Promise<Proposal> | null = null;
  private translated: Translated | null = null;
  private turned = false;
  private targetLanguage: Language = isFrench ? "en" : "fr";
  private detectedSource: Language | null = null;

  constructor(private readonly settings: Settings, private readonly onChange: () => void) {
    this.field.addEventListener("input", () => this.editedSource());
    this.output.addEventListener("input", () => this.editedOutput());
    this.draw();
  }

  get empty(): boolean {
    if (this.turned) return !this.translated?.ready || !this.output.value.trim();
    return !this.field.value.trim();
  }

  get sourceEmpty(): boolean {
    return !this.field.value.trim();
  }

  get outputText(): string {
    return this.output.value;
  }

  get sourceLanguage(): Language | null {
    return this.settings.language ?? this.detectedSource;
  }

  get source(): Words {
    return { text: this.field.value, language: this.settings.language, first: FIRST };
  }

  get words(): Words {
    const { translated, source } = this;
    return this.turned && translated ? { ...source, text: this.output.value, language: translated.into, first: translated.into } : source;
  }

  get work(): { words: Words; into: Language | null } {
    const { translated } = this;
    return this.turned && translated && !translated.whole ? { words: this.source, into: translated.into } : { words: this.words, into: null };
  }

  get translation(): (Readonly<Translated> & { shown: boolean }) | null {
    return this.translated && { ...this.translated, shown: this.turned };
  }

  get place() {
    return { folder: this.settings.folder };
  }

  get title(): string {
    return (this.turned ? this.output.value : this.field.value).trimStart().slice(0, LONGEST_TITLE);
  }

  setTargetLanguage(language: Language): void {
    this.targetLanguage = language;
  }

  setSourceLanguage(language: Language | null): boolean {
    if (this.detectedSource === language) return false;
    this.detectedSource = language;
    this.drawSourceLabel();
    return true;
  }

  proposal(): Promise<Proposal> {
    return (this.known ??= this.propose());
  }

  private async propose(): Promise<Proposal> {
    const ask = (words: Words) => invoke<Proposal>("propose", { words });
    const { work, words } = this;
    if (!work.into) return ask(words);
    const [start, all] = await Promise.all([ask(words), ask(work.words)]);
    return { ...start, seconds: all.seconds };
  }

  startTranslation(into: Language): void {
    this.translated = { into, text: "", whole: false, ready: false };
    this.turned = true;
    this.output.value = "";
    this.output.readOnly = true;
    this.output.scrollTop = 0;
    this.changed();
  }

  addTranslation(text: string): void {
    if (!this.translated) return;
    this.translated = { ...this.translated, text: this.translated.text + text };
    const { scrollTop } = this.output;
    this.output.value = this.translated.text;
    this.output.scrollTop = scrollTop;
  }

  endTranslation(text: string, whole: boolean): void {
    if (this.translated) {
      this.translated = { ...this.translated, text, whole, ready: true };
      const { scrollTop } = this.output;
      this.output.value = text;
      this.output.readOnly = !whole;
      this.output.scrollTop = scrollTop;
    }
    this.changed();
  }

  forgetTranslation(): void {
    this.translated = null;
    this.turned = false;
    this.output.value = "";
    this.output.readOnly = false;
    this.changed();
  }

  turn(turned: boolean): void {
    if (turned === this.turned) return;
    if (turned && !this.translated?.ready) return;
    this.turned = turned;
    this.changed();
  }

  private editedSource(): void {
    this.settings.language = null;
    if (!this.field.value.trim()) this.detectedSource = null;
    if (this.translated && (!this.translated.ready || !this.translated.whole)) {
      this.translated = null;
      this.turned = false;
      this.output.value = "";
      this.output.readOnly = false;
    }
    this.changed();
  }

  private editedOutput(): void {
    if (this.output.readOnly) return;
    if (this.output.value.trim()) {
      const into = this.translated?.into ?? this.targetLanguage;
      this.translated = { into, text: this.output.value, whole: true, ready: true };
    } else {
      this.translated = null;
      this.turned = false;
    }
    this.changed();
  }

  insert(added: string): void {
    const { selectionStart, selectionEnd, value } = this.field;
    const space = selectionStart > 0 && !/\s$/.test(value.slice(0, selectionStart)) && !/^\s/.test(added) ? " " : "";
    this.field.setRangeText(space + added, selectionStart, selectionEnd, "end");
    if (this.field.selectionEnd === this.field.value.length) this.field.scrollTop = this.field.scrollHeight;
    this.editedSource();
  }

  focus(): void {
    this.field.focus();
  }

  changed(): void {
    this.known = null;
    this.draw();
    this.onChange();
  }

  private drawSourceLabel(): void {
    const language = this.sourceLanguage;
    if (language) this.srcLabel.replaceChildren(flag(language), languageName(language));
    else this.srcLabel.replaceChildren(t("original"));
  }

  private draw(): void {
    this.field.placeholder = t("textHint");
    this.output.placeholder = t("translationHint");
    this.paneLeft.classList.toggle("audio-target", !this.turned);
    this.paneRight.classList.toggle("audio-target", this.turned);
    this.drawSourceLabel();
  }

  say(text: string, failed = false): void {
    this.status.textContent = text;
    this.status.hidden = !text;
    this.status.classList.toggle("failed", failed);
  }
}
