# Texts are pasted, files are not opened

EzVoice could open `.txt`, `.md`, `.pdf` and `.epub` files. Only the text field stays: a person writes, pastes or dictates. This is a choice, not a missing feature.

EzVoice turns a text into sound, and [EzReader](https://github.com/alxbdn/EzReader) reads PDFs and books. Opening files needed PDF.js, about 1,500 lines of code, most of them copied from EzReader and kept in step by hand, the text recognition of Windows, and a content security policy that allowed WebAssembly and workers. Each file was also untrusted input.

## Consequences

- A person opens the PDF or the book in its reader, and copies the text. A scanned page needs a reader with text recognition.
- A text copied from a PDF keeps the headers, the page numbers and the cut lines of the page. EzVoice only joins a line that goes on with a small letter.
- An MP3 without a chosen folder always goes in `Music\EzVoice`, because there is no file to put it next to.
- The code is in the Git history, before this decision.
