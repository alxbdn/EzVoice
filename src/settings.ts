export type Language = "fr" | "en";

export const VOICES: Record<Language, readonly string[]> = { fr: ["estelle", "alex"], en: ["jane", "charles"] };

export interface Settings {
  fr: string;
  en: string;
  speed: number;
}

const KEY = "ezvoice.settings";

export function loadSettings(): Settings {
  let saved: Partial<Settings> = {};
  try { saved = (JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}) as Partial<Settings>; } catch {}
  const voice = (language: Language) => VOICES[language].find((name) => name === saved[language]) ?? VOICES[language][0]!;
  const speed = Number(saved.speed);
  return { fr: voice("fr"), en: voice("en"), speed: speed >= 0.5 && speed <= 2 ? speed : 1 };
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
