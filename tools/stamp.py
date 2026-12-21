#!/usr/bin/env python3
"""Stamp every module import (and the shell's asset links) with a version query.

GitHub Pages serves assets with a 10-minute cache, so a deploy can otherwise sit
behind a stale browser cache. Stamping makes each deploy a new URL.
"""
import os, re, subprocess, sys

STAMP = sys.argv[1] if len(sys.argv) > 1 else subprocess.check_output(
    ["date", "-u", "+%Y%m%d%H%M"], text=True).strip()

JS = re.compile(r'(from\s+|import\()(["\'])(\.[^"\']+\.js)(\?v=[^"\']*)?(["\'])')

count = 0
for root, _, files in os.walk("assets/js"):
    for f in files:
        if not f.endswith(".js"):
            continue
        p = os.path.join(root, f)
        s = open(p).read()
        new = JS.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}?v={STAMP}{m.group(5)}", s)
        if new != s:
            open(p, "w").write(new)
            count += 1

html = open("index.html").read()
html = re.sub(r'assets/js/app\.js(\?v=[^"]*)?', f"assets/js/app.js?v={STAMP}", html)
html = re.sub(r'assets/css/app\.css(\?v=[^"]*)?', f"assets/css/app.css?v={STAMP}", html)
open("index.html", "w").write(html)
print(f"stamped {count} modules at v={STAMP}")
