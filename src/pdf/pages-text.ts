import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Recognizer } from "./live-text";
import { LiveText } from "./live-text";
import { PdfSpeech } from "./pdf-speech";
import type { Sentence } from "./read-aloud";

export async function pagesText(
  doc: PDFDocumentProxy,
  recognize: Recognizer,
  onPage: (page: number) => boolean,
): Promise<string> {
  const pictures = new LiveText(recognize);
  const view = { top: () => ({ page: 1, y: 0 }), shows: () => true, scrollTo: () => {}, mark: () => {} };
  const speech = new PdfSpeech(doc, view, (page) => pictures.read(page, page.rotate, () => true));
  await speech.declaredLanguage();
  const paragraphs: string[] = [];
  let sentences: string[] = [];
  let sentence: Sentence | null = await speech.visible();
  while (sentence) {
    if (!onPage((sentence as Sentence & { page: number }).page)) return "";
    sentences.push(sentence.text);
    if (sentence.endsParagraph) {
      paragraphs.push(sentences.join(" "));
      sentences = [];
    }
    sentence = await speech.next(sentence);
  }
  return [...paragraphs, sentences.join(" ")].filter(Boolean).join("\n");
}
