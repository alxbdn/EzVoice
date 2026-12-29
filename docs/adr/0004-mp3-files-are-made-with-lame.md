# MP3 files are made with LAME, inside the app

The first version called `ffmpeg.exe`, which the user had to install. LAME is now compiled into the app, so EzVoice works on a computer with nothing installed.

LAME is under the LGPL, while EzVoice is under the MIT license. `src-tauri/deny.toml` allows the LGPL for the two LAME packages only. The source of EzVoice is public, so anyone can build the app again with another version of LAME, as the LGPL asks.
