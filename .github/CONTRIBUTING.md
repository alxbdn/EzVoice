# Contributing to EzVoice

Thanks for your interest! Bug reports, ideas and pull requests are all welcome.

## Report a bug or suggest an idea

Open an [issue](https://github.com/alxbdn/EzVoice/issues). For a word that is read wrongly, copy the sentence and say which language and voice you used. A sample file helps a lot.

For a **security problem**, do not open an issue: follow [SECURITY.md](SECURITY.md).

## Set up

You need Windows, Rust (stable), Node.js 22 or later, and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) (the Visual Studio C++ Build Tools).

```powershell
npm install
npm run voices
npm run tauri dev
```

The tests do not need the voices. One test needs the translation model, and passes without a check when it is missing. After a change in the translation, run it:

```powershell
npm run voices -- --translation
cd src-tauri/voice
cargo test --release --test translation
```

## Send a pull request

1. Fork the repository and create a branch from `main`.
2. Keep the change focused: one fix or one feature per pull request.
3. **Add a test for new behavior and for every bug fix.** Frontend tests sit in `src/__tests__/` (Vitest), Rust tests next to the code.
4. Run the checks that CI runs, and fix every warning:

   ```powershell
   npm run build          # type-check and build
   npm test               # frontend tests
   npm run e2e:build      # the app with its own page
   npm run e2e            # end-to-end and attack tests
   cd src-tauri           # then the same three commands in src-tauri/voice
   cargo fmt --check
   cargo clippy --all-targets -- -D warnings
   cargo test
   ```

   With the voices on your computer, also run `npm run e2e:speech`. It makes MP3 files, dictates and measures the memory in about one minute. CI cannot run it, because the voices are too large. With the translation model, `npm run e2e:translation` does the same for the translation.

5. Sign off every commit (`git commit -s`), see [Developer Certificate of Origin](#developer-certificate-of-origin).
6. Open the pull request with a short description of what changes for the user, screenshots for anything visible, and the sentence before and after for a change in how a text is read.

A pull request is merged once the tests and the security checks pass.

## Style

- **Rust**: `rustfmt` and Clippy, with every warning as an error. **TypeScript**: `strict` mode, two-space indent, double quotes, semicolons.
- Keep functions small and named after what they do for the user. Use the words of [GLOSSARY.md](../GLOSSARY.md).
- The interface follows the sober design of [EzReader](https://github.com/alxbdn/EzReader): no decoration that does not help the user.
- Add each new string in English and French in `src/i18n.ts`.
- No telemetry and no network calls: EzVoice works entirely offline.

## Add a voice

Only propose a recording that its speaker gave for this purpose, or that has a license that allows it. Never propose the voice of a person who did not agree. Add its source to `src-tauri/voices/NOTICE.txt`.

## Developer Certificate of Origin

By signing off a commit (`Signed-off-by: Your Name <email>`, added by `git commit -s`), you certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/): you wrote the change, or have the right to submit it under the project's license.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](../LICENSE).
