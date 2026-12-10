# Tetris Dendy Web

Mobile web frontend for a compatible NES cartridge. The public site provides
the frontend, its installation icon and the JSNES emulator. Game packages are
imported from the device's file picker and stored in IndexedDB on that device.

## iPhone

1. Open the GitHub Pages site in Safari. Use **Share → Add to Home Screen**
   and, if shown, leave **Open as Web App** enabled.
2. Open the new Home Screen icon while online. Pick **Add game ZIP**, then choose
   your own compatible archive in Files.
3. Once **Ready to play offline** appears, use the same icon in airplane mode.

Updates to the frontend are downloaded while online and applied at the main
menu. The game package, records and saved run use storage separate from the
frontend cache. To update an archive saved elsewhere, choose **Replace game ZIP**
in Settings and select the new file. Keep a copy of the archive in Files.

## Share a build

From the main menu, open **Settings → Share build**. Send the official
install link. Choose **Prepare ZIP**, then **Share ZIP** on iPhone or
**Save ZIP to Downloads** on Android.
The recipient installs the shell and chooses the ZIP once. Export stays on
the device and includes game data, with saves and records kept separately.

**1.0 compatibility:** the cartridge checksums and layout below are the
baseline. Before a shell release, import the original 1.0 ZIP into a fresh
installation and verify an installation that already has 1.0 still opens
after updating. Check that an exported ZIP can be imported into a second
installation and played offline.

## Package layout

The ZIP format supports stored or deflated files. The files below must be at
the listed paths with no enclosing folder. Create packages from files you
are entitled to use.

```text
game.nes
game-ru.nes
assets/arrow.png
assets/block.png
assets/frame.png
assets/well.png
assets/title.png
assets/title-motion.png
assets/title-ru.png
assets/title-ru-motion.png
assets/tengen.ttf
assets/music/1.flac
assets/music/2.flac
assets/music/3.flac
assets/music/4.flac
```

The frontend uses the memory layout of the supported Tengen cartridge and its
Russian variant. The importer checks both cartridge checksums, file sizes, data
formats and ZIP checksums before replacing the local copy.

## Development

```sh
python3 tools/refresh-offline.py --output /tmp/tetris-dendy-preview
python3 -m http.server --bind 127.0.0.1 --directory /tmp/tetris-dendy-preview 8080
```

GitHub Actions builds the Pages site from an explicit allowlist on each push to
`main`. See [the JSNES credits](vendor/README.md).
