import { invoke } from "@tauri-apps/api/core";
import { type BookText, epubText } from "./epub/epub-text";
import { pdfText } from "./pdf/open-pdf";

export type OnPart = (part: "page" | "chapter", at: number, all: number) => boolean;

export async function bookText(path: string, onPart: OnPart): Promise<BookText> {
  const data = await invoke<ArrayBuffer>("read_book", { path });
  if (/\.epub$/i.test(path)) return epubText(new Uint8Array(data), (at, all) => onPart("chapter", at, all));
  return { text: await pdfText(data, (at, all) => onPart("page", at, all)), language: "" };
}
