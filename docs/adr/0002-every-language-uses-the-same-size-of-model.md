# Every language uses the model of the same size

Kyutai publishes one model of the same size for each of the seven languages. It also publishes larger models with 24 layers, and smaller ones for English only. EzVoice uses the first kind for every language, English included, with the weights in 8 bits.

## Consequences

- All languages share one model configuration (`src-tauri/voice/models/full.json`) and one code path.
- Each language needs about 130 MB on the disk.
- A voice file only works with the model it was made for. If a model changes, its two voices must be made again.
