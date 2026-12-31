export const LANGUAGES = ["fr", "en", "es", "de", "it", "pt", "nl"] as const;
export type Language = (typeof LANGUAGES)[number];

export const VOICES: Record<Language, readonly string[]> = {
  fr: ["victoire", "arthur"],
  en: ["violet", "oliver"],
  es: ["maria", "pablo"],
  de: ["heidi", "hans"],
  it: ["bianca", "mario"],
  pt: ["cristina", "joao"],
  nl: ["anneke", "kees"],
};

const WRITTEN: Record<string, string> = { joao: "João" };

const RENAMED: Record<string, string> = { alex: "arthur", loic: "arthur", brad: "oliver" };

export const voiceName = (voice: string): string => WRITTEN[voice] ?? voice[0]!.toUpperCase() + voice.slice(1);

export interface Settings {
  language: Language | null;
  voices: Record<Language, string>;
  speed: number;
  folder: string | null;
  folded: boolean;
}

const KEY = "ezvoice.settings";

export const asLanguage = (code: unknown): Language | null => LANGUAGES.find((known) => known === code) ?? null;

export function readSettings(saved: string | null): Settings {
  let found: Partial<Settings> = {};
  try { found = (JSON.parse(saved ?? "{}") ?? {}) as Partial<Settings>; } catch {}
  const voices = Object.fromEntries(LANGUAGES.map((language) => {
    const names = VOICES[language];
    const chosen = found.voices?.[language] ?? "";
    return [language, names.find((name) => name === (RENAMED[chosen] ?? chosen)) ?? names[0]!];
  })) as Record<Language, string>;
  const speed = Number(found.speed);
  const folder = typeof found.folder === "string" && found.folder ? found.folder : null;
  return { language: null, voices, speed: speed >= 0.5 && speed <= 2 ? speed : 1, folder, folded: found.folded === true };
}

export const loadSettings = (): Settings => readSettings(localStorage.getItem(KEY));

export function saveSettings(settings: Settings): void {
  const { language: _, ...kept } = settings;
  localStorage.setItem(KEY, JSON.stringify(kept));
}
