"""Backfill the regional styles Codex did not deliver, from the six good AI-drawn sets: each new style takes the
closest set, recolours its materials (walls, roofs, timbers, shutters) to the region's, and adds what makes the
region (snow, a glazed roof, a stork's nest, cypresses, a palm, a pelota wall, a Genoese tower...).
usage: python regions_backfill.py <kit_dir>   (reads and writes <kit_dir>/regions, updates <kit_dir>/manifest.json)"""
import sys, os, json
import numpy as np
from PIL import Image

KIT = sys.argv[1]; R = os.path.join(KIT, "regions")
ROLES = ["house-1", "house-2", "house-3", "house-4", "house-5", "mairie", "church", "signature"]
hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def load(style, role): return np.asarray(Image.open(os.path.join(R, f"{style}-{role}.png")).convert("RGBA")).copy()

def recolour(a, mapping):
    out = a.copy()
    for src, dst in mapping.items():
        m = (a[..., 0] == hx(src)[0]) & (a[..., 1] == hx(src)[1]) & (a[..., 2] == hx(src)[2]) & (a[..., 3] > 0)
        out[m, :3] = hx(dst)
    return out

def widen(a, left=0, right=0):
    h, w = a.shape[:2]; out = np.zeros((h, w + left + right, 4), np.uint8); out[:, left:left + w] = a; return out

def put(a, x, y, col):
    if 0 <= y < a.shape[0] and 0 <= x < a.shape[1]: a[y, x] = (*hx(col), 255)

def snow(a):
    """Snow on every upward-facing surface: the top pixel white, the one under it pale."""
    out = a.copy(); h, w = a.shape[:2]
    for x in range(w):
        for y in range(1, h):
            if a[y, x, 3] and not a[y - 1, x, 3]:
                out[y, x, :3] = hx("#ffffff"); out[y, x, 3] = 255
                if y + 1 < h and a[y + 1, x, 3] and y < h * 0.75: out[y + 1, x, :3] = hx("#c3c6d4")
    for x in range(w):  # a little snow standing on the roofline
        for y in range(1, h):
            if a[y, x, 3] and not a[y - 1, x, 3] and y < h * 0.7 and (x % 3):
                out[y - 1, x] = (*hx("#ffffff"), 255); break
    return out

