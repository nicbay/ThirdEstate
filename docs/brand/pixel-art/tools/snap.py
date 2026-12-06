"""Snap AI-generated 'pixel art' onto a true pixel grid and the Third Estate palette.

For each asset cut from the composite: sample one colour per grid cell (median of the cell's inner pixels,
so compression blur at the edges is ignored), map it to the nearest palette colour in CIE Lab, then clear the
background (flood fill from the border) where the asset should be transparent. Writes native-size PNGs and
4x previews.
"""
from PIL import Image
import numpy as np
from collections import deque

SRC = np.asarray(Image.open("source.webp").convert("RGB")).astype(float)
S = 4.22  # composite pixels per art pixel (fitted across all assets)

PALETTE = [
    # brand tokens (src/styles/tokens.css)
    "#0b0d18", "#141728", "#1d2236", "#343a58", "#8f94ad", "#c3c6d4", "#ffffff", "#f2f0e9", "#e6e3d9",
    "#cfcabb", "#000091", "#5470ff", "#e1000f", "#ff5a6a", "#686d77", "#474c56",
    # illustration only: lamp light, foliage, chimney pots, gilt, flag blue on night
    "#ffd37a", "#6c8454", "#3f5a35", "#a85a4e", "#6e3a36", "#d9a53f", "#2b45c6",
]
PAL = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in PALETTE], float)


def to_lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


PAL_LAB = to_lab(PAL)


def snap(box, ox, oy, size=None):
    x0, y0, x1, y1 = box
    a = SRC[y0:y1, x0:x1]
    h, w = a.shape[:2]
    nw, nh = size or (int((w - ox) // S), int((h - oy) // S))
    out = np.zeros((nh, nw, 3))
    for j in range(nh):
        for i in range(nw):
            cx0, cy0 = ox + i * S, oy + j * S
            # inner 50% of the cell
            xa, xb = int(round(cx0 + S * 0.25)), max(int(round(cx0 + S * 0.75)), int(round(cx0 + S * 0.25)) + 1)
            ya, yb = int(round(cy0 + S * 0.25)), max(int(round(cy0 + S * 0.75)), int(round(cy0 + S * 0.25)) + 1)
            cell = a[ya:min(yb, h), xa:min(xb, w)].reshape(-1, 3)
            out[j, i] = np.median(cell, axis=0) if len(cell) else 255
    lab = to_lab(out)
    idx = ((lab[..., None, :] - PAL_LAB[None, None]) ** 2).sum(-1).argmin(-1)
    return idx


def clear_bg(idx, bg_colours, seeds="border"):
    """Transparent where a background colour is connected to the border (stars and windows inside stay)."""
    h, w = idx.shape
    bg = np.isin(idx, [PALETTE.index(c) for c in bg_colours])
    alpha = np.full((h, w), 255, np.uint8)
    q = deque((y, x) for y in range(h) for x in (0, w - 1)) if seeds == "sides" else deque(
        [(y, x) for y in range(h) for x in (0, w - 1)] + [(y, x) for x in range(w) for y in (0, h - 1)])
    if seeds == "top":
        q = deque((0, x) for x in range(w))
    seen = np.zeros_like(bg)
    while q:
        y, x = q.popleft()
        if not (0 <= y < h and 0 <= x < w) or seen[y, x] or not bg[y, x]:
            continue
        seen[y, x] = True
        alpha[y, x] = 0
        q.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    return alpha


def save(name, idx, alpha=None, scale=4):
    rgb = PAL[idx].astype(np.uint8)
    a = alpha if alpha is not None else np.full(idx.shape, 255, np.uint8)
    img = Image.fromarray(np.dstack([rgb, a]), "RGBA")
    img.save(f"out/{name}.png", optimize=True)
    img.resize((img.width * scale, img.height * scale), Image.NEAREST).save(f"out/{name}@4x.png", optimize=True)
    used = sorted({PALETTE[i] for i in np.unique(idx[a > 0])})
    print(f"{name}: {img.width}x{img.height}, {len(used)} colours")


if __name__ == "__main__":
    import os, json
    os.makedirs("out", exist_ok=True)
    jobs = json.load(open("jobs.json"))
    for j in jobs:
        idx = snap(tuple(j["box"]), j["ox"], j["oy"])
        alpha = clear_bg(idx, j["bg"], j.get("seeds", "border")) if j.get("bg") else None
        if j.get("fill"):  # paint over a placeholder: [x0, y0, x1, y1, colour]
            x0, y0, x1, y1, c = j["fill"]
            idx[y0:y1, x0:x1] = PALETTE.index(c)
        save(j["name"], idx, alpha)
