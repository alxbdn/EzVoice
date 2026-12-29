const FR = {
  dropTitle: "Déposez un .txt, .md, .pdf ou .epub",
  dropHint: "Le MP3 est créé tout de suite, à côté du fichier.",
  chooseFile: "Choisir un fichier…",
  writeText: "Écrire un texte…",
  textHint: "Collez ou écrivez votre texte ici.",
  cancel: "Annuler",
  makeMp3: "Créer le MP3",
  language: "Langue",
  automatic: "Automatique",
  voices: "Voix",
  voicesOf: "Voix pour : {language}",
  speed: "Vitesse",
  hear: "Écouter {name}",
  files: "Textes, PDF et EPUB",
  waiting: "En attente…",
  reading: "Lecture du fichier…",
  page: "Lecture des pages… {page} / {pages}",
  chapter: "Lecture des chapitres… {page} / {pages}",
  speaking: "Création du son… {percent} %",
  done: "{name} · {length}",
  stop: "Arrêter",
  listen: "Écouter",
  folder: "Afficher dans le dossier",
  again: "Refaire avec les réglages actuels",
  remove: "Retirer de la liste",
  "unknown-file": "Seuls les fichiers .txt, .md, .pdf et .epub peuvent être lus.",
  "cannot-read": "Impossible d'ouvrir ce fichier.",
  "cannot-write": "Impossible d'enregistrer le MP3 dans ce dossier.",
  "no-text": "Ce fichier ne contient pas de texte à lire.",
  "no-voices": "Il manque les voix. Réinstallez EzVoice.",
  "locked-pdf": "Ce PDF est protégé par un mot de passe.",
  "locked-book": "Ce livre est verrouillé par son vendeur, il ne peut pas être lu.",
  failed: "La création du MP3 a échoué : {err}",
};

export type Key = keyof typeof FR;

const EN: Record<Key, string> = {
  dropTitle: "Drop a .txt, .md, .pdf or .epub file",
  dropHint: "The MP3 is made right away, next to the file.",
  chooseFile: "Choose a file…",
  writeText: "Write a text…",
  textHint: "Paste or write your text here.",
  cancel: "Cancel",
  makeMp3: "Make the MP3",
  language: "Language",
  automatic: "Automatic",
  voices: "Voices",
  voicesOf: "Voices for {language}",
  speed: "Speed",
  hear: "Hear {name}",
  files: "Texts, PDFs and EPUBs",
  waiting: "Waiting…",
  reading: "Reading the file…",
  page: "Reading the pages… {page} / {pages}",
  chapter: "Reading the chapters… {page} / {pages}",
  speaking: "Making the sound… {percent} %",
  done: "{name} · {length}",
  stop: "Stop",
  listen: "Listen",
  folder: "Show in folder",
  again: "Make it again with the current settings",
  remove: "Remove from the list",
  "unknown-file": "Only .txt, .md, .pdf and .epub files can be read.",
  "cannot-read": "Couldn't open this file.",
  "cannot-write": "Couldn't save the MP3 in this folder.",
  "no-text": "This file has no text to read.",
  "no-voices": "The voices are missing. Install EzVoice again.",
  "locked-pdf": "This PDF is protected by a password.",
  "locked-book": "This book is locked by its seller, so it can't be read.",
  failed: "Couldn't make the MP3: {err}",
};

export const isFrench = navigator.language.toLowerCase().startsWith("fr");
const WORDS = isFrench ? FR : EN;

const NAMES = new Intl.DisplayNames([isFrench ? "fr" : "en"], { type: "language" });

export function languageName(code: string): string {
  const name = NAMES.of(code) ?? code;
  return name[0]!.toUpperCase() + name.slice(1);
}

export function t(key: Key, values: Record<string, string | number> = {}): string {
  return WORDS[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

export function errorText(error: unknown): string {
  const code = String((error as { message?: unknown })?.message ?? error);
  return code in FR ? t(code as Key) : t("failed", { err: code });
}
