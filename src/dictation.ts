import { Channel, invoke } from "@tauri-apps/api/core";

export type DictationState = "idle" | "listening" | "writing";
type Heard = { level: number } | { text: string };

export interface DictationEvents {
  state: (state: DictationState) => void;
  level: (level: number) => void;
  text: (text: string) => void;
  failed: (error: unknown) => void;
}

export class Dictation {
  private id = 0;
  private current: DictationState = "idle";
  private ended: Promise<void> = Promise.resolve();

  constructor(private readonly on: DictationEvents) {}

  get state(): DictationState {
    return this.current;
  }

  start(): void {
    if (this.current !== "idle") return;
    const id = (this.id = Math.max(Date.now(), this.id + 1));
    const heard = new Channel<Heard>();
    heard.onmessage = (news) => {
      if (id !== this.id) return;
      if ("text" in news) this.on.text(news.text);
      else if (this.current === "listening") this.on.level(news.level);
    };
    this.show("listening");
    this.ended = invoke<void>("dictate", { id, heard }).catch((error) => { if (id === this.id) this.on.failed(error); })
      .then(() => { if (id === this.id) this.show("idle"); });
  }

  async stop(): Promise<void> {
    if (this.current === "listening") {
      this.show("writing");
      void invoke("stop_dictation", { id: this.id, forget: false });
    }
    await this.ended;
  }

  forget(): void {
    if (this.current === "idle") return;
    void invoke("stop_dictation", { id: this.id++, forget: true });
    this.show("idle");
  }

  private show(state: DictationState): void {
    this.current = state;
    this.on.state(state);
  }
}
