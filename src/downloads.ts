import { Channel, invoke } from "@tauri-apps/api/core";
import { el } from "./elements";
import { errorText, isFrench, type Key, languageName, t } from "./i18n";
import { icon } from "./icons";
import { asLanguage, LANGUAGES, VOICES, voiceName } from "./settings";

export type Tool = "dictation" | "translation";
interface Offer { id: string; size: number; ready: boolean }

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ORDER: readonly string[] = [...LANGUAGES, "dictation", "translation"];
const LARGE = 1e9;

export function sizeText(bytes: number): string {
  const large = bytes >= LARGE;
  const style = { style: "unit", unit: large ? "gigabyte" : "megabyte", maximumFractionDigits: large ? 1 : 0 };
  return new Intl.NumberFormat(isFrench ? "fr" : "en", style as Intl.NumberFormatOptions).format(bytes / (large ? LARGE : 1e6));
}

export class Downloads {
  private readonly dialog = byId<HTMLDialogElement>("downloads");
  private readonly list = byId("offers");
  private readonly go = byId<HTMLButtonElement>("download");
  private readonly more = byId<HTMLButtonElement>("more");
  private readonly problem = byId("download-problem");
  private readonly picked = new Set<string>();
  private offers: Offer[] = [];
  private running: { id: number; name: string; share: number; size: number } | null = null;
  private last = 0;
  private total = 0;
  private got = 0;

  constructor(private readonly added: () => void) {
    byId("close-downloads").append(icon("x"));
    byId("close-downloads").addEventListener("click", () => this.dialog.close());
    this.more.addEventListener("click", () => this.open());
    this.go.addEventListener("click", () => {
      if (this.running) this.stop();
      else void this.start();
    });
  }

  async show(): Promise<void> {
    const offers = await invoke<Offer[]>("downloads");
    this.offers = offers.sort((one, other) => ORDER.indexOf(one.id) - ORDER.indexOf(other.id));
    this.draw();
    if (this.offers.some(({ id, ready }) => ready && asLanguage(id))) return;
    this.open(asLanguage(navigator.language.slice(0, 2).toLowerCase()) ?? "en");
  }

  open(wanted?: string): void {
    if (wanted && !this.running) this.picked.add(wanted);
    this.problem.textContent = "";
    this.draw();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private get waiting(): Offer[] {
    return this.offers.filter(({ id, ready }) => !ready && this.picked.has(id));
  }

  private get missing(): number {
    return this.waiting.reduce((sum, { size }) => sum + size, 0);
  }

  private stop(): void {
    if (this.running) void invoke("stop_download", { id: this.running.id });
    this.running = null;
    this.draw();
  }

  private async start(): Promise<void> {
    this.problem.textContent = "";
    this.total = this.missing;
    this.got = 0;
    for (let next = this.waiting[0]; next; next = this.waiting[0]) {
      const running = { id: (this.last = Math.max(Date.now(), this.last + 1)), name: next.id, share: 0, size: 0 };
      const progress = new Channel<number>();
      progress.onmessage = (share) => {
        running.share = share;
        running.size = share * next!.size;
        if (this.running === running) this.draw();
      };
      this.running = running;
      this.draw();
      try {
        await invoke("download", { id: running.id, name: next.id, progress });
      } catch (error) {
        if (this.running !== running) return;
        this.running = null;
        this.open();
        this.problem.textContent = errorText(error);
        return;
      }
      next.ready = true;
      this.got += next.size;
      this.picked.delete(next.id);
      this.added();
      if (this.running !== running) return this.draw();
    }
    this.running = null;
    this.draw();
    this.dialog.close();
  }

  private draw(): void {
    const { running, missing } = this;
    this.list.replaceChildren(...this.offers.map((offer) => this.row(offer)));
    this.go.textContent = running ? t("stop") : missing ? t("downloadSize", { size: sizeText(missing) }) : t("download");
    this.go.disabled = !running && !missing;
    this.more.hidden = this.offers.every(({ ready }) => ready);
    this.more.textContent = running ? t("downloading", { percent: Math.floor(((this.got + running.size) / this.total) * 100) }) : t("more");
  }

  private row({ id, size, ready }: Offer): HTMLElement {
    const language = asLanguage(id);
    const { running } = this;
    const box = el("input", "", { type: "checkbox", id: `offer-${id}`, checked: ready || this.picked.has(id), disabled: ready || running !== null });
    box.addEventListener("change", () => {
      if (box.checked) this.picked.add(id);
      else this.picked.delete(id);
      this.draw();
      byId(box.id).focus();
    });
    const name = language ? languageName(language) : t(id as Key);
    const about = language ? VOICES[language].map(voiceName).join(", ") : t(`${id as Tool}About`);
    const now = running?.name === id ? running.share : null;
    const state = ready ? t("installed") : now === null ? sizeText(size) : `${Math.floor(now * 100)} %`;
    const row = el("label", "offer", {}, box, el("span", "name", { textContent: name }), el("span", "state about", { textContent: about }), el("span", "state", { textContent: state }));
    if (now !== null) {
      const bar = el("div", "");
      bar.style.width = `${now * 100}%`;
      row.append(el("div", "track", {}, bar));
    }
    return row;
  }
}
