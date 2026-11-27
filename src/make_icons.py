# Generuje ikony PWA (PNG) do web/icons
from PIL import Image, ImageDraw
import os, sys
out = sys.argv[1]
def icon(size, maskable=False, rounded=False):
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bg = (0, 122, 255, 255)
    if rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=bg)
    else:
        d.rectangle([0, 0, S, S], fill=bg)
    k = 0.78 if maskable else 1.0
    def P(x, y):
        return (S / 2 + (x - 512) * k, S / 2 + (y - 512) * k)
    # paragon z ząbkowanym dołem
    top, bottom, left, right = 200, 830, 300, 724
    pts = [P(left, top), P(right, top), P(right, bottom)]
    teeth = 6
    w = (right - left) / teeth
    for i in range(teeth):
        x1 = right - w * (i + 0.5); x2 = right - w * (i + 1)
        pts += [P(x1, bottom - 46), P(x2, bottom)]
    pts += [P(left, top)]
    d.polygon(pts, fill=(255, 255, 255, 255))
    lines = [(380, 320, 644, (0, 122, 255)), (380, 420, 560, (147, 197, 253)), (380, 520, 610, (147, 197, 253)), (380, 640, 644, (52, 199, 89))]
    for x1, y, x2, c in lines:
        a = P(x1, y); b = P(x2, y + 44)
        d.rounded_rectangle([a, b], radius=22 * k, fill=c + (255,))
    return img.resize((size, size), Image.LANCZOS)
os.makedirs(out, exist_ok=True)
icon(180).convert("RGB").save(f"{out}/apple-touch-icon.png")
icon(192).save(f"{out}/icon-192.png")
icon(512).save(f"{out}/icon-512.png")
icon(512, maskable=True).save(f"{out}/icon-maskable-512.png")
icon(64, rounded=True).save(f"{out}/favicon.png")
print("ok")
