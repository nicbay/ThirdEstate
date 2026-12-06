"""The 11 landscape backdrops of the town strips, drawn in code: night palette, transparent sky, seamless left to
right (every shape is periodic over the width or wrapped). Native 480x50; drawn at 3x on the site.
usage: python landscapes.py <out_dir>"""
import math, random, sys, os
from PIL import Image

W, H = 480, 50
hexc = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
C = {k: hexc(v) for k, v in dict(
    night="#0b0d18", far="#1d2236", far2="#343a58", rock="#474c56", rock2="#5c6478", rock3="#686d77", light="#8f94ad",
    pale="#c3c6d4", snow="#ffffff", forest="#16261d", field="#213a2b", field2="#2c4733", leaf="#3f5a35", grass="#4a5a2a",
    sea="#1b2a4a", sea2="#2b3f6a", crest="#5470ff", sand="#cdb88a", sand2="#b59a55", chalk="#e6e3d9", chalk2="#cfcabb",
    granite="#9a9a94", lava="#2f2f33", lamp="#ffd37a", red="#e1000f", white="#f2f0e9", ink="#0d0f1a").items()}

def new(): return Image.new("RGBA", (W, H), (0, 0, 0, 0))
def wave(x, base, parts): return base + sum(a * math.sin(2 * math.pi * k * x / W + p) for a, k, p in parts)
def fill_below(px, x, y, col, to=H):
    for yy in range(max(0, int(y)), to): px[x % W, yy] = col

