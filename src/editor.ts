import { invoke } from "@tauri-apps/api/core";
import { isFrench, t } from "./i18n";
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
  private readonly status = byId("translating");
  private known: Promise<Proposal> | null = null;
  private original = "";
  private translated: Translated | null = null;
  private turned = false;

  constructor(private readonly settings: Settings, private readonly onChange: () => void) {
    this.field.addEventListener("input", () => this.edited());
    this.draw();
  }

  get empty(): boolean {
    return (this.turned && !this.translated?.ready) || !this.field.value.trim();
  }

  get source(): Words {
    return { text: this.turned ? this.original : this.field.value, language: this.settings.language, first: FIRST };
  }

  get words(): Words {
    const { translated, source } = this;
    return this.turned && translated ? { ...source, text: this.field.value, language: translated.into, first: translated.into } : source;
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
    return this.field.value.trimStart().slice(0, LONGEST_TITLE);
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
    this.turn(false);
    this.translated = { into, text: "", whole: false, ready: false };
    this.turn(true);
  }

  addTranslation(text: string): void {
    if (this.translated) this.setTranslation({ ...this.translated, text: this.translated.text + text });
  }

  endTranslation(text: string, whole: boolean): void {
    if (this.translated) this.setTranslation({ ...this.translated, text, whole, ready: true });
    this.changed();
  }

  forgetTranslation(): void {
    this.turn(false);
    this.translated = null;
    this.changed();
  }

  turn(turned: boolean): void {
    if (!this.translated || turned === this.turned) return;
    if (turned) this.original = this.field.value;
    this.turned = turned;
    this.field.value = turned ? this.translated.text : this.original;
    this.field.readOnly = turned && !this.translated.whole;
    this.field.setSelectionRange(0, 0);
    this.field.scrollTop = 0;
    this.changed();
  }

  private setTranslation(translated: Translated): void {
    this.translated = translated;
    if (!this.turned) return;
    const { scrollTop } = this.field;
    this.field.value = translated.text;
    this.field.readOnly = !translated.whole;
    this.field.scrollTop = scrollTop;
  }

  private edited(): void {
    this.settings.language = null;
    if (this.turned && this.translated) this.translated.text = this.field.value;
    else this.translated = null;
    this.changed();
  }

  insert(added: string): void {
    this.turn(false);
    const { selectionStart, selectionEnd, value } = this.field;
    const space = selectionStart > 0 && !/\s$/.test(value.slice(0, selectionStart)) && !/^\s/.test(added) ? " " : "";
    this.field.setRangeText(space + added, selectionStart, selectionEnd, "end");
    if (this.field.selectionEnd === this.field.value.length) this.field.scrollTop = this.field.scrollHeight;
    this.edited();
  }

  focus(): void {
    this.field.focus();
  }

  changed(): void {
    this.known = null;
    this.draw();
    this.onChange();
  }

  private draw(): void {
    this.field.placeholder = this.turned ? "" : t("textHint");
  }

  say(text: string, failed = false): void {
    this.status.textContent = text;
    this.status.hidden = !text;
    this.status.classList.toggle("failed", failed);
  }
}
