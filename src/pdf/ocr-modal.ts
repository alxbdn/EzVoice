export interface OcrWord { text: string; x: number; y: number; w: number; h: number }
export interface OcrLine { text: string; words: OcrWord[] }
export interface OcrResult { text: string; lines: OcrLine[]; language: string }
export interface OcrLanguage { tag: string; name: string }
