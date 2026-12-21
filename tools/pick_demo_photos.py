#!/usr/bin/env python3
"""Copy the selected Commons photos into the app as optimised demo images + credits."""
import json, os
from PIL import Image

BASE = "/workspace/hayat-ai"
idx = {i["idx"]: i for i in json.load(open(f"{BASE}/lab/candidates/index.json"))}

PICK = {
    "road_damage": [0, 3, 6],
    "waste": [16, 19, 20],
    "water_leakage": [23, 24, 27],
    "lighting": [32, 38, 41],
    "accessibility": [44, 46, 47],
}

credits = []
for cat, picks in PICK.items():
    for n, i in enumerate(picks, start=1):
        src = idx[i]
        im = Image.open(os.path.join(BASE, "lab/candidates", src["file"])).convert("RGB")
        im.thumbnail((1100, 1100))
        out = f"{BASE}/assets/demo/{cat}-{n}.jpg"
        im.save(out, quality=80, optimize=True, progressive=True)
        credits.append({
            "file": f"assets/demo/{cat}-{n}.jpg",
            "category": cat,
            "title": src["title"],
            "license": src["license"],
            "artist": src["artist"] or "Wikimedia Commons contributor",
            "page": src["page"],
            "bytes": os.path.getsize(out),
        })
        print(out, os.path.getsize(out))

json.dump(credits, open(f"{BASE}/assets/demo/CREDITS.json", "w"), ensure_ascii=False, indent=1)
print("total bytes:", sum(c["bytes"] for c in credits))
