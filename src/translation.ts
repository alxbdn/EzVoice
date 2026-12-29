import type { Editor } from "./editor";
import { el } from "./elements";
import { errorText, languageName, t } from "./i18n";
import { icon } from "./icons";
import { type Language, LANGUAGES, type Settings } from "./settings";
import { translate } from "./translate";

const LONGEST_AT_ONCE = 3_000;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Translation {
  private readonly button = byId<HTMLButtonElement>("translate");
  private readonly menu = byId("translate-into");
  private readonly sides = byId("sides");
  private had = false;
  private ready = false;
  private running: { stop: () => void } | null = null;
  private languages: readonly Language[] = LANGUAGES;

  constructor(private readonly editor: Editor, private readonly settings: Settings, private readonly turned: () => void, private readonly missing: () => void) {
    this.button.addEventListener("click", () => {
      if (this.running) editor.forgetTranslation();
      else if (!this.ready) this.missing();
    });
    this.sides.setAttribute("role", "radiogroup");
    this.sides.setAttribute("aria-label", t("translate"));
    this.draw();
  }

  show(languages: readonly Language[]): void {
    this.languages = languages;
    this.draw();
  }

  allow(ready: boolean): void {
    this.ready = ready;
    this.draw();
  }

  draw(): void {
    const { translation, empty } = this.editor;
    if (!translation && this.had) {
      this.running?.stop();
      this.running = null;
      this.editor.say("");
    }
    this.had = translation !== null;
    const busy = this.running !== null;
    this.button.disabled = !busy && empty;
    this.button.classList.toggle("running", busy);
    this.button.title = t(busy ? "stopTranslation" : "translateInto");
    this.button.setAttribute("aria-label", this.button.title);
    this.button.replaceChildren(icon(busy ? "stop" : "translate", 14), t("translate"));
    if (busy || !this.ready) this.button.removeAttribute("popovertarget");
    else this.button.setAttribute("popovertarget", this.menu.id);
    this.menu.replaceChildren(...this.languages.filter((code) => code !== this.settings.language).map((code) => this.entry(code)));
    this.sides.hidden = !translation;
    this.sides.replaceChildren(...(translation ? [this.side(t("original"), false, !translation.shown), this.side(languageName(translation.into), true, translation.shown)] : []));
  }

  private entry(into: Language): HTMLElement {
    const entry = el("button", "", { type: "button", textContent: languageName(into) });
    entry.addEventListener("click", () => {
      this.menu.hidePopover?.();
      void this.start(into);
    });
    return entry;
  }

  private side(name: string, turned: boolean, on: boolean): HTMLElement {
    const side = el("button", "side", { type: "button", textContent: name });
    side.setAttribute("role", "radio");
    side.setAttribute("aria-checked", String(on));
    side.addEventListener("click", () => {
      this.turned();
      this.editor.turn(turned);
    });
    return side;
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
