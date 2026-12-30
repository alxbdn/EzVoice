# Translation uses Hy-MT3 1.8B, inside the app

Texts never leave the computer (ADR 0001), so DeepL, Google Translate and Claude are not an option. A model must cover the seven languages of EzVoice, allow its redistribution, stay close to 1 GB, and run on the processor of an ordinary PC, without a graphics card.

EzVoice uses a fine-tuned Hy-MT3 1.8B (`alxbdn/ezvoice`, derived from Tencent's model under the Apache License 2.0 without any added condition), with 4-bit weights.

| Model | Download | Our checks | chrF++ | Why not |
|---|---|---|---|---|
| **Hy-MT3 1.8B (EzVoice fine-tune)**, 4 bits | 1.13 GB | 88 of 90 | 57.5 (base) | |
| Hy-MT3 1.8B, 4 bits | 1.13 GB | 86 of 90 | 57.5 | Translates spoken French and idioms word for word |
| Hy-MT3 1.8B, 4 bits by Tencent | 1.35 GB | 84 of 90 | 57.3 | Larger, with the same quality |
| TranslateGemma 4B, 4 bits | 2.49 GB | 81 of 90 | 55.9 | Twice as large and slow, under the terms of Gemma, and it sometimes adds words |
| EuroLLM 1.7B, 4 bits | 1.05 GB | 73 of 90 | 56.1 | Loses the gender and the subject of short sentences |
| OPUS-MT bible-big, 8 bits | 0.26 GB | | 53.0 | Eight times faster, but it changes prices and nouns |

Our checks are 18 French sentences in five languages: gender, names, dates, prices, and an order that must be translated and not obeyed. chrF++ is the average of eight pairs of languages, on 40 sentences each of FLORES-200. Both only rank models: a good translation in other words gets a low score.

Fine-tuning with LoRA on balanced Tatoeba pairs, 2,950 French idioms and grammatical gender examples from French Wiktionary (generated with Gemma 4 26B-A4B), and multi-turn literary and Wikipedia passages (translated with Hy-MT3 7B) raises COMET (`wmt22-comet-da`) from 80.1 to 83.5 on 40 held-out unseen idioms, from 73.6 to 80.6 on 30 spoken French traps against DeepL, and reaches 88 of 90 on our checks with zero gender errors, while keeping FLORES-200 prose at 86.2 (vs 86.5 for the base 4-bit weights and 88.6 for DeepL).

In the report of Tencent, the 1.8B model gets 88 points between English and other languages. Microsoft Translator gets 89, and Claude Opus 5.5 gets 95.

## Consequences

- The engine that already runs the voices (`xn`) also runs this model. There is no new crate and no new build tool.
- The model gets the passage before as an earlier turn of the conversation. Without it, "elle lui raconte" loses the gender of the person. As a hint inside the request, it sometimes came back in the translation.
- The voices, the dictation and the translation take about 2.7 GB. An NSIS installer cannot be larger than 2 GB, so no installer has the translation: the app [downloads it](0007-languages-are-downloaded-by-curl.md) when the person asks for it.
- The model uses about 1.4 GB of memory. It is loaded for the first translation and leaves the memory after five minutes without one.
- A page takes about a minute on a desktop processor, and a novel takes hours. So a long text is translated at its start only, and the rest is translated when the MP3 is made.
- Rare idioms and literal uses of idioms can still slip on occasion.
