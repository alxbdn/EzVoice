# EzVoice

The words EzVoice uses for what goes in, what comes out, and what speaks.

## Language

### Work

**Source**:
What the person gives to EzVoice: a file, or a text typed or pasted in the window.
_Avoid_: Document, input

**Job**:
The work that turns one **Source** into one MP3. Jobs run one after the other.
_Avoid_: Task, conversion

**Line**:
A part of a **Source** that is spoken in one go and in one language: a paragraph, a title or a list entry.
_Avoid_: Sentence (a line can hold several)

**Spoken text**:
A **Line** written the way it is said, without digits, symbols and abbreviations. "1,5 s" becomes "un virgule cinq secondes".
_Avoid_: Normalized text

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
