import { Channel, invoke } from "@tauri-apps/api/core";
import { errorText, isFrench, t } from "./i18n";
import { icon, type IconName } from "./icons";
import { lengthText } from "./length";
import { bookText } from "./book-text";
import { asLanguage, type Settings } from "./settings";

interface Made { path: string; name: string; seconds: number }
export type Source = { path: string } | { text: string };

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

export class Jobs {
  private turn: Promise<void> = Promise.resolve();

  constructor(private readonly list: HTMLElement, private readonly settings: () => Settings) {}

  add(source: Source): void {
    const row = new Row("path" in source ? fileName(source.path) : source.text.trim().slice(0, 80));
    this.list.prepend(row.el);
    this.start(row, source);
  }

  private start(row: Row, source: Source): void {
    const chosen = structuredClone(this.settings());
    let stopped = false;
    let speaking = false;
    row.busy(() => {
      stopped = true;
      if (speaking) void invoke("cancel_mp3");
      row.el.remove();
    });
    this.turn = this.turn.then(async () => {
      if (stopped) return;
      try {
        row.state(t("reading"), 0);
        const book = "path" in source && /\.(pdf|epub)$/i.test(source.path);
        const read = "text" in source ? { text: source.text, language: "" } : book
          ? await bookText(source.path, (key, page, pages) => {
            row.state(t(key, { page, pages }), 0);
            return !stopped;
          })
          : { text: await invoke<string>("read_text", { path: source.path }), language: "" };
        if (stopped) return;
        speaking = true;
        const progress = new Channel<number>();
        progress.onmessage = (share) => { if (speaking) row.state(t("speaking", { percent: Math.floor(share * 100) }), share); };
        const made = await invoke<Made>("make_mp3", {
          job: {
            text: read.text, pages: book, language: chosen.language, voices: chosen.voices, speed: chosen.speed,
            first: asLanguage(read.language) ?? (isFrench ? "fr" : "en"),
            source: "path" in source ? source.path : null,
          },
          progress,
        });
        speaking = false;
        row.done(made, () => this.start(row, source));
      } catch (error) {
        speaking = false;
        if (!stopped) row.failed(errorText(error), () => this.start(row, source));
      }
    });
  }
}

class Row {
  readonly el = document.createElement("li");
  private readonly status = document.createElement("div");
  private readonly track = document.createElement("div");
  private readonly bar = document.createElement("div");
  private readonly actions = document.createElement("div");

  constructor(title: string) {
    this.el.className = "job";
    const name = Object.assign(document.createElement("div"), { className: "name", textContent: title, title });
    const about = Object.assign(document.createElement("div"), { className: "about" });
    this.status.className = "state";
    this.track.className = "track";
    this.track.append(this.bar);
    this.actions.style.display = "flex";
    about.append(name, this.status, this.track);
    this.el.append(about, this.actions);
  }

  state(text: string, share: number): void {
    this.status.textContent = text;
    this.bar.style.width = `${share * 100}%`;
  }

  busy(stop: () => void): void {
    this.show("job", true);
    this.state(t("waiting"), 0);
    this.buttons([["x", t("stop"), stop]]);
  }

  done(made: Made, again: () => void): void {
    this.show("job done", false);
    this.state(t("done", { name: made.name, length: lengthText(made.seconds) }), 1);
    this.buttons([
      ["play", t("listen"), () => this.open("listen", made.path)],
      ["folder", t("folder"), () => this.open("show_in_folder", made.path)],
      ["again", t("again"), again],
      ["x", t("remove"), () => this.el.remove()],
    ]);
  }

  failed(text: string, again: () => void): void {
    this.show("job failed", false);
    this.state(text, 0);
    this.buttons([["again", t("again"), again], ["x", t("remove"), () => this.el.remove()]]);
  }

  private open(command: string, path: string): void {
    invoke(command, { path }).catch((error) => { this.status.textContent = errorText(error); });
  }

  private show(classes: string, working: boolean): void {
    this.el.className = classes;
    this.track.hidden = !working;
  }

  private buttons(wanted: [IconName, string, () => void][]): void {
    this.actions.replaceChildren(...wanted.map(([name, title, run]) => {
      const button = Object.assign(document.createElement("button"), { className: "icon-btn", type: "button", title });
      button.append(icon(name));
      button.setAttribute("aria-label", title);
      button.addEventListener("click", run);
      return button;
    }));
  }
}
