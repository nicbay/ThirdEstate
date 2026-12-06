"""Cut sprites out of an AI-made sheet on a light (checkerboard) background, snap each to its true pixel grid
and the Third Estate kit palette, and write native-size transparent PNGs.

usage: python extract.py <sheet.png> <out_dir> <prefix> [rows]
"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage

PALETTE = ["#0b0d18", "#141728", "#1d2236", "#343a58", "#474c56", "#5c6478", "#686d77", "#8f94ad", "#c3c6d4", "#cfcabb",
           "#e6e3d9", "#f2f0e9", "#ffffff", "#0d0f1a", "#000091", "#2b45c6", "#e1000f", "#ffd37a", "#7e3a2c", "#b5563c",
           "#6b6a66", "#8c7a4a", "#e3dccb", "#ece3cf", "#e3c58b", "#d9a35b", "#d79a86", "#c47a6a", "#8c4a3c", "#9a9a94",
           "#2f2f33", "#b0625a", "#b8b4aa", "#5a3a28", "#8a5a34", "#5c3a22", "#9c2a2a", "#2f5a3a", "#4f6f9c", "#d9a53f",
           "#3f7a4a", "#16261d", "#213a2b", "#2c4733", "#3f5a35", "#6c8454", "#7a6aa8", "#4a5a2a", "#b59a55", "#cdb88a",
           "#1b2a4a", "#2b3f6a", "#5470ff", "#e07a3f", "#3fa38a", "#e0c04a", "#c0506a"]
PAL = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in PALETTE], float)

def lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
PAL_LAB = lab(PAL)

def background(img):
    """Light, low-saturation pixels connected to the sheet's border (the checkerboard)."""
    mx, mn = img.max(axis=2), img.min(axis=2)
    light = (mn > 214) & (mx - mn < 22)
    lab_, _ = ndimage.label(light)
    edge = set(np.unique(np.concatenate([lab_[0], lab_[-1], lab_[:, 0], lab_[:, -1]]))) - {0}
    bg = np.isin(lab_, list(edge))
    # the fake checkerboard also shows through openings (open bell towers, arches): an enclosed very light patch
    # made of BOTH checker tones is background too; a flat white wall (one tone) is not
    very = (mn > 240) & (mx - mn < 10) & ~bg
    l2, k = ndimage.label(very)
    if k:
        lum = img.mean(axis=2)
        for n, sl in enumerate(ndimage.find_objects(l2), 1):
            m = l2[sl] == n
            if m.sum() < 60: continue
            v = lum[sl][m]
            if ((v >= 243) & (v < 250.5)).mean() > 0.2 and (v >= 250.5).mean() > 0.2:
                bg[sl][m] = True
    return bg

def grid(a, axis):
    e = np.abs(np.diff(a, axis=axis)).sum(axis=2).sum(axis=0 if axis == 1 else 1)
    xs = np.arange(len(e)) + 0.5; best = (-9, 4, 0)
    for s in np.arange(3.0, 12.0, 0.02):
        for o in np.arange(0, s, s / 24):
            d = (xs - o) % s; d = np.minimum(d, s - d)
            v = (e * (d < 0.5)).sum() / max(e.sum(), 1) - 1.0 / s
            if v > best[0]: best = (v, s, o)
    return best

def snap(a, fg, s, ox, oy):
    h, w = fg.shape
    nw, nh = int((w - ox) // s), int((h - oy) // s)
    rgb = np.zeros((nh, nw, 3)); alpha = np.zeros((nh, nw), np.uint8)
    for j in range(nh):
        for i in range(nw):
            x0, y0 = ox + i * s, oy + j * s
            xa, xb = int(round(x0 + s * .25)), max(int(round(x0 + s * .75)), int(round(x0 + s * .25)) + 1)
            ya, yb = int(round(y0 + s * .25)), max(int(round(y0 + s * .75)), int(round(y0 + s * .25)) + 1)
            cell_fg = fg[ya:yb, xa:xb]
            if cell_fg.mean() < 0.5: continue
            cell = a[ya:yb, xa:xb][cell_fg]
            rgb[j, i] = np.median(cell, axis=0); alpha[j, i] = 255
    idx = ((lab(rgb)[..., None, :] - PAL_LAB[None, None]) ** 2).sum(-1).argmin(-1)
    out = np.dstack([PAL[idx].astype(np.uint8), alpha])
    # drop specks and trim
    l2, k = ndimage.label(alpha > 0)
    if k:
        sizes = ndimage.sum(np.ones_like(l2), l2, range(1, k + 1))
        out[np.isin(l2, [n + 1 for n, z in enumerate(sizes) if z < 6]), 3] = 0
    ys, xs = np.where(out[..., 3] > 0)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

if __name__ == "__main__":
    sheet, out_dir, prefix = sys.argv[1], sys.argv[2], sys.argv[3]
    COLT = int(sys.argv[4]) if len(sys.argv) > 4 else 2
    os.makedirs(out_dir, exist_ok=True)
    img = np.asarray(Image.open(sheet).convert("RGB")).astype(float)
    fg_all = ~background(img)
    fg_all = ndimage.binary_opening(fg_all, iterations=1)
    def runs(mask, gap):
        out, start, empty = [], None, 0
        for n, v in enumerate(mask):
            if v:
                if start is None: start = n
                empty = 0; end = n
            elif start is not None:
                empty += 1
                if empty >= gap: out.append((start, end + 1)); start = None
        if start is not None: out.append((start, end + 1))
        return out
    # rows of the sheet, then sprites inside each row, split on empty columns
    boxes = []
    for r0, r1 in runs(fg_all.sum(axis=1) > 0.03 * fg_all.shape[1], 4):
        band = fg_all[r0:r1]
        for c0, c1 in runs(band.sum(axis=0) > COLT, 4):
            ys = np.where(band[:, c0:c1].any(axis=1))[0]
            y0, y1 = r0 + ys.min(), r0 + ys.max() + 1
            if (y1 - y0) * (c1 - c0) > 2500: boxes.append((y0, y1, c0, c1))
    # one pixel size for the whole sheet: the median of the per-sprite estimates
    sizes = []
    for y0, y1, x0, x1 in boxes:
        a = img[y0:y1, x0:x1]; sizes += [grid(a, 1)[1], grid(a, 0)[1]]
    S = float(np.median(sizes))
    def offset(a, axis):
        e = np.abs(np.diff(a, axis=axis)).sum(axis=2).sum(axis=0 if axis == 1 else 1); xs = np.arange(len(e)) + 0.5; best = (-1, 0)
        for o in np.arange(0, S, S / 30):
            d = (xs - o) % S; d = np.minimum(d, S - d); v = (e * (d < 0.5)).sum() / max(e.sum(), 1)
            if v > best[0]: best = (v, o)
        return best[1]
    report = []
    for n, (y0, y1, x0, x1) in enumerate(boxes):
        a = img[y0:y1, x0:x1]; fg = fg_all[y0:y1, x0:x1]
        sp = snap(a, fg, S, offset(a, 1), offset(a, 0))
        name = f"{prefix}-{n + 1:02d}"
        Image.fromarray(sp, "RGBA").save(os.path.join(out_dir, name + ".png"))
        report.append({"name": name, "src": [int(x0), int(y0), int(x1 - x0), int(y1 - y0)], "grid": round(S, 2), "native": [sp.shape[1], sp.shape[0]]})
    json.dump(report, open(os.path.join(out_dir, prefix + ".json"), "w"), indent=1)
    for r in report: print(r["name"], r["native"], "grid", r["grid"])
