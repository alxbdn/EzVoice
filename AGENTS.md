# EzVoice

Turns a typed, pasted or dictated text into an MP3, offline, with Pocket TTS voices.

## Code

- Omit code comments in every language; use clear names, and put rationale in PR descriptions or `docs/`. Keep only tool-required directives and pinned action labels (`@<sha> # v1.2.3`).
- Keep EzVoice local and offline. Only three things touch the network: `npm run voices`, `npm run models`, and the downloads of languages and models that the person asks for (`download.rs`). They never send anything about the person or the text.
- `src-tauri/downloads.json` lists the files that the app can download. When a weight or a voice changes, change `RELEASE` in `scripts/downloads.mjs` and run `npm run downloads`. Never replace a file of a published release: installed apps check its SHA-256.
- Every visible string has a French and an English text in `src/i18n.ts`.
- The weights in `src-tauri/voices/` are too large for git, the voices are not. `npm run voices` downloads the Kyutai models and makes the weights again.
- Every language uses the full model (`src-tauri/voice/models/full.json`). The voice of a language is ready only when its folder has every file.

## UI

- Follow the `ez-design` skill for any UI change.
- Before you code a UI change, show Alex mockups of it in light and dark, every time.
- Attach before/after screenshots, light and dark, to every PR that changes the UI.

## Workflow

- Write commits, PR titles, PR descriptions, branch names and docs in English.
- Never commit or push credentials (tokens, passwords, private keys, `.env` files) or personal data (a private email address, a phone number, a postal address). This repository is public. The rule covers files, commit and squash messages, tags, PRs, issues, comments, logs and screenshots.
- Before each commit, push and merge, read the diff and the message for them. Take the `Signed-off-by` address from `git config user.email`, never from your context, and make sure that it is a GitHub noreply address.
- If a secret or a personal address gets out, tell Alex at once. A new commit does not remove it from the history, and an exposed credential must be revoked.
- Branch from `origin/main`, include an automated regression test, and open one focused PR per change.
- Never put Claude session links or `Claude-Session:` lines in commits, PRs, issues or comments.
- Sign commits with `git commit -s` and end each commit message with the trailer of the agent that wrote it. The email picks the avatar on GitHub; the name can be your short model name:
  - Claude: `Co-Authored-By: Claude <noreply@anthropic.com>`.
  - Codex or GPT: `Co-Authored-By: Codex <noreply@openai.com>`.
  - Antigravity or Gemini: add no trailer, and name the agent in the PR body.
- Keep these trailers in the squash commit message when you merge.
- Do not run tests, linters or builds on Alex's computer when GitHub Actions runs them. Push the branch, open the PR, and read the checks there. The local checks in `.github/CONTRIBUTING.md` are for other contributors. Run locally, once, only what CI cannot do: the tests that need the voices, the dictation or the translation.
- Never build the installers on Alex's computer. The `Release` workflow (`.github/workflows/release.yml`) makes and checks the four files of a version: run it by hand on a branch to try them, or push the tag `vX.Y.Z` to get a draft release. Push that tag only with Alex's go-ahead.
- Merge your own PR once every check is green and it has no conflicts. Never skip or disable a test to get green.
- Delete a branch (local and remote) once its PR merges.
- Never publish a release without Alex's go-ahead.
- This repository uses SHA-256 object names. A clone needs Git 2.29 or later, and an older SHA-1 clone cannot push to it.

## References

- **Names**: use the words of `GLOSSARY.md`.
- **Why things are the way they are**: read `docs/adr/` before you change a decision, and add an ADR when a choice is hard to reverse, surprising and a real trade-off.
- **Modules**: read `architecture.md`.
