#!/usr/bin/env python3
import json, os
from PIL import Image, ImageDraw, ImageFont

BASE = "/workspace/hayat-ai/lab"
idx = json.load(open(f"{BASE}/candidates/index.json"))
COLS, CELL = 6, 230
rows = (len(idx) + COLS - 1) // COLS
sheet = Image.new("RGB", (COLS * CELL, rows * (CELL + 22)), "white")
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
except Exception:
    font = ImageFont.load_default()

for n, item in enumerate(idx):
    x, y = (n % COLS) * CELL, (n // COLS) * (CELL + 22)
    try:
        im = Image.open(os.path.join(BASE, "candidates", item["file"])).convert("RGB")
    except Exception:
        continue
    im.thumbnail((CELL - 6, CELL - 6))
    sheet.paste(im, (x + 3, y + 20))
    d.text((x + 4, y + 4), f'{item["idx"]:03d} {item["cat"][:14]}', fill="black", font=font)

sheet.save(f"{BASE}/contact-sheet.jpg", quality=88)
print(sheet.size)
