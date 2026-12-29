import { Channel, invoke } from "@tauri-apps/api/core";
import { el, iconButton } from "./elements";
import { errorText, t } from "./i18n";
import { lengthText } from "./length";
import type { Language } from "./settings";
import { translate } from "./translate";

export interface Made { path: string; name: string; seconds: number }
export interface Words { text: string; pages: boolean; language: Language | null; first: Language }
export interface Job { words: Words; into: Language | null; name: string | null; source: string | null; folder: string | null; voices: Record<Language, string>; speed: number }

const LATEST = 2;

export class Jobs {
  private turn: Promise<void> = Promise.resolve();

  constructor(private readonly list: HTMLElement, private readonly news: HTMLElement) {}

  add(job: Job): void {
    const row = new Row((text) => { this.news.textContent = text; });
    this.list.prepend(row.el);
    this.start(row, job);
  }

  private start(row: Row, job: Job): void {
    let speaking = false;
    let stopTranslation = (): void => {};
    row.busy(() => {
      stopTranslation();
      if (speaking) void invoke("cancel_mp3");
    });
    this.turn = this.turn.then(async () => {
      if (row.stopped) return;
      const progress = new Channel<number>();
      progress.onmessage = (share) => { if (speaking) row.state(t("speaking", { percent: Math.floor(share * 100) }), share); };
      try {
        const words = await translated(job, row, (stop) => { stopTranslation = stop; });
        if (row.stopped) return;
        speaking = true;
        const made = await invoke<Made>("make_mp3", { job: { ...job, words }, progress });
        speaking = false;
        row.done(made);
        for (const old of [...this.list.querySelectorAll(".done")].slice(LATEST)) old.remove();
      } catch (error) {
        speaking = false;
        if (!row.stopped) row.failed(errorText(error), () => this.start(row, job));
      }
    });
  }
}

async function translated({ words, into }: Job, row: Row, running: (stop: () => void) => void): Promise<Words> {
  if (!into) return words;
  const { done, stop } = translate(words, into, true, ({ share }) => {
    if (!row.stopped) row.state(t("translating", { percent: Math.floor(share * 100) }), share);
  });
  running(stop);
  const { text } = await done;
  return { ...words, text, language: into, first: into };
}

function madeRow(made: Made): HTMLLIElement {
  const status = el("div", "state", { textContent: t("done", { name: made.name, length: lengthText(made.seconds) }), title: made.path });
  const open = (command: string) => (): void => {
    invoke(command, { path: made.path }).catch((error) => { status.textContent = errorText(error); });
  };
  return el("li", "job done", {}, el("div", "about", {}, status), el("div", "actions", {},
    iconButton("play", t("listen"), open("listen")), iconButton("folder", t("folder"), open("show_in_folder"))));
}

class Row {
  private readonly status = el("div", "state");
  private readonly bar = el("div", "");
  private readonly track = el("div", "track", {}, this.bar);
  private readonly actions = el("div", "actions");
  private onStop: (() => void) | null = null;
  stopped = false;
  el = el("li", "job", {}, el("div", "about", {}, this.status, this.track), this.actions);

  constructor(private readonly say: (text: string) => void) {}

  remove(): void {
    this.stopped = true;
    this.say("");
    this.onStop?.();
    this.el.remove();
  }

  state(text: string, share: number): void {
    this.say(text);
    this.status.textContent = text;
    this.bar.style.width = `${share * 100}%`;
  }

  busy(onStop: () => void): void {
    this.show("job", t("waiting"), onStop);
    this.actions.replaceChildren(iconButton("x", t("stop"), () => this.remove()));
  }

  done(made: Made): void {
    this.say("");
    this.onStop = null;
    const done = madeRow(made);
    this.el.replaceWith(done);
    this.el = done;
  }

  failed(text: string, again: () => void): void {
    this.show("job failed", text, null);
    this.actions.replaceChildren(iconButton("again", t("again"), again), iconButton("x", t("remove"), () => this.remove()));
  }

  private show(classes: string, text: string, onStop: (() => void) | null): void {
    this.el.className = classes;
    this.onStop = onStop;
    this.track.hidden = !onStop;
    this.state(text, 0);
  }
}
