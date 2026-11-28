#!/usr/bin/env python3
"""Render the previews of every profiled patch that uses a named outline, and review the change.

    node library/supplied/outline-shapes/drawings.mjs [--zip <atlas snapshot>] > /tmp/drawings.json
    python3 library/supplied/outline-shapes/render_previews.py /tmp/drawings.json

Needs Pillow, NumPy and resvg_py. For each patch it writes the library card the import reads,
<profile folder>/<id>.webp (440 pixels wide, transparent), and compares the revised drawing with the
one the library held before: the overlap of their silhouettes and the share of pixels whose colour
changed, rendered at the same size. Writes review/measurements.json and review/comparison.webp
(before, after, and the pixels that changed in magenta).
"""
import io
import json
import sys
from pathlib import Path

import numpy as np
import resvg_py
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SUPPLIED = HERE.parent
WIDTH = 440


def render(svg, width=WIDTH):
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg, width=width))
    return Image.open(io.BytesIO(png)).convert('RGBA')


drawings = json.loads(Path(sys.argv[1]).read_text())
rows, cards = {}, []
for pid, d in sorted(drawings.items()):
    after = render(d['revised'])
    after.save(SUPPLIED / d['folder'] / f'{pid}.webp', quality=95, method=6)
    before = render(d['current'])
    if before.size != after.size:
        before = before.resize(after.size, Image.Resampling.LANCZOS)
    a, b = np.array(before).astype(int), np.array(after).astype(int)
    sa, sb = a[..., 3] > 127, b[..., 3] > 127
    changed = (np.abs(a - b).sum(axis=2) > 60) & (sa | sb)
    rows[pid] = {
        'profile': d['profile'],
        'silhouetteOverlap': round(float((sa & sb).sum() / (sa | sb).sum()), 4),
        'pixelsChanged': round(float(changed.sum() / (sa | sb).sum()), 4),
    }
    diff = after.copy()
    px = np.array(diff)
    px[changed] = (230, 0, 160, 255)
    cards.append((pid, before, after, Image.fromarray(px)))

(HERE / 'review').mkdir(exist_ok=True)
(HERE / 'review/measurements.json').write_text(json.dumps(
    {'method': 'Before is the drawing the library held; after is the profile with its named outline. Both rendered '
               '440 pixels wide. silhouetteOverlap: shared opaque area over combined; pixelsChanged: share of the '
               'combined area whose colour changed by more than 60 (summed over RGBA).', 'patches': rows}, indent=1) + '\n')

font = ImageFont.load_default(size=16)
thumb = 200
lines = []
for pid, *imgs in cards:
    h = max(round(thumb * im.height / im.width) for im in imgs)
    line = Image.new('RGB', (thumb * 3 + 40 + 220, h + 10), 'white')
    for i, im in enumerate(imgs):
        t = im.resize((thumb, round(thumb * im.height / im.width)), Image.Resampling.LANCZOS)
        line.paste(t, (220 + i * (thumb + 20), 5), t)
    r = rows[pid]
    ImageDraw.Draw(line).text((6, 6), f"{pid}\n{r['profile']}\noverlap {r['silhouetteOverlap']}\nchanged {r['pixelsChanged']:.1%}",
                              fill=(0, 0, 0), font=font)
    lines.append(line)
sheet = Image.new('RGB', (max(l.width for l in lines), sum(l.height for l in lines)), 'white')
y = 0
for line in lines:
    sheet.paste(line, (0, y))
    y += line.height
sheet.save(HERE / 'review/comparison.webp', quality=85, method=6)
worst = sorted(rows.items(), key=lambda kv: kv[1]['silhouetteOverlap'])[:8]
print(json.dumps(dict(worst), indent=1))
