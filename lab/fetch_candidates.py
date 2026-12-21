#!/usr/bin/env python3
"""Fetch candidate images from Wikimedia Commons for the HAYAT AI labeled dataset."""
import json, os, re, sys, urllib.parse, urllib.request, ssl

UA = "HAYAT-AI-research-bot/1.0 (student project; contact: ahmed@example.org)"
OUT = "/workspace/hayat-ai/lab/candidates"
os.makedirs(OUT, exist_ok=True)

QUERIES = {
    "road_damage": ["pothole", "damaged asphalt road", "road surface damage pothole", "broken road pavement"],
    "waste": ["garbage pile street", "litter street waste", "overflowing dumpster", "illegal dumping waste"],
    "water_leakage": ["water leak street", "burst pipe water", "water main leak road", "flooded street water leak"],
    "lighting": ["broken street light", "street lamp night", "dark street night", "streetlight"],
    "accessibility": ["broken sidewalk", "curb ramp", "stairs without ramp", "damaged pavement sidewalk"],
}

ctx = ssl.create_default_context()

def api(params):
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30, context=ctx) as r:
        return json.loads(r.read().decode())

def search(term, limit=8):
    data = api({
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"filetype:bitmap {term}", "gsrnamespace": "6", "gsrlimit": str(limit),
        "prop": "imageinfo", "iiprop": "url|extmetadata|size", "iiurlwidth": "1100",
    })
    pages = (data.get("query") or {}).get("pages") or {}
    out = []
    for p in pages.values():
        ii = (p.get("imageinfo") or [{}])[0]
        meta = ii.get("extmetadata") or {}
        lic = (meta.get("LicenseShortName") or {}).get("value", "")
        artist = re.sub("<[^>]+>", "", (meta.get("Artist") or {}).get("value", ""))[:80]
        w, h = ii.get("width", 0), ii.get("height", 0)
        if not ii.get("thumburl"):
            continue
        if w < 600 or h < 400:
            continue
        out.append({
            "title": p.get("title"), "thumb": ii["thumburl"], "page": ii.get("descriptionurl"),
            "license": lic, "artist": artist, "w": w, "h": h, "term": term,
        })
    return out

def fetch(url, path):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60, context=ctx) as r, open(path, "wb") as f:
        f.write(r.read())

index = []
seen = set()
for cat, terms in QUERIES.items():
    got = 0
    for t in terms:
        try:
            res = search(t, 8)
        except Exception as e:
            print("search fail", t, e); continue
        for item in res:
            if got >= 14:
                break
            key = item["title"]
            if key in seen:
                continue
            seen.add(key)
            i = len(index)
            ext = os.path.splitext(item["thumb"])[1].split("?")[0] or ".jpg"
            fn = f"{i:03d}{ext}"
            try:
                fetch(item["thumb"], os.path.join(OUT, fn))
            except Exception as e:
                print("dl fail", item["title"], e); continue
            item.update({"file": fn, "cat": cat, "idx": i})
            index.append(item)
            got += 1
    print(cat, got)

json.dump(index, open("/workspace/hayat-ai/lab/candidates/index.json", "w"), indent=1)
print("total", len(index))
