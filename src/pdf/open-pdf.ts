import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { invoke } from "@tauri-apps/api/core";
import { recognizeInItsLanguage } from "./ocr-language";
import type { OcrLanguage, OcrResult } from "./ocr-modal";
import { pagesText } from "./pages-text";
import { SAFE_PDF } from "./pdf-options";

const recognize = recognizeInItsLanguage(
  (data, language) => invoke<OcrResult>("ocr_image", { data, language }),
  () => invoke<OcrLanguage[]>("ocr_languages"),
);

export async function pdfText(path: string, onPage: (page: number, pages: number) => boolean): Promise<string> {
  const data = await invoke<ArrayBuffer>("read_pdf", { path });
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const opening = pdfjs.getDocument({ ...SAFE_PDF, data });
  try {
    const doc = await opening.promise.catch((error: { name?: string }) => {
      throw error.name === "PasswordException" ? "locked-pdf" : "cannot-read";
    });
    return await pagesText(doc, recognize, (page) => onPage(page, doc.numPages));
  } finally {
    await opening.destroy();
  }
}
