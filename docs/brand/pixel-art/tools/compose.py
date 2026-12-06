"""Compose a town strip from the kit, the way the site's generator will: a landscape behind, the region's
buildings along one street (seeded by the town's code), the landmark among them. usage: compose.py <kit> <out>"""
import sys, os, json, random
from PIL import Image

KIT, OUT = sys.argv[1], sys.argv[2]
man = json.load(open(os.path.join(KIT, "manifest.json")))["entries"]
img = lambda f: Image.open(os.path.join(KIT, f)).convert("RGBA")
W, H = 480, 150

def town(style, rng, landmark=None, seed=1, density=0.85, lm_at=0.62):
    r = random.Random(seed)
    sky = Image.new("RGBA", (W, H), (11, 13, 24, 255))
    for _ in range(40): sky.putpixel((r.randrange(W), r.randrange(0, 70)), (143, 148, 173, 255) if r.random() < .7 else (195, 198, 212, 255))
    back = img(f"ranges/{rng}.png")
    sky.alpha_composite(back, (0, H - back.height - 2))
    pool = {e["role"]: [] for e in man if e.get("style") == style}
    for e in man:
        if e.get("style") == style: pool[e["role"]].append(e["file"])
    street = [r.choice(pool["house"]) for _ in range(3)] + [pool["church"][0]] + [r.choice(pool["house"]) for _ in range(2)] + [pool["mairie"][0]] + [r.choice(pool["house"]) for _ in range(2)] + [pool["signature"][0]]
    x = 4; placed = []
    lm = img(f"landmarks/{landmark}.png") if landmark else None
    lm_x = int(W * lm_at - (lm.width // 2 if lm else 0))
    for f in street:
        if r.random() > density: x += r.randrange(10, 26); continue
        b = img(f)
        if lm and x + b.width > lm_x - 2 and x < lm_x + lm.width + 2: x = lm_x + lm.width + 4
        if x + b.width > W - 2: break
        placed.append((b, x)); x += b.width + r.randrange(1, 6)
    if lm: sky.alpha_composite(lm, (lm_x, H - lm.height - 2))
    for b, bx in placed: sky.alpha_composite(b, (bx, H - b.height - 2))
    for xx in range(W):
        for yy in (H - 2, H - 1): sky.putpixel((xx, yy), (13, 15, 26, 255))
    return sky

SAMPLES = [("Marseille", "provence-mediterranee", "mer-mediterranee", "marseille"), ("Strasbourg", "alsace", "vosges", "strasbourg"),
           ("Lille", "nord-flandres", "campagne", "lille"), ("Toulouse", "sud-ouest", "pyrenees", "toulouse"),
           ("Un village de Savoie", "alpes-savoie-snow", "alpes", None), ("Un port breton", "bretagne", "cote-bretagne", None),
           ("Clermont-Ferrand (sans repère : l'Assemblée)", "auvergne-massif-central", "massif-central", "assemblee-nationale"),
           ("Bordeaux", "loire-centre", "mer-atlantique", "bordeaux")]
if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    k = 2; sheet = Image.new("RGBA", (W * k, len(SAMPLES) * (H * k + 8)), (242, 240, 233, 255))
    for i, (name, st, rg, lm) in enumerate(SAMPLES):
        t = town(st, rg, lm, seed=i + 3)
        t.save(os.path.join(OUT, f"sample-{i + 1}.png"))
        sheet.alpha_composite(t.resize((W * k, H * k), Image.NEAREST), (0, i * (H * k + 8)))
    sheet.save(os.path.join(OUT, "samples.png")); print(sheet.size)
