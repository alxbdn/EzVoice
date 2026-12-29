import { invoke } from "@tauri-apps/api/core";
import { bookText } from "./book-text";
import { errorText, isFrench, t } from "./i18n";
import type { Words } from "./jobs";
import type { Extract } from "./player";
import { asLanguage, type Language, type Settings } from "./settings";

export interface Proposal { extract: Extract; seconds: number }

const LONGEST_TITLE = 2_000;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
const isBook = (path: string): boolean => /\.(pdf|epub)$/i.test(path);

export class Editor {
  private readonly field = byId<HTMLTextAreaElement>("text");
  private readonly invite = byId("invite");
  private readonly file = byId("file");
  private readonly status = byId("reading");
  private path: string | null = null;
  private draft = "";
  private first: Language = isFrench ? "fr" : "en";
  private opened = 0;
  private known: Promise<Proposal> | null = null;

  constructor(private readonly settings: Settings, private readonly on: { changed: () => void; replaced: () => void }) {
    this.field.addEventListener("input", () => this.changed());
    byId("close-file").addEventListener("click", () => this.close());
    this.draw();
  }

  get empty(): boolean {
    return this.field.readOnly || !this.field.value.trim();
  }

  get words(): Words {
    return { text: this.field.value, pages: this.path !== null && isBook(this.path), language: this.settings.language, first: this.first };
  }

  get place() {
    return { source: this.path, folder: this.settings.folder };
  }

  get title(): string {
    return this.field.value.trimStart().slice(0, LONGEST_TITLE);
  }

  proposal(): Promise<Proposal> {
    return (this.known ??= invoke<Proposal>("propose", { words: this.words }));
  }

  insert(added: string): void {
    const { selectionStart, selectionEnd, value } = this.field;
    const space = selectionStart > 0 && !/\s$/.test(value.slice(0, selectionStart)) && !/^\s/.test(added) ? " " : "";
    this.field.setRangeText(space + added, selectionStart, selectionEnd, "end");
    if (this.field.selectionEnd === this.field.value.length) this.field.scrollTop = this.field.scrollHeight;
    this.changed();
  }

  focus(): void {
    this.field.focus();
  }

  async open(paths: readonly string[]): Promise<void> {
    const path = paths[0];
    if (!path) return;
    const opened = ++this.opened;
    this.on.replaced();
    if (this.path === null && !this.field.readOnly) this.draft = this.field.value;
    this.show(path, "", true);
    this.say(t("reading"));
    try {
      const { text, language } = await this.read(path, opened);
      if (opened !== this.opened) return;
      if (!text.trim()) throw "no-text";
      this.first = asLanguage(language) ?? this.first;
      this.show(path, text, false);
      this.say(paths.length > 1 ? t("oneFile") : "");
    } catch (error) {
      if (opened !== this.opened) return;
      this.show(null, this.draft, false);
      this.say(errorText(error), true);
    }
  }

  private close(): void {
    this.opened++;
    this.on.replaced();
    this.say("");
    this.show(null, this.draft, false);
    this.focus();
  }

  private async read(path: string, opened: number): Promise<{ text: string; language: string }> {
    if (!isBook(path)) return { text: await invoke<string>("read_text", { path }), language: "" };
    return bookText(path, (part, page, pages) => {
      if (opened === this.opened) this.say(t(part, { page, pages }));
      return opened === this.opened;
    });
  }

  private show(path: string | null, text: string, reading: boolean): void {
    this.path = path;
    this.field.readOnly = reading;
    this.field.value = text;
    this.field.setSelectionRange(0, 0);
    this.field.scrollTop = 0;
    this.file.hidden = path === null;
    byId("file-name").textContent = path ? fileName(path) : "";
    this.file.title = path ?? "";
    this.changed();
  }

  changed(): void {
    this.known = null;
    this.draw();
    this.on.changed();
  }

  private draw(): void {
    this.invite.hidden = this.field.value !== "" || this.path !== null;
    this.field.placeholder = this.path === null ? t("textHint") : "";
  }

  private say(text: string, failed = false): void {
    this.status.textContent = text;
    this.status.hidden = !text;
    this.status.classList.toggle("failed", failed);
  }
}
