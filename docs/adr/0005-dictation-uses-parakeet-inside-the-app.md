# Dictation uses Parakeet Ultra, inside the app

Texts never leave the computer (ADR 0001), and neither does a voice. The speech recognition of Windows is not an option: it needs a language pack for each language, and its good mode is online. So a model comes with the app.

EzVoice uses Parakeet Ultra: Parakeet TDT 0.6B v3 by NVIDIA, with more training by Moondream. It knows the seven languages of EzVoice, finds the language itself, writes the punctuation, and runs on a processor about ten times faster than speech.

| Model | Errors in French | Why not |
|---|---|---|
| **Parakeet Ultra**, 8 bits | 3.7 % (FLEURS, by the author of the ONNX files) | |
| Parakeet TDT 0.6B v3 | 5.4 % (Open ASR Leaderboard) | Ultra has the same size and fewer errors: 9.6 % against 11.6 % on average in 25 languages (FLEURS, by Moondream) |
| Canary 1B v2 | 4.8 % (Open ASR Leaderboard) | Larger, and the person must choose the language first |
| Whisper large v3 turbo | 6.7 to 8 % | Larger, slower on a processor, and it invents text in silence |

The numbers come from different tests, so only compare numbers of the same test.

## Consequences

- The app needs about 650 MB more, 1.6 GB in all. An NSIS installer cannot be larger than 2 GB, so another large model cannot come with it.
- The microphone button is hidden when a file of the model is missing.
- The model runs on ONNX Runtime (crate `ort`), which the build downloads. EzReader uses it too.
- The model uses about 900 MB of memory, so it is only loaded for a dictation and leaves the memory after five minutes.
