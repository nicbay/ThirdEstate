"""Landmarks drawn in code from geometric shapes, at the kit's night palette and a scale that towers over the
houses (houses are 35-60 px tall; landmarks 70-130). Light from the upper left: lit faces one tone lighter.
usage: python landmarks.py <out_dir> [name ...]"""
import math, sys, os
from PIL import Image

hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
P = {k: hx(v) for k, v in dict(
    ink="#0d0f1a", dark="#141728", win="#1d2236", lamp="#ffd37a", gold="#d9a53f", gold2="#b59a55", bronze="#8c7a4a", bronze2="#5a3a28",
    stone="#ece3cf", stone2="#e3c58b", stone3="#cdb88a", stone4="#b59a55", grey="#9a9a94", grey2="#686d77", grey3="#474c56",
    white="#f2f0e9", white2="#cfcabb", white3="#b8b4aa", slate="#343a58", slate2="#5c6478", red="#b0625a", red2="#c47a6a", red3="#8c4a3c",
    green="#2c4733", green2="#3f5a35", forest="#16261d", sea="#1b2a4a", sea2="#2b3f6a", crest="#5470ff", sand="#cdb88a", sand2="#b59a55").items()}

class Canvas:
    def __init__(self, w, h): self.w, self.h = w, h; self.im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); self.px = self.im.load()
    def dot(self, x, y, c):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < self.w and 0 <= y < self.h: self.px[x, y] = P[c] if isinstance(c, str) else c
    def rect(self, x0, y0, x1, y1, c):
        for y in range(int(y0), int(y1)):
            for x in range(int(x0), int(x1)): self.dot(x, y, c)
    def poly(self, pts, c):
        ys = [p[1] for p in pts]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            xs = []
            for i in range(len(pts)):
                (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % len(pts)]
                if (y0 <= y + 0.5 < y1) or (y1 <= y + 0.5 < y0): xs.append(x0 + (y + 0.5 - y0) * (x1 - x0) / (y1 - y0))
            xs.sort()
            for a, b in zip(xs[::2], xs[1::2]):
                for x in range(int(round(a)), int(round(b))): self.dot(x, y, c)
    def ellipse(self, cx, cy, rx, ry, c, half=None):
        for y in range(int(cy - ry), int(cy + ry) + 1):
            for x in range(int(cx - rx), int(cx + rx) + 1):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 and (half != "top" or y <= cy): self.dot(x, y, c)
    def clear_ellipse(self, cx, cy, rx, ry, half="top"):
        for y in range(int(cy - ry), int(cy + ry) + 1):
            for x in range(int(cx - rx), int(cx + rx) + 1):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 and (half != "top" or y <= cy):
                    if 0 <= x < self.w and 0 <= y < self.h: self.px[x, y] = (0, 0, 0, 0)
    def line(self, x0, y0, x1, y1, c):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(n + 1): self.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c)
    def window(self, x, y, w=2, h=3, lit=True):
        self.rect(x, y, x + w, y + h, "lamp" if lit else "win")
    def outline(self, c="ink"):
        """A one-pixel dark outline around the whole silhouette."""
        src = self.im.copy().load(); w, h = self.w, self.h
        for y in range(h):
            for x in range(w):
                if src[x, y][3] == 0 and any(0 <= x + dx < w and 0 <= y + dy < h and src[x + dx, y + dy][3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    self.px[x, y] = P[c]
    def texture(self, seed=1):
        """Speckle each material with its lighter and darker tone, and lay faint mortar courses on stone."""
        V = {"stone": ("white", "stone2"), "stone2": ("stone", "stone3"), "stone3": ("stone2", "stone4"), "white": ("white", "white2"),
             "white2": ("white", "white3"), "red": ("red2", "red3"), "red2": ("red2", "red"), "red3": ("red", "red3"), "grey": ("white3", "grey2"),
             "grey2": ("grey", "grey3"), "green": ("green2", "forest"), "slate": ("slate2", "dark"), "slate2": ("slate2", "slate"), "gold": ("gold", "gold2")}
        inv = {P[k]: k for k in V}
        for y in range(self.h):
            for x in range(self.w):
                c = self.px[x, y]
                if c[3] == 0 or c not in inv: continue
                name = inv[c]; hsh = (x * 73856093 ^ y * 19349663 ^ seed * 83492791) & 1023
                light, dark = V[name]
                if name.startswith(("stone", "white", "red", "grey")) and y % 4 == 3 and hsh % 3: self.px[x, y] = P[dark]
                elif hsh < 90: self.px[x, y] = P[light]
                elif hsh > 930: self.px[x, y] = P[dark]
    def trim(self):
        bb = self.im.getbbox(); return self.im.crop(bb) if bb else self.im

def hill(cv, cx, base, half, h, top="green", body="grey2", rocks=True):
    for x in range(int(cx - half), int(cx + half)):
        t = abs(x - cx) / half; y0 = base - h * (1 - t ** 2)
        for y in range(int(y0), base):
            n = ((x // 4) * 7349 ^ (y // 3) * 3191) & 15
            rock = rocks and n < 4 and y > y0 + 3
            cv.dot(x, y, ("grey" if x < cx else "grey2") if rock else ("green" if y < y0 + 5 or (x + y) % 5 else "forest"))
    for x in range(int(cx - half) + 3, int(cx + half) - 3, 5):  # clumps of trees along the slope
        t = abs(x - cx) / half; y0 = base - h * (1 - t ** 2)
        cv.ellipse(x, y0 + 1, 3, 2, "forest"); cv.dot(x - 1, y0 - 1, "green2")

def eiffel():
    W, H = 70, 132; cv = Canvas(W, H); cx = W / 2
    def half_w(y):  # the tower's outline: a concave curve from the base to the top
        t = (H - y) / H
        return 2 + 31 * (1 - t) ** 2.4
    for y in range(8, H):
        hw = half_w(y)
        for x in range(int(cx - hw), int(cx + hw) + 1):
            d = abs(x - cx)
            lattice = (x + y) % 4 == 0 or (x - y) % 4 == 0
            edge = d > hw - 2
            if y > 104 and d < (y - 104) * 0.9 + 4 and abs(x - cx) < 18:  # the great arch between the legs
                arch = ((x - cx) / 17) ** 2 + ((y - H) / 26) ** 2 < 1
                if arch: continue
            if edge or lattice: cv.dot(x, y, "gold" if x < cx else "gold2")
            elif y < 104 or d > 12: cv.dot(x, y, "bronze2")
    for py, extra in ((104, 4), (74, 3), (36, 2)):  # the platforms, with lit windows
        hw = half_w(py) + extra
        cv.rect(cx - hw, py - 2, cx + hw + 1, py + 1, "bronze")
        for x in range(int(cx - hw) + 1, int(cx + hw), 3): cv.dot(x, py - 1, "lamp")
    cv.rect(cx - 1, 2, cx + 1, 9, "gold"); cv.dot(cx, 0, "gold2"); cv.dot(cx, 1, "gold2")
    cv.texture(1)
    return cv.trim()

def notre_dame_garde():
    W, H = 96, 104; cv = Canvas(W, H)
    hill(cv, 48, H, 52, 34)
    base = H - 30
    # the basilica body, striped stone, its dome on the west
    for y in range(base - 22, base):
        for x in range(16, 64): cv.dot(x, y, "stone" if (y // 2) % 2 else "grey")
    cv.poly([(14, base - 22), (66, base - 22), (60, base - 28), (20, base - 28)], "slate")
    cv.ellipse(28, base - 30, 10, 9, "stone", half="top"); cv.rect(20, base - 31, 37, base - 27, "grey")
    cv.dot(28, base - 41, "gold"); cv.dot(28, base - 40, "gold")
    for x in range(20, 62, 6): cv.window(x, base - 16, 2, 5, lit=x % 12 == 2)
    # the bell tower, with the gilded statue
    tx = 66
    for y in range(base - 70, base):
        for x in range(tx, tx + 14): cv.dot(x, y, "stone" if (y // 2) % 2 else "grey")
    for y in range(base - 58, base - 46): cv.rect(tx + 3, y, tx + 11, y + 1, "win" if (y % 3) else "stone")
    cv.rect(tx + 4, base - 64, tx + 10, base - 59, "lamp")
    cv.poly([(tx - 1, base - 70), (tx + 15, base - 70), (tx + 12, base - 76), (tx + 2, base - 76)], "stone2")
    cv.rect(tx + 5, base - 86, tx + 9, base - 76, "stone2")
    cv.rect(tx + 5, base - 96, tx + 9, base - 86, "gold"); cv.rect(tx + 6, base - 100, tx + 8, base - 96, "gold"); cv.dot(tx + 4, base - 92, "gold"); cv.dot(tx + 9, base - 92, "gold")
    cv.texture(2); cv.outline()
    return cv.trim()

def fourviere():
    W, H = 110, 96; cv = Canvas(W, H)
    hill(cv, 55, H, 60, 22, rocks=False)
    for x in range(4, W - 4, 7): cv.ellipse(x, H - 18, 4, 3, "forest")
    base = H - 18
    cv.rect(26, base - 30, 82, base, "white")
    cv.rect(26, base - 30, 54, base, "white")
    cv.rect(54, base - 30, 82, base, "white2")
    for x in range(32, 78, 8):  # the arcade of the portico
        cv.rect(x, base - 14, x + 4, base, "win"); cv.ellipse(x + 2, base - 14, 2, 2, "win", half="top")
    cv.poly([(40, base - 30), (68, base - 30), (54, base - 40)], "white2")  # the pediment
    for tx in (22, 34, 70, 82):  # the four octagonal towers, crenellated
        cv.rect(tx - 4, base - 44, tx + 4, base, "white" if tx < 54 else "white2")
        for x in range(tx - 4, tx + 5, 2): cv.dot(x, base - 45, "white")
        cv.window(tx - 1, base - 36, 2, 5, lit=False)
    cv.rect(52, base - 54, 56, base - 40, "white"); cv.rect(51, base - 58, 57, base - 54, "gold")  # the statue on top
    # the metal tower beside it
    mx = 100
    for y in range(base - 56, base):
        hw = 1 + (y - (base - 56)) * 4 // 56
        for x in range(mx - hw, mx + hw + 1):
            if (x + y) % 3 == 0 or abs(x - mx) == hw: cv.dot(x, y, "grey")
    cv.dot(mx, base - 58, "lamp")
    cv.texture(3); cv.outline()
    return cv.trim()

def strasbourg():
    W, H = 66, 132; cv = Canvas(W, H)
    base = H; top = H - 56
    for y in range(top, base):
        for x in range(8, 58): cv.dot(x, y, "red" if x < 33 else "red3")
    for x in range(12, 56, 5): cv.rect(x, top + 6, x + 2, base - 4, "red2" if x < 33 else "red")  # vertical tracery
    cv.ellipse(33, top + 20, 9, 9, "red3"); cv.ellipse(33, top + 20, 7, 7, "lamp")
    for a in range(0, 360, 45):
        cv.line(33, top + 20, 33 + 7 * math.cos(math.radians(a)), top + 20 + 7 * math.sin(math.radians(a)), "red3")
    for x in (14, 28, 42):  # three portals
        cv.rect(x, base - 16, x + 8, base, "win"); cv.poly([(x, base - 16), (x + 8, base - 16), (x + 4, base - 24)], "win")
    cv.rect(8, top - 18, 26, top, "red")  # the north tower, carrying the spire
    for x in range(10, 25, 4): cv.rect(x, top - 15, x + 2, top - 3, "win")
    for y in range(4, top - 18):  # the single openwork spire, stepped
        t = (y - 4) / (top - 22); hw = 1 + 8 * t
        for x in range(int(17 - hw), int(17 + hw) + 1):
            if abs(x - 17) >= hw - 1 or (x + y) % 3 == 0 or y % 6 == 0: cv.dot(x, y, "red2" if x <= 17 else "red")
    cv.dot(17, 2, "red2"); cv.dot(17, 3, "red2")
    cv.rect(40, top - 8, 58, top, "red3")  # the unbuilt south tower: a flat stump
    cv.texture(4); cv.outline()
    return cv.trim()

def mont_saint_michel():
    W, H = 124, 116; cv = Canvas(W, H)
    for x in range(W):
        for y in range(H - 6, H): cv.dot(x, y, "sand2" if (x // 9 + y) % 3 else "sea2")
    base = H - 6
    for x in range(10, 114):  # a rounded granite rock
        t = abs(x - 62) / 52; y0 = base - 44 * (1 - t ** 2.2)
        for y in range(int(y0), base): cv.dot(x, y, "grey" if x < 62 else "grey2")
    # the abbey: the massive walls of the Merveille, the church on top, the spire with the golden archangel
    cv.rect(36, base - 66, 90, base - 36, "stone3"); cv.rect(36, base - 66, 62, base - 36, "stone2")
    for x in range(38, 90, 6): cv.rect(x, base - 64, x + 2, base - 36, "stone4")          # buttresses
    for x in range(41, 88, 6): cv.window(x, base - 58, 2, 6, lit=(x // 6) % 3 == 1)
    cv.rect(46, base - 80, 80, base - 66, "stone2"); cv.rect(63, base - 80, 80, base - 66, "stone3")
    cv.poly([(44, base - 80), (82, base - 80), (76, base - 87), (50, base - 87)], "slate")
    for x in range(50, 78, 5): cv.window(x, base - 77, 2, 4, lit=x % 10 == 5)
    cv.rect(58, base - 95, 68, base - 87, "stone3")
    for x in range(59, 67, 3): cv.rect(x, base - 93, x + 1, base - 89, "win")
    cv.poly([(57, base - 95), (69, base - 95), (63, base - 111)], "slate2")
    cv.rect(62, base - 116, 64, base - 111, "gold"); cv.dot(61, base - 114, "gold"); cv.dot(64, base - 114, "gold")
    # the village wrapped around the foot, in front of the rock, and the ramparts
    for x in list(range(14, 50, 5)) + list(range(76, 110, 5)):
        top = base - 26 + abs(x - 62) // 5 + (x % 3)
        cv.rect(x, top, x + 5, base - 8, "stone3" if x < 62 else "stone4")
        cv.poly([(x - 1, top), (x + 6, top), (x + 2.5, top - 4)], "slate")
        cv.window(x + 2, top + 2, 1, 2, lit=(x // 5) % 3 != 0)
    cv.rect(10, base - 10, 114, base - 4, "grey2")
    for x in (12, 36, 88, 112):
        cv.rect(x - 2, base - 15, x + 3, base - 4, "grey")
        for k in range(-2, 4, 2): cv.dot(x + k, base - 16, "grey")
    cv.texture(5); cv.outline()
    return cv.trim()

def nimes():
    W, H = 124, 58; cv = Canvas(W, H)
    base = H
    cv.rect(4, base - 50, W - 4, base, "stone2"); cv.rect(4, base - 50, W // 2, base, "stone")
    cv.rect(2, base - 52, W - 2, base - 49, "stone3")   # the attic cornice
    cv.rect(2, base - 27, W - 2, base - 24, "stone3")   # the cornice between the two tiers
    for tier, (y0, y1) in enumerate(((base - 46, base - 30), (base - 20, base))):
        for x in range(8, W - 10, 9):
            cv.rect(x, y0 + 4, x + 5, y1, "win" if (x // 9 + tier) % 4 else "lamp")
            cv.ellipse(x + 2.5, y0 + 4, 2.5, 3, "win" if (x // 9 + tier) % 4 else "lamp", half="top")
            cv.rect(x + 6, y0, x + 8, y1, "stone3")   # the pilasters
    for x in range(4, W - 4, 4): cv.dot(x, base - 53, "stone3")  # the attic's post holes
    cv.texture(6); cv.outline()
    return cv.trim()

def toulouse():
    """Saint-Sernin: the octagonal brick bell tower, five tiers of arches, a spire."""
    W, H = 62, 128; cv = Canvas(W, H); cx = 31; base = H
    cv.rect(4, base - 26, 58, base, "red"); cv.rect(31, base - 26, 58, base, "red3")          # the nave and transepts
    cv.poly([(2, base - 26), (60, base - 26), (52, base - 34), (10, base - 34)], "red3")
    for x in range(8, 56, 6): cv.window(x, base - 20, 2, 6, lit=(x // 6) % 2 == 0)
    tiers = [(base - 34, 20), (base - 46, 17), (base - 57, 14), (base - 67, 11), (base - 76, 9)]
    for y0, hw in tiers:
        cv.rect(cx - hw, y0 - 12, cx + hw, y0, "red"); cv.rect(cx, y0 - 12, cx + hw, y0, "red3")
        for x in range(cx - hw + 2, cx + hw - 2, 4):
            cv.rect(x, y0 - 9, x + 2, y0 - 3, "win"); cv.dot(x, y0 - 10, "red2"); cv.dot(x + 1, y0 - 10, "red2")
        cv.rect(cx - hw - 1, y0 - 1, cx + hw + 1, y0, "stone3")
    cv.poly([(cx - 8, base - 88), (cx + 8, base - 88), (cx, base - 124)], "red2")
    cv.poly([(cx, base - 88), (cx + 8, base - 88), (cx, base - 124)], "red")
    cv.rect(cx, base - 128, cx + 1, base - 124, "gold")
    cv.texture(7); cv.outline()
    return cv.trim()

def bordeaux():
    """Place de la Bourse, mirrored in the Miroir d'eau."""
    W, H = 140, 76; cv = Canvas(W, H); base = 46
    cv.rect(4, base - 28, W - 4, base, "stone"); cv.rect(W // 2, base - 28, W - 4, base, "stone2")
    cv.rect(56, base - 36, 84, base, "stone"); cv.rect(70, base - 36, 84, base, "stone2")   # the central pavilion
    cv.poly([(54, base - 36), (86, base - 36), (70, base - 44)], "stone3")
    cv.poly([(2, base - 28), (W - 2, base - 28), (W - 8, base - 34), (8, base - 34)], "slate")
    cv.poly([(54, base - 44), (86, base - 44), (80, base - 50), (60, base - 50)], "slate")
    for x in range(8, W - 8, 6):
        for y0 in (base - 24, base - 12): cv.window(x, y0, 3, 7, lit=((x // 6) + y0) % 3 != 0)
    for x in range(3, W - 3):  # the reflection: the façade upside down, darker, broken by ripples
        for y in range(base, H):
            src = cv.px[x, 2 * base - y - 1] if 0 <= 2 * base - y - 1 < H else (0, 0, 0, 0)
            if (y - base) % 4 == 3: cv.dot(x, y, "sea2"); continue
            if src[3]: cv.dot(x, y, "sea2" if src[:3] in (P["stone"][:3], P["stone2"][:3]) else ("gold2" if src[:3] == P["lamp"][:3] else "sea"))
            else: cv.dot(x, y, "sea")
    cv.texture(8); cv.outline()
    return cv.trim()

def nice():
    """The Negresco's pink dome above the Promenade des Anglais, palms and the bay."""
    W, H = 112, 92; cv = Canvas(W, H); base = H - 8
    for x in range(W):
        for y in range(H - 8, H): cv.dot(x, y, "sea" if (x + y) % 7 else "sea2")
    cv.rect(24, base - 44, 88, base, "white"); cv.rect(56, base - 44, 88, base, "white2")
    for x in range(28, 86, 6):
        for y in range(base - 40, base - 4, 7): cv.window(x, y, 3, 4, lit=((x // 6) * 3 + y) % 4 != 0)
    cv.rect(22, base - 46, 90, base - 44, "white3")
    cv.ellipse(56, base - 46, 14, 16, "red2", half="top"); cv.ellipse(56, base - 46, 7, 16, "red", half="top")
    cv.rect(55, base - 68, 57, base - 62, "red3"); cv.dot(56, base - 69, "gold")
    for px_ in (8, 16, 96, 104):  # palms along the Promenade
        for y in range(base - 30, base): cv.dot(px_ + (base - y) // 12, y, "bronze")
        tx, ty = px_ + 2, base - 31
        for d in range(1, 7): cv.dot(tx - d, ty + d // 2, "green"); cv.dot(tx + d, ty + d // 2, "green"); cv.dot(tx - d, ty + d // 2 + 1, "forest"); cv.dot(tx + d, ty + d // 2 + 1, "forest")
    cv.texture(9); cv.outline()
    return cv.trim()

def nantes():
    """The château des ducs de Bretagne: white tuffeau curtain walls, round towers, a slate-roofed palace."""
    W, H = 128, 72; cv = Canvas(W, H); base = H
    cv.rect(8, base - 30, W - 8, base, "white2")
    for x in range(8, W - 8, 4): cv.rect(x, base - 33, x + 2, base - 30, "white2")
    cv.rect(40, base - 52, 92, base - 30, "white"); cv.rect(66, base - 52, 92, base - 30, "white2")
    cv.poly([(38, base - 52), (94, base - 52), (86, base - 64), (46, base - 64)], "slate")
    for x in range(46, 90, 8): cv.rect(x, base - 62, x + 4, base - 56, "white"); cv.window(x + 1, base - 60, 2, 3, lit=x % 16 == 6)
    for x in range(44, 90, 7): cv.window(x, base - 46, 3, 6, lit=(x // 7) % 2 == 0)
    for tx in (10, 36, 96, 120):  # the round towers
        cv.rect(tx - 7, base - 40, tx + 7, base, "white"); cv.rect(tx, base - 40, tx + 7, base, "white2")
        for k in range(-7, 8, 3): cv.dot(tx + k, base - 41, "white")
        cv.window(tx - 1, base - 32, 2, 4, lit=False)
    cv.rect(58, base - 16, 70, base, "win"); cv.ellipse(64, base - 16, 6, 5, "win", half="top")   # the gate
    cv.texture(10); cv.outline()
    return cv.trim()

def lille():
    """The town hall's belfry: a tall brick tower with a clock and a crowned top."""
    W, H = 46, 132; cv = Canvas(W, H); cx = 23; base = H
    cv.rect(2, base - 22, 44, base, "red"); cv.rect(23, base - 22, 44, base, "red3")
    for x in range(5, 42, 6): cv.window(x, base - 16, 2, 6, lit=x % 12 == 5)
    cv.rect(cx - 9, base - 104, cx + 9, base - 22, "red"); cv.rect(cx, base - 104, cx + 9, base - 22, "red3")
    for y in range(base - 98, base - 26, 8): cv.rect(cx - 6, y, cx - 4, y + 5, "win"); cv.rect(cx + 4, y, cx + 6, y + 5, "win")
    cv.rect(cx - 9, base - 108, cx + 9, base - 104, "stone3")
    cv.ellipse(cx, base - 92, 5, 5, "white"); cv.line(cx, base - 92, cx, base - 95, "ink"); cv.line(cx, base - 92, cx + 2, base - 92, "ink")
    cv.rect(cx - 6, base - 118, cx + 6, base - 108, "red2")
    for x in range(cx - 6, cx + 7, 3): cv.rect(x, base - 121, x + 1, base - 118, "red2")
    cv.poly([(cx - 4, base - 121), (cx + 4, base - 121), (cx, base - 130)], "slate2"); cv.dot(cx, base - 131, "gold")
    cv.texture(11); cv.outline()
    return cv.trim()

def montpellier():
    """The Arc de triomphe of the Porte du Peyrou."""
    W, H = 70, 70; cv = Canvas(W, H); base = H
    cv.rect(4, base - 58, 66, base, "stone"); cv.rect(35, base - 58, 66, base, "stone2")
    cv.rect(2, base - 62, 68, base - 58, "stone3"); cv.rect(8, base - 70, 62, base - 62, "stone2")
    cv.rect(22, base - 40, 48, base, "win"); cv.ellipse(35, base - 40, 13, 10, "win", half="top")
    for x in (8, 56): cv.rect(x, base - 52, x + 6, base - 6, "stone3")
    cv.rect(22, base - 56, 48, base - 52, "stone3")
    cv.texture(12); cv.outline()
    return cv.trim()

def reims():
    """Reims cathedral's west front: two towers, the great rose, three deep portals."""
    W, H = 80, 112; cv = Canvas(W, H); base = H
    cv.rect(8, base - 74, 72, base, "stone"); cv.rect(40, base - 74, 72, base, "stone2")
    for tx in (8, 56):
        cv.rect(tx, base - 104, tx + 16, base - 74, "stone" if tx < 40 else "stone2")
        for x in range(tx + 2, tx + 15, 4): cv.rect(x, base - 100, x + 2, base - 80, "win")
        for x in range(tx, tx + 17, 3): cv.dot(x, base - 105, "stone3")
    cv.poly([(26, base - 74), (54, base - 74), (40, base - 90)], "stone3")
    cv.ellipse(40, base - 56, 11, 11, "stone3"); cv.ellipse(40, base - 56, 9, 9, "lamp")
    for a in range(0, 360, 30): cv.line(40, base - 56, 40 + 9 * math.cos(math.radians(a)), base - 56 + 9 * math.sin(math.radians(a)), "stone3")
    for x0, w in ((12, 14), (33, 14), (54, 14)):
        cv.rect(x0, base - 26, x0 + w, base, "win"); cv.poly([(x0, base - 26), (x0 + w, base - 26), (x0 + w / 2, base - 40)], "win")
        cv.poly([(x0 - 1, base - 26), (x0 + w + 1, base - 26), (x0 + w / 2, base - 44)], "stone3")
        cv.rect(x0, base - 26, x0 + w, base, "win"); cv.poly([(x0 + 1, base - 26), (x0 + w - 1, base - 26), (x0 + w / 2, base - 38)], "win")
    cv.texture(13); cv.outline()
    return cv.trim()

ALL = {"paris": eiffel, "marseille": notre_dame_garde, "lyon": fourviere, "strasbourg": strasbourg, "mont-saint-michel": mont_saint_michel, "nimes": nimes,
       "toulouse": toulouse, "bordeaux": bordeaux, "nice": nice, "nantes": nantes, "lille": lille, "montpellier": montpellier, "reims": reims}
if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for name in (sys.argv[2:] or ALL):
        im = ALL[name](); im.save(os.path.join(out, name + ".png")); print(name, im.size)
