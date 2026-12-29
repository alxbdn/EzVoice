const FR = {
  inviteTitle: "Que voulez-vous écouter ?",
  inviteHint: "Écrivez, dictez ou collez un texte, ou déposez un .txt, .md, .pdf ou .epub. Vous l'écoutez avant de créer le MP3.",
  chooseFile: "Choisir un fichier…",
  textHint: "Écrivez ou collez votre texte",
  send: "Envoyer (Entrée)",
  edit: "Reprendre ce texte",
  dictate: "Dicter (Ctrl+D)",
  stopDictation: "Terminer la dictée (Ctrl+D)",
  listening: "Je vous écoute… {time}",
  writing: "Transcription…",
  makeMp3: "Créer le MP3",
  makeAll: "Créer les {count} MP3",
  language: "Langue",
  automatic: "Automatique",
  voices: "Voix",
  latest: "Derniers MP3",
  voicesOf: "Voix pour : {language}",
  speed: "Vitesse",
  hear: "Écouter {name}",
  hearText: "Écouter ce texte avec {name}",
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
  again: "Réessayer",
  remove: "Retirer",
  "unknown-file": "Seuls les fichiers .txt, .md, .pdf et .epub peuvent être lus.",
  "cannot-read": "Impossible d'ouvrir ce fichier.",
  "cannot-write": "Impossible d'enregistrer le MP3 dans ce dossier.",
  "no-text": "Ce fichier ne contient pas de texte à lire.",
  "no-microphone": "Aucun micro trouvé. Branchez un micro et réessayez.",
  "microphone-denied": "Windows bloque le micro. Autorisez-le dans Paramètres › Confidentialité › Microphone.",
  "no-voices": "Il manque les voix. Réinstallez EzVoice.",
  "locked-pdf": "Ce PDF est protégé par un mot de passe.",
  "locked-book": "Ce livre est verrouillé par son vendeur, il ne peut pas être lu.",
  failed: "La création du MP3 a échoué : {err}",
};

export type Key = keyof typeof FR;

const EN: Record<Key, string> = {
  inviteTitle: "What do you want to hear?",
  inviteHint: "Write, dictate or paste a text, or drop a .txt, .md, .pdf or .epub file. You hear it before you make the MP3.",
  chooseFile: "Choose a file…",
  textHint: "Write or paste your text",
  send: "Send (Enter)",
  edit: "Use this text again",
  dictate: "Dictate (Ctrl+D)",
  stopDictation: "Finish the dictation (Ctrl+D)",
  listening: "Listening… {time}",
  writing: "Writing it down…",
  makeMp3: "Make the MP3",
  makeAll: "Make the {count} MP3 files",
  language: "Language",
  automatic: "Automatic",
  voices: "Voices",
  latest: "Latest MP3 files",
  voicesOf: "Voices for {language}",
  speed: "Speed",
  hear: "Hear {name}",
  hearText: "Hear this text with {name}",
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
  again: "Try again",
  remove: "Remove",
  "unknown-file": "Only .txt, .md, .pdf and .epub files can be read.",
  "cannot-read": "Couldn't open this file.",
  "cannot-write": "Couldn't save the MP3 in this folder.",
  "no-text": "This file has no text to read.",
  "no-microphone": "No microphone found. Connect one and try again.",
  "microphone-denied": "Windows blocks the microphone. Allow it in Settings › Privacy › Microphone.",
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
