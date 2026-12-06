"""Cut sprites off a poster with a soft glowing background. Pixel art is full of hard edges and the background is
smooth: the edges locate the sprites, a background estimated around them (normalised blur, sprites left out)
separates them from the glow, and each sprite is what differs clearly from that background.
usage: atlas_extract.py <poster> <out_dir> <prefix> <x0> <y0> <x1> <y1> [diff]"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage
import extract as ex

poster, out_dir, prefix = sys.argv[1], sys.argv[2], sys.argv[3]
x0, y0, x1, y1 = map(int, sys.argv[4:8])
DIFF = float(sys.argv[8]) if len(sys.argv) > 8 else 26
os.makedirs(out_dir, exist_ok=True)
img = np.asarray(Image.open(poster).convert("RGB")).astype(float)[y0:y1, x0:x1]
lum = img.mean(axis=2)
grad = np.hypot(ndimage.sobel(lum, 0), ndimage.sobel(lum, 1))
edges = grad > 60
blobs = ndimage.binary_fill_holes(ndimage.binary_closing(edges, iterations=6))
blobs = ndimage.binary_opening(blobs, iterations=3)
# background everywhere, estimated from the pixels outside the blobs
keep = (~ndimage.binary_dilation(blobs, iterations=4)).astype(float)
bg = np.stack([ndimage.gaussian_filter(img[..., c] * keep, 18) for c in range(3)], -1) / np.maximum(ndimage.gaussian_filter(keep, 18), 1e-3)[..., None]
diff = np.abs(img - bg).max(axis=2)
fg = (diff > DIFF) & ndimage.binary_dilation(blobs, iterations=2)
fg = ndimage.binary_fill_holes(ndimage.binary_closing(fg, iterations=1))
fg = ndimage.binary_opening(fg, iterations=1)
lab_, k = ndimage.label(ndimage.binary_closing(fg, iterations=2))
objs = [(o, n + 1) for n, o in enumerate(ndimage.find_objects(lab_)) if (o[0].stop - o[0].start) * (o[1].stop - o[1].start) > 1500]
objs.sort(key=lambda t: t[0][1].start)
sizes = []
for o, n in objs:
    a = img[o]; sizes += [ex.grid(a, 1)[1], ex.grid(a, 0)[1]]
S = float(np.median(sizes)) if sizes else 4.0
report = []
for i, (o, n) in enumerate(objs):
    a = img[o]; m = (lab_[o] == n) & fg[o]
    def off(axis):
        e = np.abs(np.diff(a, axis=axis)).sum(axis=2).sum(axis=0 if axis == 1 else 1); xs = np.arange(len(e)) + 0.5; best = (-1, 0)
        for t in np.arange(0, S, S / 30):
            d = (xs - t) % S; d = np.minimum(d, S - d); v = (e * (d < 0.5)).sum() / max(e.sum(), 1)
            if v > best[0]: best = (v, t)
        return best[1]
    try:
        sp = ex.snap(a, m, S, off(1), off(0))
    except ValueError:
        continue
    name = f"{prefix}-{len(report) + 1:02d}"
    Image.fromarray(sp, "RGBA").save(os.path.join(out_dir, name + ".png"))
    report.append({"name": name, "native": [sp.shape[1], sp.shape[0]], "grid": round(S, 2)})
json.dump(report, open(os.path.join(out_dir, prefix + ".json"), "w"), indent=1)
print(prefix, len(report), "sprites, grid", round(S, 2), [r["native"] for r in report])
