import type { DictationState } from "./dictation";
import { errorText, t } from "./i18n";
import { clockText } from "./length";
import { Wave } from "./wave";

const COLUMNS = 240;
const QUIETEST = -50;
const LOUDEST = -15;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function loudness(level: number): number {
  const decibels = 20 * Math.log10(level);
  return Math.min(1, Math.max(0, (decibels - QUIETEST) / (LOUDEST - QUIETEST)));
}

export class Hearing {
  private readonly button = byId<HTMLButtonElement>("dictate");
  private readonly words = byId("hearing");
  private readonly voice = byId("voice");
  private readonly wave = new Wave(COLUMNS);
  private since = 0;

  constructor() {
    this.voice.append(this.wave.el);
  }

  show(state: DictationState): void {
    const listening = state === "listening";
    this.since = Date.now();
    this.button.classList.toggle("on", listening);
    this.button.disabled = state === "writing";
    this.button.title = t(listening ? "stopDictation" : "dictate");
    this.button.setAttribute("aria-label", this.button.title);
    this.button.style.removeProperty("--level");
    this.wave.stop();
    this.voice.hidden = !listening;
    this.words.hidden = state === "idle";
    this.words.classList.remove("failed");
    this.words.textContent = listening ? t("listening", { time: clockText(0) }) : t("writing");
  }

  hear(level: number): void {
    const share = loudness(level);
    this.button.style.setProperty("--level", String(share));
    this.wave.add(share);
    this.words.textContent = t("listening", { time: clockText((Date.now() - this.since) / 1000) });
  }

  fail(error: unknown): void {
    this.words.hidden = false;
    this.words.classList.add("failed");
    this.words.textContent = errorText(error);
  }
}
