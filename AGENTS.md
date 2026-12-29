# EzVoice

Turns a text, Markdown, PDF or EPUB file into an MP3, offline, with Pocket TTS voices.

- Omit code comments in every language; use clear names.
- Keep EzVoice local and offline.
- Write commits, branch names and docs in English. Sign commits with `git commit -s`.
- Every visible string has a French and an English text in `src/i18n.ts`.
- Follow the `ez-design` skill for any UI change.
- `src/pdf/` comes from EzReader. Change it there first, then copy it here.
- `src/epub/epub-zip.ts` also comes from EzReader.
- The weights in `src-tauri/voices/` are too large for git. `ezvoice-pack <originals> <originals/recorded> <src-tauri/voices>` makes them from the Kyutai models, with one folder per language.
- Every language uses the full model (`src-tauri/voice/models/full.json`). The voice of a language is ready only when its folder has every file.
