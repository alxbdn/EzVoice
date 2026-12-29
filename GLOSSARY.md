# EzVoice

The words EzVoice uses for what goes in, what comes out, and what speaks.

## Language

### Work

**Source**:
What the person gives to EzVoice: a file, or a text typed, pasted or dictated in the window. There is one at a time.
_Avoid_: Document, input

**Extract**:
The first sentences of a **Source**, 480 characters at most, which is about 30 seconds.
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
What the person says into the microphone, written as text where the cursor is. It becomes a part of the **Source**.
_Avoid_: Recording, voice message

**Piece**:
A part of a **Dictation**, cut in a pause, 30 seconds at most. The pieces are written one after the other while the person speaks.
_Avoid_: Chunk, segment

**Translation**:
The **Source** in another language, shown in its place. The preview and the MP3 use the one that is shown.
_Avoid_: Target text

**Passage**:
A part of a **Source** that is translated in one go: one or more sentences, 300 characters at most. The Markdown, the code and the line breaks between the passages stay as they are.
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

**Offer**:
What the person can add to EzVoice with a download: one language, the **Dictation** or the **Translation**.
_Avoid_: Component, module
