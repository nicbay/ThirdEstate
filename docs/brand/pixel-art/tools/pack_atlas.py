"""Pack the towns kit (docs/brand/pixel-art/towns-kit) into one indexed PNG and its map, for the site.

    python docs/brand/pixel-art/tools/pack_atlas.py

Writes src/art/towns-atlas.png (one download, cached forever under /assets/ by Vite's hashed name) and
src/art/towns-atlas.json (where each sprite sits, and which sprites make each style). Run it again after any
change to the kit; the site never reads the kit itself.
"""
import json, os
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
KIT = os.path.join(ROOT, "docs", "brand", "pixel-art", "towns-kit")
OUT = os.path.join(ROOT, "src", "art")
man = json.load(open(os.path.join(KIT, "manifest.json")))["entries"]

items = []
for e in man:
    key = os.path.splitext(os.path.basename(e["file"]))[0]
    items.append((key, e, Image.open(os.path.join(KIT, e["file"])).convert("RGBA")))
# shelf packing, tallest first, into a fixed width
W, PAD = 1024, 1
items.sort(key=lambda t: (-t[2].height, -t[2].width))
x = y = shelf = 0; place = {}
for key, e, im in items:
    if x + im.width > W: x, y, shelf = 0, y + shelf + PAD, 0
    place[key] = (x, y, im.width, im.height); x += im.width + PAD; shelf = max(shelf, im.height)
H = y + shelf
atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
for key, e, im in items: atlas.alpha_composite(im, place[key][:2])

styles, landmarks, ranges = {}, {}, {}
for key, e, im in items:
    if e["kind"] == "building":
        s = styles.setdefault(e["style"], {"house": [], "mairie": None, "church": None, "signature": None})
        if e["role"] == "house": s["house"].append(key)
        else: s[e["role"]] = key
    elif e["kind"] == "landmark": landmarks[e["city"]] = key
    else: ranges[e["name"]] = key
for s in styles.values(): s["house"].sort()

os.makedirs(OUT, exist_ok=True)
# indexed colour, built by hand so it is exact: index 0 is transparent, then every colour the kit uses
import numpy as np
arr = np.asarray(atlas); opaque = arr[..., 3] > 0
cols = sorted({tuple(c) for c in arr[opaque][:, :3].tolist()})
assert len(cols) < 256, f"{len(cols)} colours: too many for one palette"
lut = {c: i + 1 for i, c in enumerate(cols)}
idx = np.zeros(arr.shape[:2], np.uint8)
for (y, x) in zip(*np.where(opaque)): idx[y, x] = lut[tuple(arr[y, x, :3].tolist())]
indexed = Image.fromarray(idx, "P")
indexed.putpalette([0, 0, 0] + [v for c in cols for v in c])
indexed.info["transparency"] = 0
indexed.save(os.path.join(OUT, "towns-atlas.png"), optimize=True, transparency=0)
back = np.asarray(Image.open(os.path.join(OUT, "towns-atlas.png")).convert("RGBA"))
assert (back[opaque] == arr[opaque]).all() and (back[~opaque][:, 3] == 0).all(), "the packed atlas differs from the kit"
print(len(cols), "colours")
json.dump({"w": W, "h": H, "sprites": place, "styles": styles, "landmarks": landmarks, "ranges": ranges},
          open(os.path.join(OUT, "towns-atlas.json"), "w"), separators=(",", ":"))
print(f"atlas {W}x{H}, {len(place)} sprites, {os.path.getsize(os.path.join(OUT, 'towns-atlas.png')) // 1024} KB")
