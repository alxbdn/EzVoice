# EzVoice

Turns a text, Markdown, PDF or EPUB file into an MP3, offline, with Pocket TTS voices.

- Omit code comments in every language; use clear names.
- Keep EzVoice local and offline.
- Write commits, branch names and docs in English. Sign commits with `git commit -s`.
- Every visible string has a French and an English text in `src/i18n.ts`.
- Follow the `ez-design` skill for any UI change.
- `src/pdf/` comes from EzReader. Change it there first, then copy it here.
- The weights in `src-tauri/voices/` are too large for git. `npm run voices` makes them again.
