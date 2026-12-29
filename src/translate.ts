import { Channel, invoke } from "@tauri-apps/api/core";
import type { Words } from "./jobs";
import type { Language } from "./settings";

export interface Told { text: string; share: number }

let last = 0;

export function translate(words: Words, into: Language, whole: boolean, tell: (told: Told) => void) {
  const id = (last = Math.max(Date.now(), last + 1));
  const told = new Channel<Told>();
  told.onmessage = tell;
  return {
    done: invoke<{ text: string; whole: boolean }>("translate", { id, words, into, whole, told }),
    stop: () => void invoke("stop_translation", { id }),
  };
}
