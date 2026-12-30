# Dub Night Live Editor

English | [繁體中文](README.zh-TW.md)

A project editor for the Steam game [Dub Night Live](https://store.steampowered.com/app/5099290/). It reads and writes the projects the game keeps on your computer, so you can arrange characters and lines on a timeline instead of adjusting them one by one in the game.

Website: <https://dnl.rytlebsk.dev>

This is an unofficial tool made by a player. It is not affiliated with the game's developers.

If you run into a problem or have a suggestion, [let us know here](../../issues/new/choose).

The interface is available in English, Japanese, Korean, Simplified Chinese and Traditional Chinese.

## Download

1. Go to [Releases](../../releases/latest) and download the latest `dub-night-live-editor-…-win-x64.zip`.
2. Extract the whole folder.
3. Double-click `Dub Night Live Editor.exe`.

You need Windows 10 or 11 (64-bit). There's nothing else to install. The window uses the system's WebView2, which is included in Windows 11 and usually in Windows 10 too.

When updating from an older version, put the new exe in your existing folder to keep using your earlier backups.

The program isn't digitally signed, so Windows may show a security warning the first time you open it. If that worries you, you can run the editor from source as described below.

## How to use it

1. In the game's MAKE screen, create a project, drag in a video and trim it. The editor can't create new projects.
2. Under SPLIT THE AUDIO, press AUTO SPLIT. Wait until the vocals and backing are separated, then leave the project.
3. Open the editor and choose that project. Arrange the characters and lines, then save.
4. Go back to the game and open the project again to test, export and publish it.

You don't need to choose a folder. The editor reads `%APPDATA%\dub-night-live\editor-projects` automatically. If you moved your library folder in the game's settings, you currently need to change it back to the default first.

## Features

- Multi-character timeline: drag, zoom with the wheel, split, merge and snap, with the vocal waveform for reference
- Select several lines to move them, change their length or change their character together
- Listen at 0.75× or 0.5× speed without changing the pitch
- Autosave, with the interval in “Settings”, where you can also turn it off
- Shortcuts you can change
- Panels you can resize, move and hide. The layout is kept for next time
- Chorus: copy a line to the next character or to several characters at once, or move a whole group between characters
- Import and export SRT subtitles
- Translation: fill in 32 languages next to the original in the “Translations” tab. Fill in a chorus line once and it applies to the whole group. Lines that are missing, too long or have a changed original are marked
- Import and export translation CSV files in the same format as the game
- Edit characters, portraits, tags and project info
- Check for overlapping, overlong or empty lines and other problems before publishing

## Shortcuts

| Key | Action |
|---|---|
| Space | Play or pause |
| `N` | Add a line. You can choose in “Settings” whether to start typing right away |
| `S` | Split at the playhead |
| `M` | Merge selected lines into one per character |
| `[` `]` | Set the start or end to the playhead |
| `,` `.` | Move the end 10 ms earlier or later. Add `Shift` to adjust the start |
| `Ctrl+D` | Copy the line to the next character |
| `Ctrl+↑` `Ctrl+↓` | Move lines to the previous or next character |
| `Ctrl+S` | Save |
| `Ctrl+,` | Open Settings |
| Click the waveform | Move the playhead |
| `Alt`+click a line | Select it and jump to its start. A plain click only selects it |
| Wheel | Zoom the timeline. Add `Shift` to scroll left and right. Over the character names, scroll up and down |
| Drag a panel's title or the line between panels | Move or resize panels. Use “Layout” to go back to the default |

These are the defaults. The full list is under “Settings” → “Shortcuts” at the top right, where you can also change them.

## Translation

Add a language in the “Translations” tab of the “List” panel, then fill in each line next to the original. Press `Enter` to go to the next line, or `Shift+Enter` to insert a line break. When only one line is selected, you can also edit its translation in Properties.

- The game only offers languages that are **completely translated**. If even one line is missing, that language isn't published with the clip.
- If the original changes later, the line is marked “Source changed”. If the translation still fits, press “Keep translation”.
- “Too long” uses the same limit as the game. It's only a warning and doesn't block publishing.

## Are my projects safe?

- Before each manual save, the previous version is backed up to `backups` next to the exe. Up to 100 backups are kept per project, and you can restore them in the editor.
- Autosave runs every 3 minutes by default. During continuous autosaving, a backup is made only about every 10 minutes, so older backups aren't pushed out quickly. Versions you saved yourself and versions changed by the game are always backed up before they're overwritten.
- While the game is running, autosave pauses and saving manually shows a warning first, so the two don't overwrite each other.
- The editor runs only on your computer and doesn't upload any data. It only connects to GitHub, to check for and download new versions. You can turn off automatic checks in Settings.
- To make problems easier to find, the editor keeps a log on your computer, up to about 5 MB. It doesn't contain lines, translations, or project or character names. It's never uploaded automatically, and you can clear it at any time.

The project format may change when the game is updated. After a game update, first try the editor on a project you don't mind losing.

## Updates

When a new version is available, the editor asks in the project list whether you want to update. Nothing is downloaded until you press “Update and restart”. Your projects, backups and settings stay the same.

- The editor checks automatically at most once a day. Under “Settings” → “General”, you can turn this off or press “Check for updates”. It only looks up the version and doesn't send your data.
- A downloaded file is used only after its signature is verified. If the new version won't open, the editor goes back to the previous one.
- The first time you open the editor after an update, there will be an extra exe with “(old …)” in its name. It's deleted automatically the next time you open the editor.
- Versions 1.3.0 and earlier don't have this feature. Download the new version yourself and put the new exe in your existing folder.

## Report a problem

In the editor, go to “Settings” → “Report a problem” and press “Report a problem”. This opens GitHub with the version and system info filled in. You can also [report it here](../../issues/new/choose).

Attaching a log makes the cause easier to find. Press “Export log”, look through the file yourself, then drag it onto the report page.

## Plans

Not done yet, just noted here:

- An interface for editing pronunciation. For now, use WRITE PRONUNCIATION in the game.
- Finding a library folder that was moved, or letting you choose it.

## Run from source

It's a single application. The shell is [Tauri](https://tauri.app/) (Rust) and the interface is Vue 3. The interface talks directly to the rest of the program, without opening any ports.

You need [Node.js](https://nodejs.org/) 24 and [Rust](https://rustup.rs/) (MSVC).

```
npm install
npm run build         # builds the exe in src-tauri/target/release (Windows only)
npm run release       # also packs it into a zip in dist
npm test              # tests for the rules and the backend
npm run test:ui       # drives the interface in headless Edge, split into 4 parallel parts
npm run test:app      # drives the real exe; needs Python with websockets and psutil, plus ffmpeg
npm run test:update   # goes through an automatic update with a throwaway test key
npm run test:live     # after a release, updates an exe with version 1.3.9 from GitHub for real
```

Don't run `test:ui` and `test:app` at the same time. The second one starts a fake game process, which makes the first one skip its autosave tests.

If you're only changing the interface, run `npm run backend`, then `npm run dev`, and open <http://127.0.0.1:5321> in a browser. This uses fake projects and doesn't touch your real ones.

| Location | Contents |
|---|---|
| `src/` | The interface. `src/core/core.js` holds the rules for lines and projects |
| `src-tauri/src/` | The shell and the backend that reads and writes projects |
| `dev/server.js` | A backend for development and testing only. It behaves the same as the Rust version |

`src-tauri/src/rules.rs` and `overlay` and `structureErrors` in `core.js` are the same set of rules, so change them together.

## License

[MIT](LICENSE)
