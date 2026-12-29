const FR = {
  inviteTitle: "Déposez un .txt, .md, .pdf ou .epub",
  chooseFile: "Choisir un fichier…",
  textHint: "Écrivez ou collez votre texte",
  dictate: "Dicter (Ctrl+D)",
  stopDictation: "Terminer la dictée (Ctrl+D)",
  listening: "Je vous écoute… {time}",
  writing: "Transcription…",
  makeMp3: "Créer le MP3",
  preview: "Aperçu",
  previewHint: "Écouter le début, 30 secondes au plus",
  translate: "Traduire",
  translateSoon: "Traduire : bientôt disponible",
  stopPreview: "Arrêter l'aperçu",
  name: "Nom du MP3",
  length: "Durée estimée : {length}",
  outputFolder: "Dossier des MP3",
  automaticFolder: "À côté du fichier, ou dans Musique › EzVoice pour un texte",
  forgetFolder: "Revenir au dossier automatique",
  hideSettings: "Masquer les réglages",
  showSettings: "Afficher les réglages",
  language: "Langue",
  automatic: "Automatique",
  voices: "Voix",
  latest: "Derniers MP3",
  voicesOf: "Voix pour : {language}",
  speed: "Vitesse",
  hear: "Écouter {name}",
  files: "Textes, PDF et EPUB",
  waiting: "En attente…",
  closeFile: "Fermer ce fichier",
  oneFile: "Un seul fichier à la fois : le premier est ouvert.",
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
  "too-large": "Ce fichier est trop gros pour EzVoice.",
  "cannot-write": "Impossible d'enregistrer le MP3 dans ce dossier.",
  "no-folder": "Le dossier des MP3 n'existe plus. Choisissez-en un autre.",
  "no-text": "Il n'y a pas de texte à lire.",
  "no-microphone": "Aucun micro trouvé. Branchez un micro et réessayez.",
  "microphone-denied": "Windows bloque le micro. Autorisez-le dans Paramètres › Confidentialité › Microphone.",
  "no-voices": "Il manque les voix. Réinstallez EzVoice.",
  "locked-pdf": "Ce PDF est protégé par un mot de passe.",
  "locked-book": "Ce livre est verrouillé par son vendeur, il ne peut pas être lu.",
  failed: "La création du MP3 a échoué : {err}",
};

export type Key = keyof typeof FR;

const EN: Record<Key, string> = {
  inviteTitle: "Drop a .txt, .md, .pdf or .epub file",
  chooseFile: "Choose a file…",
  textHint: "Write or paste your text",
  dictate: "Dictate (Ctrl+D)",
  stopDictation: "Finish the dictation (Ctrl+D)",
  listening: "Listening… {time}",
  writing: "Writing it down…",
  makeMp3: "Make the MP3",
  preview: "Preview",
  previewHint: "Hear the start, 30 seconds at most",
  translate: "Translate",
  translateSoon: "Translate: coming soon",
  stopPreview: "Stop the preview",
  name: "MP3 name",
  length: "Estimated length: {length}",
  outputFolder: "MP3 folder",
  automaticFolder: "Next to the file, or in Music › EzVoice for a text",
  forgetFolder: "Go back to the automatic folder",
  hideSettings: "Hide the settings",
  showSettings: "Show the settings",
  language: "Language",
  automatic: "Automatic",
  voices: "Voices",
  latest: "Latest MP3 files",
  voicesOf: "Voices for {language}",
  speed: "Speed",
  hear: "Hear {name}",
  files: "Texts, PDFs and EPUBs",
  waiting: "Waiting…",
  closeFile: "Close this file",
  oneFile: "One file at a time: the first one is open.",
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
  "too-large": "This file is too large for EzVoice.",
  "cannot-write": "Couldn't save the MP3 in this folder.",
  "no-folder": "The MP3 folder is gone. Choose another one.",
  "no-text": "There is no text to read.",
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
