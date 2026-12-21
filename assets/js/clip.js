// Optional deep engine: CLIP zero-shot classification, running in the browser
// through transformers.js. Nothing is uploaded; the weights are downloaded once
// (~150 MB, cached by the browser) and the image never leaves the device.
//
// It is opt-in because of that download. Vision Lite is the default engine.

const CDN = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";

export const LABELS = {
  road_damage: "a photo of a pothole, cracked or damaged asphalt road surface",
  waste: "a photo of a pile of garbage, litter or dumped waste on a street",
  water_leakage: "a photo of water leaking, flooding or a burst pipe on a street",
  lighting: "a photo of a street at night with a broken or unlit street lamp",
  accessibility: "a photo of a broken pavement, missing ramp or blocked walkway",
};

let classifierPromise = null;

export function isLoaded() { return !!classifierPromise; }

export async function loadDeep(onProgress) {
  if (classifierPromise) return classifierPromise;
  classifierPromise = (async () => {
    const mod = await import(CDN);
    const { pipeline, env } = mod;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    const labels = Object.values(LABELS);
    const pipe = await pipeline("zero-shot-image-classification", "Xenova/clip-vit-base-patch32", {
      quantized: true,
      progress_callback: (p) => {
        if (!onProgress) return;
        if (p.status === "progress" && p.total) onProgress({ pct: Math.round((p.loaded / p.total) * 100), file: p.file });
        else if (p.status === "ready") onProgress({ pct: 100, file: "ready" });
      },
    });
    return { pipe, labels };
  })().catch((err) => {
    classifierPromise = null;
    throw err;
  });
  return classifierPromise;
}

export async function classifyDeep(imageUrl, onProgress) {
  const { pipe, labels } = await loadDeep(onProgress);
  const t0 = performance.now();
  const out = await pipe(imageUrl, labels);
  const mapped = out.map((row) => {
    const key = Object.keys(LABELS).find((k) => LABELS[k] === row.label);
    return { category: key, p: row.score };
  }).sort((a, b) => b.p - a.p);
  const top = mapped[0], second = mapped[1] || { p: 0 };
  return {
    engine: "deep",
    engineLabel: "CLIP zero-shot (in-browser)",
    top: top.category,
    confidence: top.p,
    margin: top.p - second.p,
    probs: mapped,
    ambiguous: top.p < 0.42 || top.p - second.p < 0.1,
    ms: Math.round(performance.now() - t0),
  };
}
