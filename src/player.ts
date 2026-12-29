import { Channel, invoke } from "@tauri-apps/api/core";
import type { Language } from "./settings";

export interface Line { text: string; language: Language }
export interface Extract { lines: Line[]; whole: boolean }
export interface Preview { lines: Line[]; voices: Record<Language, string>; speed: number }
export type Playing = "loading" | "playing" | "stopped";

const RATE = 24_000;
const HEAD_START = 0.12;

export class Player {
  private context: AudioContext | null = null;
  private stopCurrent: (() => void) | null = null;

  stop(): void {
    if (!this.stopCurrent) return;
    this.stopCurrent();
    void invoke("stop_preview");
  }

  async play(preview: Preview, show: (state: Playing) => void): Promise<void> {
    this.stopCurrent?.();
    const context = (this.context ??= new AudioContext({ sampleRate: RATE }));
    const parts = new Set<AudioBufferSourceNode>();
    let [next, received, expected] = [0, 0, Infinity];
    let over = false;
    const finish = (): void => {
      if (over) return;
      over = true;
      for (const part of parts) part.stop();
      if (this.stopCurrent === finish) this.stopCurrent = null;
      show("stopped");
    };
    const finishAtTheEnd = (): void => { if (received >= expected && parts.size === 0) finish(); };
    this.stopCurrent = finish;
    show("loading");
    const sound = new Channel<ArrayBuffer>();
    sound.onmessage = (bytes) => {
      if (over) return;
      const samples = new Float32Array(bytes);
      const buffer = context.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      const part = new AudioBufferSourceNode(context, { buffer });
      part.connect(context.destination);
      part.onended = () => {
        parts.delete(part);
        finishAtTheEnd();
      };
      if (received++ === 0) show("playing");
      next = Math.max(next, context.currentTime + HEAD_START);
      part.start(next);
      next += buffer.duration;
      parts.add(part);
    };
    try {
      await context.resume();
      expected = await invoke<number>("preview", { preview, sound });
      finishAtTheEnd();
    } catch (error) {
      if (over) return;
      finish();
      throw error;
    }
  }
}
