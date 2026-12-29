export interface Sentence {
  readonly text: string;
  readonly endsParagraph: boolean;
}

export interface SpeechSource {
  declaredLanguage(): Promise<string | null>;
  sample(): Promise<string>;
  visible(): Promise<Sentence | null>;
  next(sentence: Sentence): Promise<Sentence | null>;
  previous(sentence: Sentence): Promise<Sentence | null>;
  show(sentence: Sentence | null, jumped?: boolean): void;
}
