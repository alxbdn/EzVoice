import type { Editor } from "./editor";
import { el } from "./elements";
import { flag } from "./flags";
import { errorText, isFrench, languageName, t } from "./i18n";
import { icon } from "./icons";
import { type Language, LANGUAGES, type Settings } from "./settings";
import { translate } from "./translate";

const LONGEST_AT_ONCE = 3_000;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Translation {
  private readonly button = byId<HTMLButtonElement>("translate");
  private readonly picker = byId("target-picker");
  private readonly targetButton = byId<HTMLButtonElement>("target-lang");
  private readonly menu = byId("target-menu");
  private readonly copy = byId<HTMLButtonElement>("copy");
  private readonly sides = byId("sides");
  private had = false;
  private ready = false;
  private menuOpen = false;
  private copiedTimer = 0;
  private running: { stop: () => void } | null = null;
  private languages: readonly Language[] = LANGUAGES;
  private target: Language = isFrench ? "en" : "fr";

  constructor(private readonly editor: Editor, private readonly settings: Settings, private readonly turned: () => void, private readonly missing: () => void) {
    this.editor.setTargetLanguage(this.target);
    this.copy.append(icon("copy", 15));
    this.copy.addEventListener("click", () => this.copyOutput());
    this.targetButton.addEventListener("click", () => this.toggleMenu(!this.menuOpen));
    document.addEventListener("pointerdown", (event) => {
      if (this.menuOpen && !this.picker.contains(event.target as Node)) this.toggleMenu(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.menuOpen) {
        this.toggleMenu(false);
        this.targetButton.focus();
      }
    });
    this.button.addEventListener("click", () => {
      if (this.running) editor.forgetTranslation();
      else if (!this.ready) this.missing();
      else void this.start(this.target);
    });
    this.sides.setAttribute("aria-label", t("audioLanguage"));
    this.draw();
  }

  get targetLanguage(): Language {
    return this.target;
  }

  show(languages: readonly Language[]): void {
    this.languages = languages.length > 0 ? languages : LANGUAGES;
    if (!this.languages.includes(this.target)) {
      const preferred: Language = isFrench ? "en" : "fr";
      this.target = this.languages.includes(preferred) ? preferred : this.languages[0]!;
      this.editor.setTargetLanguage(this.target);
    }
    this.draw();
  }

  allow(ready: boolean): void {
    this.ready = ready;
    this.draw();
  }

  syncSourceLanguage(language: Language | null): void {
    if (language && language === this.target && !this.editor.translation && !this.running) {
      const other = this.languages.find((code) => code !== language);
      if (other) {
        this.target = other;
        this.editor.setTargetLanguage(other);
      }
    }
    this.draw();
  }

  draw(): void {
    const { translation, sourceEmpty, outputText } = this.editor;
    if (!translation && this.had) {
      this.running?.stop();
      this.running = null;
      this.editor.say("");
    }
    this.had = translation !== null;
    const busy = this.running !== null;
    this.button.disabled = !busy && sourceEmpty;
    this.button.classList.toggle("running", busy);
    this.button.title = t(busy ? "stopTranslation" : "translateInto");
    this.button.setAttribute("aria-label", this.button.title);
    this.button.replaceChildren(icon(busy ? "stop" : "translate"), t("translate"));
    this.copy.disabled = busy || !outputText.trim();
    this.drawPicker(busy);
    this.drawSides();
  }

  private drawPicker(busy: boolean): void {
    const label = languageName(this.target);
    this.targetButton.disabled = busy;
    this.targetButton.setAttribute("aria-label", `${t("targetLanguage")}: ${label}`);
    this.targetButton.setAttribute("aria-expanded", String(this.menuOpen));
    this.targetButton.replaceChildren(flag(this.target), el("span", "", { textContent: label }), el("span", "lang-chevron", {}, icon("chevronDown", 13)));
    this.menu.hidden = !this.menuOpen;
    if (!this.menuOpen) return;
    const options = this.languages.filter((code) => code !== this.settings.language);
    const list = options.length > 0 ? options : this.languages;
    this.menu.replaceChildren(...list.map((code) => this.entry(code)));
  }

  private drawSides(): void {
    const { translation, sourceLanguage } = this.editor;
    const rightLanguage = translation?.into ?? this.target;
    const leftOn = !(translation?.shown ?? false);
    const rightOn = Boolean(translation?.shown);
    const rightReady = Boolean(translation?.ready);
    this.sides.replaceChildren(
      this.side(sourceLanguage, sourceLanguage ? languageName(sourceLanguage) : t("original"), false, leftOn, false),
      this.side(rightLanguage, languageName(rightLanguage), true, rightOn, !rightReady),
    );
  }

  private toggleMenu(open: boolean): void {
    this.menuOpen = open;
    this.drawPicker(this.running !== null);
  }

  private entry(into: Language): HTMLElement {
    const chosen = into === this.target;
    const entry = el(
      "button",
      "lang-menu-item",
      { type: "button" },
      flag(into),
      el("span", "lang-menu-name", { textContent: languageName(into) }),
      ...(chosen ? [el("span", "lang-menu-tick", {}, icon("check", 14))] : []),
    );
    entry.dataset.lang = into;
    entry.setAttribute("role", "menuitemradio");
    entry.setAttribute("aria-checked", String(chosen));
    entry.addEventListener("click", () => {
      this.toggleMenu(false);
      this.pickTarget(into);
    });
    return entry;
  }

  private pickTarget(into: Language): void {
    const changed = into !== this.target;
    this.target = into;
    this.editor.setTargetLanguage(into);
    if (changed && !this.editor.sourceEmpty && this.ready && this.editor.translation) {
      void this.start(into);
      return;
    }
    this.draw();
  }

  private side(language: Language | null, name: string, turned: boolean, on: boolean, disabled: boolean): HTMLElement {
    const side = el("button", "side", { type: "button", disabled }, ...(language ? [flag(language, true)] : []), el("span", "", { textContent: name }));
    side.setAttribute("role", "radio");
    side.setAttribute("aria-checked", String(on));
    side.addEventListener("click", () => {
      this.turned();
      this.editor.turn(turned);
    });
    return side;
  }

  private copyOutput(): void {
    const text = this.editor.outputText;
    if (!text.trim()) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    this.copy.replaceChildren(icon("check", 15));
    if (!this.running) this.editor.say(t("copied"));
    clearTimeout(this.copiedTimer);
    this.copiedTimer = window.setTimeout(() => {
      this.copy.replaceChildren(icon("copy", 15));
      if (!this.running && this.editor.translation?.whole) this.editor.say("");
    }, 1500);
  }

  private async start(into: Language): Promise<void> {
    const { editor } = this;
    this.turned();
    this.running?.stop();
    const { source } = editor;
    const running = translate(source, into, source.text.length <= LONGEST_AT_ONCE, ({ text, share }) => {
      if (this.running !== running) return;
      editor.addTranslation(text);
      editor.say(t("translating", { percent: Math.floor(share * 100) }));
    });
    this.running = running;
    editor.startTranslation(into);
    editor.say(t("translating", { percent: 0 }));
    try {
      const { text, whole } = await running.done;
      if (this.running !== running) return;
      this.running = null;
      editor.endTranslation(text, whole);
      editor.say(whole ? "" : t("startOnly"));
    } catch (error) {
      if (this.running !== running) return;
      this.running = null;
      editor.forgetTranslation();
      const reason = errorText(error);
      editor.say(t("translationFailed", { err: reason }), true);
    }
  }
}