def ridge(seed, n, base, amp, sharp=True):
    """A periodic mountain profile: n peaks, jagged (sharp) or rounded."""
    rnd = random.Random(seed)
    peaks = [(i * W / n + rnd.uniform(-W / n / 4, W / n / 4), base - amp * rnd.uniform(0.55, 1.0)) for i in range(n)]
    prof = []
    for x in range(W):
        best = base
        for px_, py in peaks:
            for shift in (-W, 0, W):
                d = abs(x - (px_ + shift))
                half = W / n * rnd.uniform(0.5, 0.5) * (0.9 if sharp else 1.2)
                if d < half:
                    t = d / half
                    y = py + (base - py) * (t if sharp else t * t * (3 - 2 * t))
                    best = min(best, y)
        if sharp: best += random.Random(seed * 1000 + x // 2).choice([0, 0, 0, 1])
        prof.append(best)
    return prof

def snowcap(px, prof, depth, col=C["snow"], shade=C["pale"]):
    for x in range(W):
        top = int(prof[x])
        slope = prof[(x + 1) % W] - prof[x - 1]
        for k in range(depth + (2 if prof[x] < min(prof) + 4 else 0)):
            y = top + k
            if 0 <= y < H: px[x, y] = shade if slope > 0 else col

def stars(px, seed, n=18, below=18):
    r = random.Random(seed)
    for _ in range(n): px[r.randrange(W), r.randrange(0, below)] = r.choice([C["light"], C["pale"]])

def firs(px, seed, base_prof, every=4, h=(5, 9), col=C["forest"], hi=C["leaf"]):
    r = random.Random(seed)
    for x0 in range(0, W, every):
        x0 += r.randrange(0, 3); hh = r.randrange(*h); b = int(base_prof[x0 % W]) + 1
        for i in range(hh):
            w = max(0, (i * 2) // 3 // 2)
            for dx in range(-w, w + 1):
                if 0 <= b - (hh - i) < H: px[(x0 + dx) % W, b - (hh - i)] = col
        px[x0 % W, b - hh + 1] = hi

def round_trees(px, seed, base_prof, every=6, r_=(2, 4)):
    rnd = random.Random(seed)
    for cx in range(0, W, every):
        cx += rnd.randrange(-1, 2); r = rnd.randrange(*r_); b = int(base_prof[cx % W]) + 2
        for dy in range(-2 * r, 1):
            for dx in range(-r, r + 1):
                if dx * dx + (dy + r) ** 2 <= r * r + r and 0 <= b + dy < H: px[(cx + dx) % W, b + dy] = C["forest"]
        px[(cx - r // 2) % W, b - 2 * r + 1] = C["leaf"]

def sea(px, top, seed, calm=True):
    r = random.Random(seed)
    for x in range(W): fill_below(px, x, top, C["sea"])
    for y in range(top, H):
        if (y - top) % 3 == 1:
            for _ in range(5 if calm else 9):
                x = r.randrange(W); L = r.randrange(2, 5)
                for k in range(L): px[(x + k) % W, y] = C["sea2"] if (y - top) > 4 else C["crest"]

def lighthouse(px, x, base):
    for y in range(base - 10, base):
        for dx in range(-1, 2): px[x + dx, y] = C["white"] if (y - base) % 4 not in (0, 1) else C["red"]
    for dx in range(-1, 2): px[x + dx, base - 11] = C["ink"]
    px[x, base - 12] = C["lamp"]; px[x, base - 13] = C["ink"]

def save(img, out, name):
    img.save(os.path.join(out, name + ".png"))
    img.resize((W * 3, H * 3), Image.NEAREST).save(os.path.join(out, name + "@3x.png"))

def alpes():
    im = new(); px = im.load(); stars(px, 1)
    far = ridge(11, 7, 34, 26); near = ridge(12, 9, 42, 18)
    for x in range(W): fill_below(px, x, far[x], C["far2"])
    snowcap(px, far, 3, C["pale"], C["light"])
    for x in range(W): fill_below(px, x, near[x], C["rock"])
    snowcap(px, near, 4)
    foot = [wave(x, 44, [(1.5, 5, 0.3)]) for x in range(W)]
    for x in range(W): fill_below(px, x, foot[x] + 2, C["forest"])
    firs(px, 13, foot, every=3, h=(5, 10))
    return im

def pyrenees():
    im = new(); px = im.load(); stars(px, 2)
    far = ridge(21, 6, 36, 22); near = ridge(22, 8, 43, 16)
    for x in range(W): fill_below(px, x, far[x], C["far2"])
    for x in range(W): fill_below(px, x, near[x], C["rock"])
    for x in range(W):  # pale rock faces on the lit side
        if near[(x + 1) % W] > near[x - 1] and (x // 2) % 3 == 0: px[x, int(near[x]) + 1] = C["rock3"]
    foot = [wave(x, 45, [(1.2, 4, 1.0)]) for x in range(W)]
    for x in range(W): fill_below(px, x, foot[x], C["field"])
    firs(px, 23, foot, every=5, h=(4, 8))
    return im

def massif_central():
    im = new(); px = im.load(); stars(px, 3)
    r = random.Random(31)
    def cones(n, base, hmin, hmax, wmin, wmax, seed):
        rr = random.Random(seed); prof = [float(base)] * W; side = [0] * W
        for i in range(n):
            cx = i * W / n + rr.uniform(-12, 12); h = rr.uniform(hmin, hmax); half = rr.uniform(wmin, wmax)
            for x in range(W):
                d = (x - cx + W / 2) % W - W / 2
                if abs(d) < half:
                    t = abs(d) / half; y = base - h * (1 - t ** 1.5)
                    if abs(d) < 2.5 and h > 14: y += 2          # the crater rim
                    if y < prof[x]: prof[x] = y; side[x] = -1 if d < 0 else 1
        return prof, side
    far, _ = cones(11, 38, 6, 12, 14, 22, 32)
    for x in range(W): fill_below(px, x, far[x], C["far"])
    near, side = cones(7, 47, 12, 22, 18, 28, 33)
    for x in range(W):
        top = int(near[x])
        for y in range(top, H): px[x, y] = C["field2"] if side[x] < 0 else C["field"]   # lit west flank, shaded east
        if side[x] < 0 and (x + top) % 4 == 0 and top + 2 < H: px[x, top + 2] = C["leaf"]
    for x in range(W): fill_below(px, x, 47, C["forest"])
    for x in range(0, W, 3): px[x, 46] = C["forest"]
    return im

def vosges():
    im = new(); px = im.load(); stars(px, 4)
    far = [wave(x, 30, [(4, 2, 0.4), (2, 5, 1.7)]) for x in range(W)]
    near = [wave(x, 38, [(4, 3, 1.0), (2, 7, 0.2)]) for x in range(W)]
    for x in range(W): fill_below(px, x, far[x], C["far"])
    for x in range(W): fill_below(px, x, near[x], C["forest"])
    for x in range(0, W):  # forest texture: scattered treetops
        for y in range(int(near[x]), H, 3):
            if (x * 7 + y * 3) % 5 == 0: px[x, y] = C["field2"]
    firs(px, 41, near, every=4, h=(3, 6))
    return im

def jura():
    im = new(); px = im.load(); stars(px, 5)
    for band, (base, col) in enumerate([(26, C["far"]), (33, C["far2"]), (39, C["forest"]), (45, C["field"])]):
        prof = [wave(x, base, [(2, 1 + band, band * 0.7), (0.8, 4 + band, 1.1)]) for x in range(W)]
        for x in range(W): fill_below(px, x, prof[x], col)
        if col in (C["forest"],):
            for x in range(W):
                if x % 3 == 0: px[x, int(prof[x])] = C["leaf"]
        if col == C["field"]:
            for x in range(W):
                if (x // 6) % 2 == 0: px[x, int(prof[x]) + 2] = C["field2"]
    return im

def corse():
    im = new(); px = im.load(); stars(px, 6)
    far = ridge(60, 11, 34, 16)
    for x in range(W): fill_below(px, x, far[x], C["far2"])
    peaks = ridge(61, 7, 40, 26)
    r = random.Random(64)
    peaks = [p + r.choice([0, 0, 1, 2, -1]) for p in peaks]
    for x in range(W): fill_below(px, x, peaks[x], C["rock2"])
    for x in range(W):
        if peaks[(x + 1) % W] > peaks[x - 1]:
            for k in range(2 + (x % 3)): px[x, min(H - 1, int(peaks[x]) + k)] = C["granite"]
    maquis = [wave(x, 42, [(1.5, 6, 0.3), (1, 13, 1.0)]) for x in range(W)]
    for x in range(W): fill_below(px, x, maquis[x], C["field"])
    round_trees(px, 62, maquis, every=11, r_=(2, 3))
    sea(px, 47, 63)
    return im

def mer_mediterranee():
    im = new(); px = im.load(); stars(px, 7)
    sea(px, 42, 71)
    r = random.Random(72)
    stone, face, crack = hexc("#cfcabb"), hexc("#b8b4aa"), hexc("#9a9a94")
    for x0, width, h in ((20, 120, 26), (200, 80, 17), (330, 130, 30)):
        peak = int(width * 0.72)
        for i in range(width):
            x = x0 + i
            if i <= peak: y0 = 43 - h * (i / peak) ** 0.8          # a long slope up from the west
            else: y0 = 43 - h * (1 - ((i - peak) / (width - peak)) ** 3)   # then a sheer drop to the sea
            y0 = int(y0) + r.choice([0, 0, 0, 1])
            for y in range(y0, 43):
                col = stone if i <= peak else face
                if i > peak and (i % 4 == 0 or r.random() < 0.08): col = crack
                if i <= peak and (y - y0) == 1 and i % 3: col = hexc("#2c4733")        # scrub on the slope
                px[x % W, y] = col
        for k in range(2):  # umbrella pines on the crest
            tx = x0 + int(peak * (0.55 + 0.3 * k)); ty = int(43 - h * ((tx - x0) / peak) ** 0.8) - 1
            for dx in range(-4, 5): px[tx % W, ty - 5] = C["forest"]; px[(tx + dx) % W, ty - 5] = C["forest"]
            for dx in range(-3, 4): px[(tx + dx) % W, ty - 6] = C["forest"]
            for dx in range(-2, 3): px[(tx + dx) % W, ty - 7] = C["field2"]
            for y in range(ty - 4, ty + 1): px[tx % W, y] = C["lava"]
    return im

def mer_atlantique():
    im = new(); px = im.load(); stars(px, 8)
    sea(px, 38, 81, calm=False)
    for x in range(W):
        if (x * 5) % 7 < 3: px[x, 38] = C["pale"]  # foam on the crests
    dunes = [wave(x, 44, [(2.5, 3, 0.5), (1, 8, 1.2)]) for x in range(W)]
    for x in range(W): fill_below(px, x, dunes[x], C["sand2"])
    for x in range(W):
        if dunes[(x + 1) % W] > dunes[x - 1]: px[x, int(dunes[x])] = C["sand"]
        if x % 4 == 0: px[x, int(dunes[x]) - 1] = C["grass"]
    return im

def cote_bretagne():
    im = new(); px = im.load(); stars(px, 9)
    sea(px, 39, 91, calm=False)
    r = random.Random(92)
    for cx in range(20, W, 55):
        cx += r.randrange(-10, 10); half = r.randrange(8, 18); h = r.randrange(5, 11)
        for x in range(cx - half, cx + half):
            t = abs(x - cx) / half; top = 46 - h * (1 - t * t) + r.choice([0, 0, 1])
            for y in range(int(top), 47): px[x % W, y] = C["granite"] if x < cx - 1 else C["rock3"]
            px[x % W, int(top)] = C["leaf"] if (x % 3 == 0 and half > 12) else px[x % W, int(top)]
    lighthouse(px, 300, 41)
    for x in range(W): fill_below(px, x, 47, C["rock"])
    return im

def cote_normande():
    im = new(); px = im.load(); stars(px, 10)
    sea(px, 42, 101)
    r = random.Random(102)
    segs = [(0, 150), (175, 300), (330, 455)]
    for a, b in segs:
        prof = [wave(x, 20, [(2, 3, 0.4), (1, 9, 1.2)]) + r.choice([0, 0, 1]) for x in range(a, b)]
        for i, x in enumerate(range(a, b)):
            y0 = int(prof[i]); edge = min(i, b - a - 1 - i)
            if edge < 3: y0 += (3 - edge) * 3          # crumbling ends
            for y in range(y0, 44):
                col = C["chalk"]
                if (x % 7) in (0, 3) and y > y0 + 3: col = C["chalk2"]          # vertical gullies
                if (y - y0) % 6 == 4 and (x // 3) % 2 == 0: col = C["light"]     # flint bands
                px[x, y] = col
            for y in range(y0 - 2, y0): px[x, y] = C["field2"] if (x % 5) else C["leaf"]
    # the Aiguille, a needle of chalk off the arch
    for y in range(26, 44):
        w = 1 if y < 30 else 2
        for dx in range(-w, w + 1): px[312 + dx, y] = C["chalk2"] if dx > 0 else C["chalk"]
    # the arch through the first cliff
    for x in range(118, 140):
        for y in range(30, 44):
            if ((x - 129) / 9) ** 2 + ((y - 44) / 11) ** 2 < 1: px[x, y] = C["sea"] if y >= 42 else (0, 0, 0, 0)
    return im

def volcan():
    im = new(); px = im.load(); stars(px, 11)
    sea(px, 44, 111)
    for x in range(W):
        for s in (0, W):
            d = abs(x - 240 + 0 * s)
        d = min(abs(x - 240), W - abs(x - 240))
        if d < 120:
            t = d / 120; top = 44 - 36 * (1 - t) ** 1.4
            if d < 6: top += 3  # crater
            for y in range(int(top), 44): px[x, y] = C["field"] if y > top + 6 else C["lava"]
    for k in range(6):  # a thin plume
        px[240 + k // 2, 6 - k] = C["light"]
    for cx in (40, 90, 380, 430):  # palms on the shore
        for y in range(38, 44): px[cx + (44 - y) // 3, y] = C["sand2"]
        top = 38; tx = cx + 2
        for dx in range(-4, 5): px[(tx + dx) % W, top - (1 if abs(dx) > 2 else 0)] = C["field2"]
        for dx in (-3, 3): px[(tx + dx) % W, top + 1] = C["field2"]
    return im

if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for name, fn in [("alpes", alpes), ("pyrenees", pyrenees), ("massif-central", massif_central), ("vosges", vosges), ("jura", jura),
                     ("corse", corse), ("mer-mediterranee", mer_mediterranee), ("mer-atlantique", mer_atlantique),
                     ("cote-bretagne", cote_bretagne), ("cote-normande", cote_normande), ("volcan-outre-mer", volcan)]:
        save(fn(), out, name); print(name)
