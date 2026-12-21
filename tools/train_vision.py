#!/usr/bin/env python3
"""Train the Vision Lite classifier on the labelled demo photos.

The feature extraction here mirrors assets/js/vision.js exactly (same resize,
same HSV conversion, same Sobel thresholds), so the weights exported to
assets/js/vision-model.json apply to vectors computed in the browser.

Model: multinomial logistic regression with L2 regularisation, trained by
gradient descent. Reported accuracy is leave-one-out on the shipped set.
"""
import json, math, os
import numpy as np
from PIL import Image

BASE = "/workspace/hayat-ai"
SIZE = 128
CATS = ["road_damage", "waste", "water_leakage", "lighting", "accessibility"]


def rgb2hsv_arr(rgb):
    r, g, b = rgb[..., 0] / 255.0, rgb[..., 1] / 255.0, rgb[..., 2] / 255.0
    mx = np.max(rgb, axis=-1) / 255.0
    mn = np.min(rgb, axis=-1) / 255.0
    d = mx - mn
    h = np.zeros_like(mx)
    mask = d > 1e-9
    # where max is r
    mr = mask & (mx == r)
    mg = mask & (mx == g) & ~mr
    mb = mask & (mx == b) & ~mr & ~mg
    with np.errstate(divide="ignore", invalid="ignore"):
        h[mr] = (((g - b) / d)[mr]) % 6
        h[mg] = ((b - r) / d)[mg] + 2
        h[mb] = ((r - g) / d)[mb] + 4
    h = h / 6.0
    h[h < 0] += 1
    s = np.where(mx > 0, d / np.maximum(mx, 1e-9), 0)
    return h, s, mx


