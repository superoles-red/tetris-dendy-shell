#!/usr/bin/env python3
"""Fingerprint the game in place, or create the static Pages deployment."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import shutil

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, help="Create the deployable site in a new or empty folder.")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
worker = root / "sw.js"


files = {
    "index.html", "manifest.webmanifest", "app.js", "engine.js", "game-package.js",
    "audio-output.js", "cartridge.js", "cartridge-audio.js", "compositor.js",
    "controls.js", "install.js", "locale.js", "rankings.js", "saved-run.js", "viewport.js", "title-screen.js",
    "game-zip.mjs", "share-build.mjs", "share-build.css", "style.css", "controls.css", "install.css", "vendor/jsnes.js", "assets/fonts/cart-cyrillic.ttf",
    "assets/icons/apple-touch.png", "assets/icons/icon-192.png",
    "assets/icons/icon-512.png", "assets/icons/maskable.png",
}

entries = []
for name in sorted(files):
    digest = hashlib.sha256((root / name).read_bytes()).digest()
    entries.append([name, "sha256-" + base64.b64encode(digest).decode("ascii")])

manifest = ",\n".join("  " + json.dumps(pair, ensure_ascii=False) for pair in entries)
start = "// BEGIN GENERATED OFFLINE BUNDLE"
end = "// END GENERATED OFFLINE BUNDLE"
before, remainder = worker.read_text().split(start, 1)
_, after = remainder.split(end, 1)
version = hashlib.sha256((before + manifest + after).encode()).hexdigest()[:20]
source = f"{before}{start}\nconst BUILD = '{version}';\nconst FILES = [\n{manifest}\n];\n{end}{after}"
release = json.dumps({"build": version}) + "\n"

if args.output:
    output = args.output.resolve()
    if output.exists() and any(output.iterdir()):
        parser.error(f"Output folder contains files: {output}")
    output.mkdir(parents=True, exist_ok=True)
    companion_files = {"README.md", ".nojekyll", "vendor/README.md", "vendor/jsnes-LICENSE.txt"}
    for name in sorted(files | companion_files):
        target = output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / name, target)
    (output / "sw.js").write_text(source)
    (output / "release.json").write_text(release)
else:
    worker.write_text(source)
    (root / "release.json").write_text(release)
print(f"Offline build {version}, {len(entries)} files.")
