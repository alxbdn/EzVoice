const FR = {
  dropTitle: "Déposez un fichier .txt, .md ou .pdf",
  dropHint: "Le MP3 est créé tout de suite, à côté du fichier.",
  chooseFile: "Choisir un fichier…",
  writeText: "Écrire un texte…",
  textHint: "Collez ou écrivez votre texte ici.",
  cancel: "Annuler",
  makeMp3: "Créer le MP3",
  french: "Français",
  english: "Anglais",
  speed: "Vitesse",
  hear: "Écouter {name}",
  files: "Textes et PDF",
  waiting: "En attente…",
  reading: "Lecture du fichier…",
  page: "Lecture des pages… {page} / {pages}",
  speaking: "Création du son… {percent} %",
  done: "{name} · {length}",
  stop: "Arrêter",
  listen: "Écouter",
  folder: "Afficher dans le dossier",
  again: "Refaire avec les réglages actuels",
  remove: "Retirer de la liste",
  "unknown-file": "Seuls les fichiers .txt, .md et .pdf peuvent être lus.",
  "cannot-read": "Impossible d'ouvrir ce fichier.",
  "cannot-write": "Impossible d'enregistrer le MP3 dans ce dossier.",
  "no-text": "Ce fichier ne contient pas de texte à lire.",
  "no-ffmpeg": "Il manque ffmpeg pour créer le MP3.",
  "no-voices": "Il manque les voix. Réinstallez EzVoice.",
  "locked-pdf": "Ce PDF est protégé par un mot de passe.",
  failed: "La création du MP3 a échoué : {err}",
};

export type Key = keyof typeof FR;

const EN: Record<Key, string> = {
  dropTitle: "Drop a .txt, .md or .pdf file",
  dropHint: "The MP3 is made right away, next to the file.",
  chooseFile: "Choose a file…",
  writeText: "Write a text…",
  textHint: "Paste or write your text here.",
  cancel: "Cancel",
  makeMp3: "Make the MP3",
  french: "French",
  english: "English",
  speed: "Speed",
  hear: "Hear {name}",
  files: "Texts and PDFs",
  waiting: "Waiting…",
  reading: "Reading the file…",
  page: "Reading the pages… {page} / {pages}",
  speaking: "Making the sound… {percent} %",
  done: "{name} · {length}",
  stop: "Stop",
  listen: "Listen",
  folder: "Show in folder",
  again: "Make it again with the current settings",
  remove: "Remove from the list",
  "unknown-file": "Only .txt, .md and .pdf files can be read.",
  "cannot-read": "Couldn't open this file.",
  "cannot-write": "Couldn't save the MP3 in this folder.",
  "no-text": "This file has no text to read.",
  "no-ffmpeg": "ffmpeg is missing, so the MP3 can't be made.",
  "no-voices": "The voices are missing. Install EzVoice again.",
  "locked-pdf": "This PDF is protected by a password.",
  failed: "Couldn't make the MP3: {err}",
};

export const isFrench = navigator.language.toLowerCase().startsWith("fr");
const WORDS = isFrench ? FR : EN;

export function t(key: Key, values: Record<string, string | number> = {}): string {
  return WORDS[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

export function errorText(error: unknown): string {
  const code = String((error as { message?: unknown })?.message ?? error);
  return code in FR ? t(code as Key) : t("failed", { err: code });
}
