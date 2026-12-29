export const LANGUAGES = ["fr", "en", "es", "de", "it", "pt", "nl"] as const;
export type Language = (typeof LANGUAGES)[number];

export const VOICES: Record<Language, readonly string[]> = {
  fr: ["estelle", "alex"],
  en: ["jane", "charles"],
  es: ["lola", "mateo"],
  de: ["clara", "juergen"],
  it: ["giulia", "giovanni"],
  pt: ["ines", "rafael"],
  nl: ["sanne", "daan"],
};

export interface Settings {
  language: Language | null;
  voices: Record<Language, string>;
  speed: number;
}

const KEY = "ezvoice.settings";

export const asLanguage = (code: unknown): Language | null => LANGUAGES.find((known) => known === code) ?? null;

export function readSettings(saved: string | null): Settings {
  let found: Partial<Settings> = {};
  try { found = (JSON.parse(saved ?? "{}") ?? {}) as Partial<Settings>; } catch {}
  const voices = Object.fromEntries(LANGUAGES.map((language) => {
    const names = VOICES[language];
    return [language, names.find((name) => name === found.voices?.[language]) ?? names[0]!];
  })) as Record<Language, string>;
  const speed = Number(found.speed);
  return { language: asLanguage(found.language), voices, speed: speed >= 0.5 && speed <= 2 ? speed : 1 };
}

export const loadSettings = (): Settings => readSettings(localStorage.getItem(KEY));

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