def glazed(a, tiles=("#b5563c", "#7e3a2c", "#e07a3f")):
    """Burgundy glazed roof: the tile pixels become a diamond pattern of green, gold, brown and black."""
    out = a.copy(); pal = [hx("#3f7a4a"), hx("#d9a53f"), hx("#7e3a2c"), hx("#0d0f1a")]
    for t in tiles:
        m = (a[..., :3] == hx(t)).all(-1) & (a[..., 3] > 0)
        ys, xs = np.where(m)
        for y, x in zip(ys, xs):
            k = ((x + y) // 2 + (x - y) // 2) % 4 if (x + y) % 2 == 0 else ((x + y) // 2) % 4
            out[y, x, :3] = pal[k]
    return out

def cypresses(a, n=2):
    h = a.shape[0]; a = widen(a, 0, 9 * n + 2)
    for k in range(n):
        cx = a.shape[1] - 6 - 9 * k; top = int(h * (0.05 + 0.12 * k))
        for y in range(top, h - 1):
            t = (y - top) / (h - top)
            w = 1 if t < 0.08 else 2 if t < 0.2 else 3 if t < 0.8 else 2
            for dx in range(-w, w + 1): put(a, cx + dx, y, "#2c4733" if dx < 0 else "#16261d")
            if (y + k) % 5 == 0: put(a, cx - w + 1, y, "#3f5a35")
        put(a, cx, top - 1, "#16261d"); put(a, cx, h - 1, "#5a3a28")
    return a

def palm(a):
    h = a.shape[0]; a = np.vstack([np.zeros((6, a.shape[1], 4), np.uint8), a]); h += 6
    a = widen(a, 0, 24); cx = a.shape[1] - 12; top = 6
    for y in range(top + 2, h):  # a gently leaning ringed trunk
        x = cx + int(((h - y) / (h - top)) ** 2 * 4)
        put(a, x, y, "#8c7a4a"); put(a, x + 1, y, "#5a3a28" if y % 3 else "#8c7a4a")
    tx = cx + 4
    for d in range(1, 11):  # fronds drooping both ways, two tones
        dy = (d * d) // 14
        put(a, tx - d, top + 2 + dy, "#2c4733"); put(a, tx - d, top + 3 + dy, "#16261d")
        put(a, tx + d, top + 2 + dy, "#2c4733"); put(a, tx + d, top + 3 + dy, "#16261d")
        if d < 7: put(a, tx - d // 2, top + 1 - (d < 3), "#3f5a35"); put(a, tx + d // 2, top + 1 - (d < 3), "#3f5a35")
    for dx in (-1, 0, 1): put(a, tx + dx, top + 2, "#8c7a4a")
    return a

def stork(a):
    """A stork on its nest, on the highest chimney (the topmost opaque column in the right half)."""
    h, w = a.shape[:2]; best = None
    for x in range(w // 2, w - 2):
        ys = np.where(a[:, x, 3] > 0)[0]
        if len(ys) and (best is None or ys[0] < best[1]): best = (x, ys[0])
    x, y = best; a = np.vstack([np.zeros((7, w, 4), np.uint8), a]); y += 7
    for dx in range(-3, 4): put(a, x + dx, y - 1, "#5a3a28")
    for dx in range(-2, 3): put(a, x + dx, y - 2, "#8a5a34")
    for dx in range(-1, 2): put(a, x + dx, y - 3, "#ffffff"); put(a, x + dx, y - 4, "#ffffff")
    put(a, x + 1, y - 3, "#0d0f1a"); put(a, x - 1, y - 5, "#ffffff"); put(a, x - 1, y - 6, "#ffffff"); put(a, x - 2, y - 6, "#e07a3f")
    return a

def fronton():
    """A Basque pelota wall: a tall pale wall with a rounded top, a red playing line, a small roof cap."""
    w, h = 34, 40; a = np.zeros((h, w, 4), np.uint8)
    for x in range(w):
        t = abs(x - w / 2) / (w / 2); top = int(4 + 10 * t ** 2)
        for y in range(top, h):
            col = "#f2f0e9" if x < w * 0.8 else "#e6e3d9"
            if y in (top, top + 1): col = "#9c2a2a"
            if y == h - 10: col = "#9c2a2a"
            if col == "#f2f0e9" and (x * 7 + y * 3) % 13 == 0: col = "#e6e3d9"
            if y >= h - 6 and col in ("#f2f0e9", "#e6e3d9"): col = "#b8b4aa" if (x + y) % 4 else "#9a9a94"
            if x in (0, w - 1) or y == h - 1: col = "#5c6478"
            put(a, x, y, col)
    return a

def genoese(a):
    """The Breton lighthouse turned into a round Genoese watchtower: granite all over, a dark crenellated top."""
    return recolour(a, {"#e1000f": "#9a9a94", "#f2f0e9": "#b8b4aa", "#ffffff": "#b8b4aa", "#ece3cf": "#9a9a94",
                        "#ffd37a": "#2f2f33", "#cfcabb": "#9a9a94"})

STONE_TO = lambda light, mid, dark: {"#ece3cf": light, "#e3dccb": light, "#e3c58b": mid, "#cdb88a": dark, "#cfcabb": mid}
SLATE_TO_TILE = {"#343a58": "#b5563c", "#5c6478": "#e07a3f", "#474c56": "#7e3a2c"}
TILE_TO_SLATE = {"#b5563c": "#343a58", "#e07a3f": "#5c6478", "#7e3a2c": "#1d2236"}
GRANITE = ("#9a9a94", "#b8b4aa", "#6b6a66", "#cfcabb", "#cdb88a")

def style(name, sources, maps, extras=None, variants=None):
    out = []
    for i, role in enumerate(ROLES):
        src_style, src_role = sources[i]
        a = recolour(load(src_style, src_role), maps)
        if variants and i < len(variants) and variants[i]: a = recolour(a, variants[i])
        if extras and role in extras: a = extras[role](a)
        Image.fromarray(a, "RGBA").save(os.path.join(R, f"{name}-{role}.png")); out.append((role, a.shape[1], a.shape[0]))
    return out

L, B, N, NO, P = "lorraine-champagne", "bretagne", "nord-flandres", "normandie", "paris-haussmann"
H5 = lambda s: [(s, f"house-{k}") for k in range(1, 6)]
STYLES = {
    "provence-mediterranee": dict(sources=H5(L) + [(L, "mairie"), (L, "church"), (L, "house-4")],
        maps={**STONE_TO("#e3c58b", "#d9a35b", "#b59a55"), "#5c6478": "#4f6f9c", "#474c56": "#2f5a3a"},
        variants=[{"#e3c58b": "#d79a86"}, None, {"#d9a35b": "#e3c58b"}, {"#e3c58b": "#d79a86", "#d9a35b": "#c47a6a"}, None],
        extras={"signature": cypresses}),
    "alsace": dict(sources=[(NO, "house-1"), (NO, "house-2"), (NO, "house-3"), (NO, "house-2"), (NO, "house-5"), (L, "mairie"), (NO, "church"), (NO, "house-2")],
        maps={**SLATE_TO_TILE, "#5c6478": "#b5563c", "#343a58": "#7e3a2c", "#d9a35b": "#b5563c", "#8c7a4a": "#7e3a2c", "#b59a55": "#e07a3f"},
        variants=[{"#e3c58b": "#d79a86", "#cdb88a": "#c47a6a"}, {"#e3c58b": "#e3c58b"}, {"#e3c58b": "#c3c6d4", "#cdb88a": "#8f94ad"},
                  {"#ece3cf": "#f2f0e9", "#e3c58b": "#e0c04a"}, {"#e3c58b": "#d79a86"}, None, {"#ece3cf": "#b0625a", "#e3c58b": "#b0625a", "#cdb88a": "#8c4a3c", "#cfcabb": "#c47a6a", "#9a9a94": "#b0625a", "#b8b4aa": "#c47a6a"}],
        extras={"signature": stork}),
    "pays-basque-bearn": dict(sources=[(NO, "house-1"), (NO, "house-2"), (NO, "house-3"), (NO, "house-5"), (NO, "house-2"), (L, "mairie"), (L, "church"), (NO, "house-1")],
        maps={"#e3c58b": "#f2f0e9", "#cdb88a": "#e6e3d9", "#ece3cf": "#f2f0e9", "#d9a35b": "#b5563c", "#8c7a4a": "#7e3a2c", "#b59a55": "#e07a3f",
              "#5a3a28": "#9c2a2a", "#8a5a34": "#9c2a2a", "#343a58": "#b5563c", "#5c6478": "#e07a3f"},
        variants=[None, {"#9c2a2a": "#2f5a3a"}, None, {"#9c2a2a": "#2f5a3a"}, None],
        extras={"signature": lambda a: fronton()}),
    "loire-centre": dict(sources=H5(B) + [(B, "mairie"), (B, "church"), (L, "signature")],
        maps={"#9a9a94": "#e3dccb", "#b8b4aa": "#ece3cf", "#6b6a66": "#cfcabb", "#cdb88a": "#e3dccb", "#cfcabb": "#e6e3d9", "#e3c58b": "#ece3cf", **TILE_TO_SLATE}),
    "auvergne-massif-central": dict(sources=H5(B) + [(B, "mairie"), (B, "church"), (B, "house-1")],
        maps={"#9a9a94": "#474c56", "#b8b4aa": "#5c6478", "#6b6a66": "#2f2f33", "#cdb88a": "#474c56", "#cfcabb": "#686d77", "#ece3cf": "#686d77",
              "#343a58": "#6b6a66", "#5c6478": "#9a9a94", "#1d2236": "#474c56"}),
    "corse": dict(sources=[(B, "house-3"), (B, "house-5"), (B, "house-2"), (B, "house-1"), (B, "house-4"), (B, "mairie"), (B, "church"), (B, "signature")],
        maps={"#9a9a94": "#686d77", "#b8b4aa": "#9a9a94", "#cdb88a": "#9a9a94", "#cfcabb": "#b8b4aa", "#e3c58b": "#b8b4aa", "#343a58": "#474c56", "#5c6478": "#6b6a66"},
        extras={"signature": genoese}),
    "sud-ouest": dict(sources=H5(N) + [(N, "mairie"), (N, "church"), (N, "signature")],
        maps={"#b5563c": "#c47a6a", "#8c4a3c": "#b0625a", "#7e3a2c": "#8c4a3c", "#343a58": "#b5563c", "#5c6478": "#e07a3f", "#1d2236": "#7e3a2c"}),
    "rhone-dauphine": dict(sources=H5(P) + [(P, "mairie"), (P, "church"), (N, "house-3")],
        maps={"#343a58": "#b5563c", "#5c6478": "#e07a3f", "#474c56": "#7e3a2c"},
        variants=[{"#ece3cf": "#d79a86", "#cdb88a": "#c47a6a"}, {"#ece3cf": "#e3c58b", "#cdb88a": "#d9a35b"}, {"#ece3cf": "#d9a35b", "#cdb88a": "#b59a55"},
                  {"#ece3cf": "#e6e3d9"}, {"#ece3cf": "#d79a86"}, None, None, {"#b5563c": "#cdb88a", "#8c4a3c": "#b59a55", "#7e3a2c": "#8c7a4a"}]),
    "bourgogne-jura": dict(sources=H5(L) + [(L, "mairie"), (L, "church"), (L, "signature")],
        maps={"#e3c58b": "#e3dccb", "#cdb88a": "#cfcabb"},
        extras={"signature": glazed, "church": glazed}),
    "languedoc-roussillon": dict(sources=H5(L) + [(L, "mairie"), (L, "church"), (N, "signature")],
        maps={"#e3c58b": "#d9a35b", "#ece3cf": "#e3c58b", "#cdb88a": "#b59a55", "#5c6478": "#4f6f9c",
              "#b5563c": "#b5563c", "#8c4a3c": "#b59a55"},
        variants=[None] * 7 + [{"#c47a6a": "#cdb88a", "#b5563c": "#cdb88a", "#7e3a2c": "#8c7a4a", "#b59a55": "#b59a55"}]),
    "alpes-savoie": dict(sources=[(NO, "house-1"), (NO, "house-2"), (NO, "house-3"), (NO, "house-5"), (L, "house-2"), (L, "mairie"), (NO, "church"), (L, "house-4")],
        maps={"#e3c58b": "#8a5a34", "#cdb88a": "#5c3a22", "#d9a35b": "#8a5a34", "#ece3cf": "#e3dccb", "#5a3a28": "#5c3a22", "#8c7a4a": "#5c3a22", "#b59a55": "#8a5a34",
              "#b5563c": "#5c6478", "#e07a3f": "#8f94ad", "#7e3a2c": "#474c56"}),
    "outre-mer": dict(sources=H5(L) + [(L, "mairie"), (L, "church"), (L, "house-2")],
        maps={"#b5563c": "#8f94ad", "#e07a3f": "#c3c6d4", "#7e3a2c": "#5c6478", "#5c6478": "#f2f0e9"},
        variants=[{"#e3c58b": "#e07a3f", "#cdb88a": "#b5563c"}, {"#e3c58b": "#3fa38a", "#cdb88a": "#2f5a3a"}, {"#e3c58b": "#e0c04a", "#cdb88a": "#d9a53f"},
                  {"#e3c58b": "#c0506a", "#cdb88a": "#9c2a2a"}, {"#e3c58b": "#3fa38a", "#cdb88a": "#2f5a3a"}, {"#e3c58b": "#f2f0e9", "#cdb88a": "#e6e3d9"}, None,
                  {"#e3c58b": "#e0c04a", "#cdb88a": "#d9a53f"}],
        extras={"signature": palm}),
}
if __name__ == "__main__":
    man_path = os.path.join(KIT, "manifest.json"); man = json.load(open(man_path))
    for name, spec in STYLES.items():
        sizes = style(name, **spec)
        man = [e for e in man if e["style"] != name] + [{"file": f"regions/{name}-{r}.png", "kind": "building", "style": name, "role": r.split("-")[0], "size": [w, h]} for r, w, h in sizes]
        print(name, [s[1:] for s in sizes])
    # the snowy Alps: the same chalets with snow on every roof
    for role in ROLES:
        a = snow(load("alpes-savoie", role)); Image.fromarray(a, "RGBA").save(os.path.join(R, f"alpes-savoie-snow-{role}.png"))
    man = [e for e in man if e["style"] != "alpes-savoie-snow"] + [{"file": f"regions/alpes-savoie-snow-{r}.png", "kind": "building", "style": "alpes-savoie-snow", "role": r.split("-")[0], "snow": True} for r in ROLES]
    json.dump(man, open(man_path, "w"), indent=1)
    print("styles:", len({e["style"] for e in man}))
