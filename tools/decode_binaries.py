#!/usr/bin/env python3
"""Turn the .b64 files in this repo into the real images and language data for GitHub Pages.
GitHub's file tools only accept text, so the binaries are stored as base64 and decoded at deploy time."""
import base64
from pathlib import Path
root = Path(__file__).resolve().parent.parent
n = 0
for src in root.rglob('*.b64'):
    dest = src.with_suffix('')
    dest.write_bytes(base64.b64decode(src.read_text()))
    n += 1
    print('wrote', dest.relative_to(root), dest.stat().st_size)
print('decoded', n, 'files')
if n < 1:
    raise SystemExit('no .b64 files found')