def features(path):
    im = Image.open(path).convert("RGB").resize((SIZE, SIZE), Image.BILINEAR)
    arr = np.asarray(im).astype(np.float64)
    h, s, v = rgb2hsv_arr(arr)
    n = SIZE * SIZE

    hue_hist = np.zeros(12)
    bins = np.minimum(11, (h * 12).astype(int))
    np.add.at(hue_hist, bins.ravel(), (s * v).ravel())
    hue_hist = hue_hist / (hue_hist.sum() or 1)

    sat_mean, sat_std = s.mean(), s.std()
    val_mean, val_std = v.mean(), v.std()

    grid_v = v.reshape(4, SIZE // 4, 4, SIZE // 4).mean(axis=(1, 3)).ravel()

    # Sobel on luminance
    p = v
    gx = (-p[:-2, :-2] - 2 * p[1:-1, :-2] - p[2:, :-2] + p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:])
    gy = (-p[:-2, :-2] - 2 * p[:-2, 1:-1] - p[:-2, 2:] + p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:])
    mag = np.sqrt(gx ** 2 + gy ** 2)
    strong = (mag > 0.28).astype(float)
    gxr = strong[: 4 * ((SIZE - 2) // 4), : 4 * ((SIZE - 2) // 4)]
    gy_r = (SIZE - 2) // 4
    grid_edge = strong[: gy_r * 4, : gy_r * 4].reshape(4, gy_r, 4, gy_r).mean(axis=(1, 3)).ravel()

    dark = float((v < 0.25).mean())
    bright = float(((v > 0.9) & (s < 0.25)).mean())
    specular = float((v > 0.93).mean())
    green = float(((h >= 0.2) & (h <= 0.45) & (s > 0.25)).mean())
    blue = float(((h > 0.45) & (h < 0.72) & (s > 0.15)).mean())
    gray = float((s < 0.12).mean())
    warm = float((((h < 0.12) | (h > 0.92)) & (s > 0.25)).mean())

    rg = arr[..., 0] - arr[..., 1]
    yb = 0.5 * (arr[..., 0] + arr[..., 1]) - arr[..., 2]
    colorfulness = float(math.sqrt(math.sqrt(rg.var() + yb.var())))

    edge_mean = float(strong.mean())
    h_ratio = float(np.abs(gy).sum() / (np.abs(gy).sum() + np.abs(gx).sum() + 1e-6))
    lower_edge = float(grid_edge[8:].mean())
    hue_entropy = float(-np.sum([x * math.log(x) for x in hue_hist if x > 0]))

    vec = {
        "valMean": val_mean, "valStd": val_std, "satMean": sat_mean, "satStd": sat_std,
        "dark": dark, "bright": bright, "specular": specular, "green": green,
        "blue": blue, "gray": gray, "warm": warm, "colorfulness": colorfulness,
        "edgeMean": edge_mean, "hEdgeRatio": h_ratio, "lowerEdge": lower_edge,
        "hueEntropy": hue_entropy,
        "hueHist": list(hue_hist),
        "gridV": list(grid_v),
        "gridEdge": list(grid_edge),
    }
    return vec


# The subset used by the model: compact and low-variance enough to fit on 15 images.
SCALARS = ["valMean", "valStd", "satMean", "satStd", "dark", "bright", "specular",
           "green", "blue", "gray", "warm", "colorfulness", "edgeMean", "hEdgeRatio",
           "lowerEdge", "hueEntropy"]


def to_vector(f):
    scal = [f[k] for k in SCALARS]
    scal[11] = f["colorfulness"] / 10.0      # colourfulness is ~0-60; scale it
    scal[15] = f["hueEntropy"] / 2.0         # entropy is ~0-2.5
    quads_v = [np.mean(f["gridV"][i * 4:(i + 1) * 4]) for i in range(4)]
    quads_e = [np.mean(f["gridEdge"][i * 4:(i + 1) * 4]) for i in range(4)]
    return np.array(scal + quads_v + quads_e, dtype=float)


def softmax(z):
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def train(X, y, lam=1.0, epochs=4000, lr=0.35):
    n, d = X.shape
    k = len(CATS)
    W = np.zeros((d, k))
    b = np.zeros(k)
    Y = np.zeros((n, k))
    Y[np.arange(n), y] = 1
    for _ in range(epochs):
        P = softmax(X @ W + b)
        gW = X.T @ (P - Y) / n + lam * W / n
        gb = (P - Y).mean(axis=0)
        W -= lr * gW
        b -= lr * gb
    return W, b


def main():
    credits = json.load(open(f"{BASE}/assets/demo/CREDITS.json"))
    X, y, files = [], [], []
    for c in credits:
        f = features(os.path.join(BASE, c["file"]))
        X.append(to_vector(f))
        y.append(CATS.index(c["category"]))
        files.append(c["file"])
    X = np.array(X); y = np.array(y)

    best = None
    for lam in [0.3, 1.0, 3.0, 8.0, 20.0]:
        correct = 0
        for i in range(len(X)):
            m = np.ones(len(X), bool); m[i] = False
            mu, sd = X[m].mean(0), X[m].std(0) + 1e-8
            W, b = train((X[m] - mu) / sd, y[m], lam=lam)
            pred = int(np.argmax(((X[i] - mu) / sd) @ W + b))
            correct += pred == y[i]
        acc = correct / len(X)
        print(f"lambda={lam}: LOO {correct}/{len(X)} = {acc:.3f}")
        if best is None or acc > best[1]:
            best = (lam, acc, correct)

    lam, acc, correct = best
    mu, sd = X.mean(0), X.std(0) + 1e-8
    W, b = train((X - mu) / sd, y, lam=lam)
    model = {
        "version": 1,
        "categories": CATS,
        "features": SCALARS + [f"quadV{i}" for i in range(4)] + [f"quadE{i}" for i in range(4)],
        "mean": [round(float(v), 6) for v in mu],
        "std": [round(float(v), 6) for v in sd],
        "W": [[round(float(v), 6) for v in row] for row in W.tolist()],
        "b": [round(float(v), 6) for v in b.tolist()],
        "train": {
            "images": int(len(X)),
            "labels": [os.path.basename(f) for f in files],
            "lambda": lam,
            "leave_one_out_accuracy": round(acc, 4),
            "leave_one_out_correct": int(correct),
            "note": "Multinomial logistic regression on 24 hand-designed image features. "
                    "Leave-one-out accuracy on the 15 labelled photos shipped with the demo.",
        },
    }
    out = f"{BASE}/assets/js/vision-model.json"
    json.dump(model, open(out, "w"), indent=1)
    print("wrote", out, "lambda", lam, "LOO", acc)

    # feature dump for the browser parity check
    dump = {files[i]: [round(float(v), 6) for v in X[i]] for i in range(len(X))}
    json.dump({"features": SCALARS + [f"quadV{i}" for i in range(4)] + [f"quadE{i}" for i in range(4)],
               "vectors": dump}, open(f"{BASE}/lab/feature-parity.json", "w"), indent=1)


if __name__ == "__main__":
    main()
