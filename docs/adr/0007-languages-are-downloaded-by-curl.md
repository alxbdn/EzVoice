# Languages are downloaded by the curl of Windows

The installer was 1.4 GB, because it had seven languages and the dictation, and most people need one or two languages. It also had no room for the translation. So the main installer has no model: the person chooses the languages at the first start, and the app downloads them from a GitHub release. A second installer keeps the voices and the dictation inside, for a computer without the internet.

The app has no network code. It starts `curl.exe`, which is part of Windows since 2018, with an address from a fixed list, and reads what it receives.

| Choice | Why not |
|---|---|
| An HTTP library in the app | Adds network code, a TLS library and their updates to a program that reads private texts |
| The installer downloads the languages | To add a language later, the person must start the installer again |
| The Background Intelligent Transfer Service of Windows | A download can go on after the app is closed, and the app must call a Windows service through COM |

## Consequences

- The app checks the SHA-256 of each file before it uses it, so a changed or damaged file is refused.
- curl writes to a pipe. When the app closes, the pipe closes, and so does curl. The next start goes on from the `.part` file.
- The list and the files must agree. The files of a published release never change: a new version of a file goes in a new release.
- The models stay in the app data, so an update of the app keeps them. The uninstaller removes them only when the person asks to delete the app data.
- curl does not use the proxy set in Windows, only the one in the `HTTPS_PROXY` variable. Behind such a proxy, the offline installer is the way.
