# Architecture

EzVoice is a [Tauri 2](https://tauri.app) desktop app for Windows: a TypeScript interface in the system webview, a Rust back end that writes the MP3, and a speech engine in its own crate. The interface and the back end talk only through Tauri commands.

```mermaid
flowchart LR
  user([User]) --> ui
  subgraph webview["Webview"]
    ui["Interface<br/>src/*.ts"] --> books["src/pdf, src/epub<br/>text of PDFs and books"]
  end
  ui -- "Tauri commands" --> app
  subgraph rust["Rust back end (src-tauri/src)"]
    app["main.rs"] --> narrator
    app --> ocr["ocr.rs<br/>Windows text recognition"]
    mic["microphone.rs"] --> dictation["dictation.rs"] --> transcriber
    app --> translation["translation.rs"] --> translator
    app --> download["download.rs<br/>languages and models"]
    narrator -- "sound" --> stretch["stretch.rs<br/>speed"] --> mp3["mp3.rs<br/>LAME"]
  end
  subgraph engine["Speech engine (src-tauri/voice)"]
    narrator["narrator.rs"] --> words["language and spoken text"] --> model["engine.rs<br/>Pocket TTS"]
    transcriber["transcriber.rs<br/>Parakeet"]
    translator["translation/<br/>Hy-MT3"]
  end
  mp3 --> file[(MP3)]
  download -- "curl.exe" --> release[(GitHub release)]
```

## Interface (`src/`)

- Plain TypeScript (strict mode), no framework, bundled by Vite.
- `main.ts` joins the parts of the window. `editor.ts` (`Editor`) holds the one source: the text typed, dictated or read from a file, and the proposal of the back end for it. `maker.ts` (`Maker`) plays the preview, starts the MP3 and says where it goes. `panel.ts` (`Panel`) is the sidebar with the language, the voices, the speed and the folder.
- `dictation.ts` (`Dictation`) starts and stops the microphone, and gives the words to the editor. Each dictation has a number, so words that come late from a forgotten dictation are ignored.
- `translation.ts` (`Translation`) holds the Translate button, its menu and the switch between the original and the translation. The editor keeps both texts and gives the shown one to the preview and the MP3. A change in the original forgets the translation. `translate.ts` calls the back end.
- `player.ts` (`Player`) plays one preview at a time, while the back end still makes the sound. `jobs.ts` (`Jobs`) runs the jobs one after the other, and shows their progress and the two latest MP3 files. `settings.ts` keeps the choices of the sidebar in `localStorage`. `i18n.ts` holds every string in English and French.
- `downloads.ts` (`Downloads`) is the window that offers the languages, the dictation and the translation. It opens by itself when no language is ready. Downloads run one after the other, and go on when their window is closed.
- `book-text.ts` returns the text of a PDF or an EPUB. `epub/` opens the book and follows the order of its chapters.
- `pdf/` comes from EzReader. `reading-order.ts` puts the text of a page in the order of reading, without headers, page numbers and footnotes. `garbled-text.ts` finds a page whose text is noise: that page, and a scanned page, go through the text recognition of Windows (`live-text.ts`).

## Back end (`src-tauri/src/`)

- `main.rs` holds the Tauri commands. `propose` returns the extract of a text and its likely length. It reads only the start of the text to find the languages, so a whole book gets its answer at once. `preview` sends the sound of an extract to the window, as raw samples. A new preview stops the one before it. A preview can play while a job runs, because both share the loaded models.
- The window grows with the text size chosen in Windows, because the webview draws everything larger by the same factor.
- `make_mp3` runs a job. The MP3 goes in the chosen folder. Without one, it goes next to the source, or in `Music\EzVoice` for a text that is not in a file. `destination` gives that place before the job starts.
- `microphone.rs` reads the default microphone through WASAPI. Windows converts the sound to 16 kHz. In a development build, `EZVOICE_MICROPHONE` names a file of raw 16 kHz float samples to hear in place of the microphone.
- `dictation.rs` cuts the sound into pieces while a second thread writes them down. The model is loaded for the first dictation, and leaves the memory after five minutes without one.
- `translation.rs` translates a text passage by passage and sends each one to the window. A text of more than 3,000 characters is only translated at its start; its job translates the rest. A passage is never translated twice while the app is open. The model leaves the memory after five minutes without a translation.
- `stretch.rs` changes the speed and keeps the pitch. `mp3.rs` encodes the sound while it is made, into a `.mp3.part` file that gets its real name at the end. A stopped job leaves no file.
- `ocr.rs` calls the text recognition of Windows.
- `download.rs` gets the files of an offer in `downloads.json` with the `curl.exe` of Windows, and checks their SHA-256. A cut download goes on where it stopped. The files go in the `models` folder of the app data, which an update keeps. A model is looked for there first, then next to the app.
- In a development build, `EZVOICE_DOWNLOADS` names a folder that takes the place of the app data. Its own `downloads.json`, if it has one, replaces the list and hides the models next to the app.

## Tests of the running app (`e2e/`)

- `app.mjs` starts the real app with an empty profile and drives its window through the debugging port of the webview. A development build takes that port from `EZVOICE_BROWSER_ARGUMENTS`; a release build ignores it.
- `window.test.mjs` opens files, breaks files, and tries to leave the app. It needs no voices, so CI runs it.
- `downloads.test.mjs` starts without a voice, and downloads small files from a server that cuts the connection. CI runs it.
- `speech.test.mjs` needs the voices. It hears, makes and dictates at the same time, tries strange texts, and checks that the memory stays bounded.
- `translation.test.mjs` needs the voices and the translation model. It translates, stops, and makes the MP3 of a translated text.

## Speech engine (`src-tauri/voice/`)

- `narrator.rs` reads the lines one by one, with a pause between them. It keeps two languages in memory at most.
- `guess.rs` finds the language of each line. A line that is too short to tell takes the language of the whole text.
- The model only knows ordinary prose: a digit, a title in capitals or a symbol spoils the rest of the sentence. `chat.rs` removes the Markdown and writes each line the way it is said. `numbers.rs`, `units.rs`, `shorthand.rs`, `roman.rs` and `capitals.rs` hold the rules of French and English. `europe.rs` and `counting.rs` hold the rules of the other five languages.
- `transcriber.rs` turns sound into words with Parakeet, on ONNX Runtime. `dictation.rs` finds the pauses, skips silence and leaves out hesitations.
- `translation/` holds the translation. `passages.rs` cuts a text and keeps its structure away from the model. `translator.rs` asks for one passage, with the passage before as an earlier turn. `network.rs` runs Hy-MT3 from a GGUF file.
- `engine.rs` runs the model on the processor and sends the sound while it is made. `pack.rs` reads the pack.
- `bin/pack.rs` (`ezvoice-pack`) makes the pack from the originals. `npm run voices` downloads them first, with the files of the dictation, and the files of the translation with `-- --translation`.
