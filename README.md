<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="88" alt="EzVoice logo">

# EzVoice

**Speak or write a text, and EzVoice reads it aloud.**<br>
It operates on your computer. No account, no cloud, no telemetry.

<a href="https://www.buymeacoffee.com/alxbdn"><img src=".github/readme/coffee.svg" width="56" alt="Buy me a coffee"></a>&emsp;&emsp;
<a href="#install"><img src=".github/readme/windows.svg" width="56" alt="Install on Windows"></a>&nbsp;&nbsp;
<a href="#install"><img src=".github/readme/macos.svg" width="56" alt="Install on macOS"></a>&nbsp;&nbsp;
<a href="#install"><img src=".github/readme/linux.svg" width="56" alt="Install on Linux"></a>

<br>

<img src=".github/readme/banner.svg" width="860" alt="Turn text into speech. EzVoice reads the lines of a text and makes the sound.">

</div>

## From text to natural speech

<p align="center">
<img src=".github/readme/card-dictation.svg" width="410" alt="Step 1. Speak or write."
><img src=".github/readme/card-translate.svg" width="410" alt="Step 2. Translate it locally."
><img src=".github/readme/card-voices.svg" width="410" alt="Step 3. Choose a voice."
><img src=".github/readme/card-mp3.svg" width="410" alt="Step 4. Make the MP3.">
</p>

- **14 voices.** French, English, Spanish, German, Italian, Portuguese and Dutch.
- **Side-by-side translation.** Translate locally into the right panel while keeping the original on the left, then choose which language to turn into audio.
- **Preview.** Hear the start before you make the file.

## Install

EzVoice is available on Windows, macOS and Linux. Get it from the [latest release](https://github.com/alxbdn/EzVoice/releases/latest).

## Privacy and security

- EzVoice does not send your texts or the sound of your voice to a server.
- The speech, the dictation and the translation operate on your computer.
- GitHub Actions examines the code after every change and every week.

[Privacy policy](.github/PRIVACY.md) · [Security policy](.github/SECURITY.md) · [Security scans](https://github.com/alxbdn/EzVoice/actions/workflows/security.yml)

## Contribute

To build EzVoice or send a change, read the [contributing guide](.github/CONTRIBUTING.md) and the [architecture](architecture.md). To report a problem, open an [issue](https://github.com/alxbdn/EzVoice/issues).

EzVoice is free. If it saves you time, you can [buy me a coffee](https://www.buymeacoffee.com/alxbdn).

## Credits

| Part | Source | License |
|------|--------|---------|
| Speech | [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) by Kyutai | CC BY 4.0 |
| Voices | Unmute Voice Donation Project, Open Home Foundation, CML-TTS Dataset, Kyutai and speakers who gave a recording: [source of each voice](src-tauri/voices/NOTICE.txt) | CC0, CC BY 4.0, or given for EzVoice |
| Dictation | [Parakeet Ultra](https://huggingface.co/moondream/parakeet-ultra) by Moondream, made from Parakeet TDT 0.6B v3 by NVIDIA: [notice](src-tauri/dictation/NOTICE.txt) | CC BY 4.0 |
| Translation | [Hy-MT3-1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B) by Tencent, with more training for EzVoice: [notice](src-tauri/translation/NOTICE.txt) | Apache 2.0 |
| MP3 files | [LAME](https://lame.sourceforge.io/) | LGPL |

[MIT license](LICENSE)
