<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="96" alt="EzVoice logo">

# EzVoice

**Turn a text, a PDF or a book into an MP3, on Windows.**

Write, dictate, paste or drop a text, hear it, then make the MP3. Fourteen voices in seven languages.<br>
Everything runs on your computer: no account, no subscription, no cloud, no telemetry.

[![Platform](https://img.shields.io/badge/platform-Windows-informational?style=flat-square)](#download)
[![License: MIT](https://img.shields.io/github/license/alxbdn/EzVoice?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/alxbdn/EzVoice/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/alxbdn/EzVoice/actions/workflows/ci.yml)
[![Security](https://img.shields.io/github/actions/workflow/status/alxbdn/EzVoice/security.yml?branch=main&style=flat-square&label=security%20scans)](https://github.com/alxbdn/EzVoice/actions/workflows/security.yml)

[Download](#download) · [Features](#features) · [Voices](#voices) · [Security](#security-and-privacy) · [Build](#build-from-source) · [Architecture](architecture.md) · [Contributing](.github/CONTRIBUTING.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/ezvoice-dark.png">
  <img src=".github/readme/ezvoice-light.png" alt="EzVoice: a text in a dashed frame with the buttons to hear it and to make its MP3, next to the choice of language, voices, speed and folder, and the latest MP3 files" width="560">
</picture>

</div>

---

## Download

Get the installer from the [latest release](https://github.com/alxbdn/EzVoice/releases/latest). It is about 1.4 GB, because the voices are inside. The app then takes about 1.7 GB, and works without the internet.

You need Windows 10 or 11 (64-bit) and a processor with AVX2, which most computers made since 2015 have. The installer is not signed, so Windows can show a warning: choose **More info**, then **Run anyway**.

---

## Features

- **Preview**: hear the start of your own text, 30 seconds at most, before you make the MP3
- **Dictation**: speak in one of the 25 languages that it knows, and the words are written for you, with their punctuation
- **Translation**, coming soon: the installer cannot hold its model yet, so its button only says so. If you build the app yourself, you can [add the model](#build-from-source)
- **Files**: `.txt`, `.md`, `.pdf` and DRM-free `.epub`. Drop one on the window or choose it. Its text opens in the window, where you can change it. You can also write or paste a text
- **Scanned PDFs**: the text recognition of Windows reads pages that are only pictures
- **Clean reading of PDFs**: the text is read in the order of the columns, without headers, page numbers and footnotes
- **Languages**: EzVoice finds the language of each part of the text, or you choose one
- **Numbers, dates, times, prices, units and Roman numerals** are read as words, with the rules of each language
- **Speed**: from 0.5× to 2×, at the same pitch
- **Name and folder**: EzVoice proposes a name that you can change. The MP3 goes next to its file, or in the folder that you choose
- **Your files stay as they are**: EzVoice never replaces a file. A second MP3 gets a number after its name

The interface is in English and French, with a light and a dark theme.

## Voices

| Language | Woman | Man |
|----------|-------|-----|
| French | Amélie | Alex |
| English | Ashley | Brad |
| Spanish | Carmen | Pablo |
| German | Heidi | Hans |
| Italian | Bianca | Mario |
| Portuguese | Maria | João |
| Dutch | Anneke | Kees |

The names are not the names of the people who recorded the voices. Do not use the voices to imitate a person or to mislead people.

---

## Security and privacy

- No account, no analytics, no telemetry, and no network connection except the downloads that you ask for: see the [privacy policy](.github/PRIVACY.md)
- The speech models run on your processor. No text and no sound is sent anywhere
- The window cannot reach the network, and it cannot open another page. It can only ask for `.txt`, `.md`, `.pdf` and `.epub` files, up to 20 MB for a text and 500 MB for a book

Every push, every pull request and every week, GitHub Actions checks the code:

| Check | Tool |
|-------|------|
| Known vulnerabilities in dependencies (SCA) | `npm audit`, `cargo deny` (RustSec advisories, licenses, sources) |
| Static analysis (SAST) | CodeQL `security-extended` on TypeScript, Rust and the workflows |
| Attacks on the running app (DAST) | `npm run e2e`: broken and huge files, refused commands, attempts to reach the network |
| Supply chain | Dependabot updates, third-party actions pinned to a commit |

To report a vulnerability privately, see [SECURITY.md](.github/SECURITY.md).

---

## Build from source

EzVoice is built with Rust, TypeScript and [Tauri 2](https://tauri.app). You need Windows 10 or 11 (64-bit), a processor with AVX2, Rust (stable), Node.js 22 or later, and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```powershell
npm install
npm run voices         # download the speech models, once
npm run tauri dev      # run in development
npm run installers     # build the light and the offline installer
```

`npm run voices` downloads about 2.2 GB from Hugging Face, checks each file, and makes the models of the voices smaller. The app then needs about 1.6 GB. To leave out a language, delete its folder in `src-tauri/voices/` before you build. To leave out the dictation, delete `encoder.onnx` in `src-tauri/dictation/`: the app then offers it as a download.

To add the translation, run `npm run voices -- --translation`: it downloads 1.1 GB more. An installer cannot be larger than 2 GB, so remove `weights.gguf` from `src-tauri/translation/` before you build the offline one.

`npm run downloads` writes `src-tauri/downloads.json`, the list of the files that the app can download, and puts those files in `src-tauri/target/downloads/`, ready for a release. It needs the voices, the dictation and the translation.

The interface lives in `src/`, the app in `src-tauri/`, and the speech engine in `src-tauri/voice/`. Before you open a pull request, run the checks that CI runs: [CONTRIBUTING.md](.github/CONTRIBUTING.md) lists them.

Bug reports and ideas are welcome in the [issues](https://github.com/alxbdn/EzVoice/issues). See [architecture.md](architecture.md) for how the code is organized, [GLOSSARY.md](GLOSSARY.md) for the words it uses, [docs/adr](docs/adr) for why things are the way they are, and the [code of conduct](.github/CODE_OF_CONDUCT.md).

---

## Support

EzVoice is free. If it saves you time, you can [buy me a coffee](https://www.buymeacoffee.com/alxbdn).

## Credits and license

The speech models are [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) by Kyutai, under CC BY 4.0. The voices come from the Unmute Voice Donation Project, the CML-TTS Dataset and Kyutai: [NOTICE.txt](src-tauri/voices/NOTICE.txt) lists the source of each one. The dictation is [Parakeet Ultra](https://huggingface.co/moondream/parakeet-ultra) by Moondream, made from Parakeet TDT 0.6B v3 by NVIDIA, under CC BY 4.0: see its [NOTICE.txt](src-tauri/dictation/NOTICE.txt). The translation is [Hy-MT3-1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B) by Tencent, under the Apache License 2.0: see its [NOTICE.txt](src-tauri/translation/NOTICE.txt). The MP3 files are made with [LAME](https://lame.sourceforge.io/) (LGPL).

The PDF and EPUB reading comes from [EzReader](https://github.com/alxbdn/EzReader), a PDF reader and editor that started as a fork of [PDF Rider](https://github.com/pleymor/pdf-rider) by pleymor. PDF rendering uses [PDF.js](https://mozilla.github.io/pdf.js/) by Mozilla.

EzVoice is released under the [MIT license](LICENSE).
