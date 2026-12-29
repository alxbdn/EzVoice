# EzVoice

The words EzVoice uses for what goes in, what comes out, and what speaks.

## Language

### Work

**Source**:
What the person gives to EzVoice: a file, or a text typed or pasted in the window.
_Avoid_: Document, input

**Message**:
A **Source** in the conversation, with the answer of EzVoice under it: the **Voices** to hear, and the MP3 files made from it.
_Avoid_: Card, chat bubble

**Extract**:
The first sentences of a **Source** in one language, 300 characters at most. A **Source** in two languages has two extracts.
_Avoid_: Sample, excerpt

**Preview**:
The sound of an **Extract**, played in the window. It is not saved.
_Avoid_: Sample, demo

**Job**:
The work that turns one **Source** into one MP3. Jobs run one after the other.
_Avoid_: Task, conversion

**Line**:
A part of a **Source** that is spoken in one go and in one language: a paragraph, a title or a list entry.
_Avoid_: Sentence (a line can hold several)

**Spoken text**:
A **Line** written the way it is said, without digits, symbols and abbreviations. "1,5 s" becomes "un virgule cinq secondes".
_Avoid_: Normalized text

**Dictation**:
What the person says into the microphone, written as text in the field. It becomes a **Source** when it is sent.
_Avoid_: Recording, voice message

**Piece**:
A part of a **Dictation**, cut in a pause, 30 seconds at most. The pieces are written one after the other while the person speaks.
_Avoid_: Chunk, segment

### Speech

**Voice**:
A recorded way of speaking, stored in a `.voice` file. It belongs to one language and has a first name.
_Avoid_: Speaker (that is the loaded model), narrator (that is the code that reads the lines)

**Weights**:
The numbers of the speech model of a language, stored in 8 bits.
_Avoid_: Model (that is the weights and their configuration)

**Originals**:
The files of Kyutai as they were downloaded. The **Weights** are made from them.

**Pack**:
The folder with the **Weights**, the tokenizer and the two **Voices** of each language. A language is ready when all its files are there.
_Avoid_: Assets, resources
