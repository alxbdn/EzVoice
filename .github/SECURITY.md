# Security policy

## Supported versions

Security fixes go into the `main` branch. Please update to it before you report a problem.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub instead: **[Report a vulnerability](https://github.com/alxbdn/EzVoice/security/advisories/new)** (Security tab, then *Report a vulnerability*). Only the maintainer sees it.

Include what you can:

- the EzVoice version or commit, and your version of Windows;
- the steps or the file that triggers the problem (a malformed PDF or EPUB is very welcome);
- what an attacker could do with it.

Details stay private until the fix is out. The advisory credits you unless you prefer otherwise.

## How EzVoice is checked

Every push, every pull request and every week, GitHub Actions runs:

- **SCA**: `npm audit` for the JavaScript dependencies and `cargo deny` (RustSec advisories, licenses, sources) for the Rust ones;
- **SAST**: CodeQL `security-extended` on the TypeScript, the Rust and the workflows;
- **DAST**: `npm run e2e` starts the real app, opens broken and huge files, sends commands that the window never sends, and tries to reach the network.

Dependabot proposes dependency updates every week, and third-party actions are pinned to a commit.

## Design

- EzVoice has no account and no telemetry. The content security policy of the window blocks every network address, and the window cannot open another page.
- The only downloads are the languages and the models that the person asks for. The window can only name an entry of the list inside the app. Each file comes over HTTPS, and it is used only when its SHA-256 is the one of the list.
- The window can only ask for files that end in `.txt`, `.md`, `.pdf` or `.epub`. The back end does not check where these files are. It refuses a text above 20 MB and a book above 500 MB.
- EzVoice writes new MP3 files only, and never replaces one. It opens only the MP3 files that it made since it started.
- `npm run voices` downloads the models at a fixed revision and refuses a file with the wrong SHA-256.
