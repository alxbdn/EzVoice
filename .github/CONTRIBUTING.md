# Contributing to EzVoice

Thanks for your interest! Bug reports, ideas and pull requests are all welcome.

## Report a bug or suggest an idea

Open an [issue](https://github.com/alxbdn/EzVoice/issues). For a word that is read wrongly, copy the sentence and say which language and voice you used.

For a **security problem**, do not open an issue: follow [SECURITY.md](SECURITY.md).

## Set up

You need Windows 10 or 11 (64-bit), a processor with AVX2, Rust (stable), Node.js 22 or later, and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) (the Visual Studio C++ Build Tools).

```powershell
npm install
npm run voices         # download the speech models, once
npm run tauri dev      # run in development
npm run installers     # build the light and the offline installer
```

`npm run voices` downloads about 2.2 GB from Hugging Face, checks each file, and makes the models of the voices smaller. The app then needs about 1.6 GB.

`npm run models` is faster: it gets the ready-made files of `src-tauri/downloads.json` from the GitHub release, and checks each SHA-256. Name the folders that you want: `voices`, `dictation`, `translation`.

- To leave out a language, delete its folder in `src-tauri/voices/` before you build.
- To leave out the dictation, delete `encoder.onnx` in `src-tauri/dictation/`. The app then offers it as a download.
- To add the translation, run `npm run voices -- --translation`. It downloads 1.1 GB more. An installer cannot be larger than 2 GB, so delete `weights.gguf` in `src-tauri/translation/` before you build the offline one.

`npm run downloads` writes `src-tauri/downloads.json`, the list of the files that the app can download. It puts those files in `src-tauri/target/downloads/`, ready for a release. It needs the voices, the dictation and the translation.

You do not need to build the installers: the `Release` workflow makes them on GitHub.

- **To try a branch**: in the **Actions** tab, open **Release**, choose **Run workflow** and the branch. The files are kept 7 days as artifacts of the run. No release changes.
- **To prepare a version**: change the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`, and merge. Then push the tag `vX.Y.Z`. The workflow puts the two installers and the two portable files in a draft release. A maintainer writes its notes and publishes it.

The workflow installs or extracts each package, compares its files to `downloads.json`, and asks the app which models it sees.

The interface is in `src/`, the app is in `src-tauri/`, and the speech engine is in `src-tauri/voice/`. Read [architecture.md](../architecture.md) for the parts of the code, [GLOSSARY.md](../GLOSSARY.md) for its words, and [docs/adr](../docs/adr) for the reasons of the decisions. The [code of conduct](CODE_OF_CONDUCT.md) applies to all contributions.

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
- The interface is sober: no decoration that does not help the user.
- Add each new string in English and French in `src/i18n.ts`.
- No telemetry and no network calls: EzVoice works entirely offline.

## Add a voice

Only propose a recording that its speaker gave for this purpose, or that has a license that allows it. Never propose the voice of a person who did not agree. Add its source to `src-tauri/voices/NOTICE.txt`.

## Developer Certificate of Origin

By signing off a commit (`Signed-off-by: Your Name <email>`, added by `git commit -s`), you certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/): you wrote the change, or have the right to submit it under the project's license.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](../LICENSE).
