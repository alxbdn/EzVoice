# Voice files are in Git, weights are not

The part of the Kyutai model that turns a recording into a voice is only given to people with a Hugging Face account who accept its terms. A build cannot make the voice files, so all fourteen are in Git (2 to 5 MB each). The weights come from public files, so `npm run voices` downloads them at a fixed revision, checks their SHA-256 and makes them again.

## Consequences

- Only add a recording that its speaker gave for this purpose, or that has a license that allows it. `src-tauri/voices/NOTICE.txt` names the source of each voice and must stay next to them.
- The voices have first names that are typical of their language, not the names of the people who recorded them.
