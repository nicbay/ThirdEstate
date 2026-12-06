"""A countryside strip at night, tileable left to right: rolling hills, ploughed fields, a pasture fence, hedges
and woods, and a small village (church, town hall, two houses) plus one lone farmhouse, cut from the cleaned
rooftop strip. Native 480x50 px, drawn at 3x on the site."""
from PIL import Image
import math, random

W, H = 480, 50
random.seed(7)
hexc = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
FAR = hexc("#1d2236")      # far hills, night blue (brand night panel)
FOREST = hexc("#16261d")   # night greens: illustration only
FIELD = hexc("#213a2b")
FIELD2 = hexc("#2c4733")
LEAF = hexc("#3f5a35")
POST = hexc("#474c56")
STAR = [hexc("#8f94ad"), hexc("#c3c6d4")]

img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
px = img.load()

def wave(x, base, parts):
    return base + sum(a * math.sin(2 * math.pi * k * x / W + p) for a, k, p in parts)

# stars
for _ in range(26):
    x, y = random.randrange(W), random.randrange(0, 20)
    px[x, y] = random.choice(STAR)

far = [round(wave(x, 25, [(4, 2, 0.3), (2, 5, 1.1)])) for x in range(W)]
mid = [round(wave(x, 35, [(3, 3, 0.5), (1.5, 7, 2.0)])) for x in range(W)]
near = [round(wave(x, 45, [(1.5, 4, 0.0), (1, 9, 1.3)])) for x in range(W)]

for x in range(W):
    for y in range(far[x], H): px[x, y] = FAR
    for y in range(mid[x], H):
        # ploughed fields: stripes every 3 rows, in patches separated by hedges every ~48 px
        patch = (x // 48) % 3
        stripe = ((y - mid[x]) // 2) % 2 == 0 and patch != 1
        px[x, y] = FIELD2 if stripe else FIELD
    for y in range(near[x], H): px[x, y] = FOREST
# hedges between field patches (one dark column with a leafy top)
for x in range(0, W, 48):
    for y in range(mid[x] - 2, near[x]): px[x % W, y] = FOREST
    px[x % W, mid[x] - 3] = LEAF

def tree(cx, base, r):
    for dy in range(-2 * r, 1):
        for dx in range(-r, r + 1):
            if dx * dx + (dy + r) ** 2 <= r * r + r:
                x, y = (cx + dx) % W, base + dy
                if 0 <= y < H: px[x, y] = FOREST
    px[(cx - r // 2) % W, base - 2 * r + 1] = LEAF
    px[(cx - r // 2 + 1) % W, base - 2 * r + 2] = LEAF
    if r >= 3: px[(cx - r + 1) % W, base - r] = LEAF

def poplar(cx, base, h):
    for i in range(h):
        w = 1 if i < 2 or i > h - 3 else 2
        for dx in range(-w + 1, w):
            px[(cx + dx) % W, base - i] = FOREST
    px[cx % W, base - h + 2] = LEAF

# woods on the left hills
for cx in range(14, 132, 7):
    tree(cx + random.randrange(-2, 3), mid[cx % W] + 3, random.choice([3, 4, 4, 5]))
for cx in range(20, 128, 11):
    tree(cx, near[cx % W] + 2, random.choice([3, 4]))
# a row of poplars along a road on the right
for cx in range(410, 476, 6):
    poplar(cx, near[cx % W], random.choice([12, 14, 15]))
# a pasture fence
for x in range(300, 372):
    y = near[x] - 2
    if x % 5 == 0:
        px[x, y - 2] = POST; px[x, y - 1] = POST; px[x, y] = POST
    px[x, y - 1] = POST

# the village, from the cleaned rooftop strip (left out with "bare": a backdrop for the town strips, whose
# buildings come from the town's own style)
import sys
BARE = "bare" in sys.argv
if not BARE:
    src = Image.open("out/roofs-tile.png")
    def put(x0, x1, at):
        piece = src.crop((x0, 0, x1, src.height))
        img.alpha_composite(piece, (at, H - piece.height))
    put(75, 115, 168)     # a house
    put(238, 254, 212)    # the church tower
    put(29, 75, 230)      # a house with a lit dormer
    put(310, 353, 280)    # the town hall with its flag
    put(115, 167, 380)    # a lone farmhouse
tree(162, H - 1, 4)
tree(330, H - 1, 3)
tree(436 - 4, H - 1, 4)
if BARE:
    for cx in (200, 240, 270, 300, 390):   # where the village was: more trees and hedges
        tree(cx, H - 1, 3 + cx % 2)
    img.save(sys.argv[sys.argv.index("bare") + 1]); print("bare countryside written"); raise SystemExit
img.save("out/country-tile.png", optimize=True)
img.resize((W * 3, H * 3), Image.NEAREST).save("out/country-tile@3x.png", optimize=True)
row = Image.new("RGBA", (W * 2, H), hexc("#0b0d18"))
row.alpha_composite(img, (0, 0)); row.alpha_composite(img, (W, 0))
row.resize((W * 4, H * 4), Image.NEAREST).save("out/country-check.png")
print("ok", img.size)
