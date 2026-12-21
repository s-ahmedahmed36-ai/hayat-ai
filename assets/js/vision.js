// HAYAT Vision Lite — an on-device image classifier.
//
// It is deliberately not a black box: the image is reduced to a small set of
// colour, texture and edge statistics, and five interpretable scoring functions
// map those statistics onto the platform's categories. It runs in ~15 ms, needs
// no network, and every number it uses can be printed (see lab/vision-eval).
//
// The optional deep engine (clip.js) is a real pretrained zero-shot model and is
// offered as a second opinion, not as a replacement.

export const CATEGORIES = ["road_damage", "waste", "water_leakage", "lighting", "accessibility"];

export const CATEGORY_HINT = {
  road_damage: "pothole, cracked asphalt, sunken road surface",
  waste: "garbage pile, overflowing bin, dumped rubble",
  water_leakage: "burst pipe, water running over the road, flooded street",
  lighting: "street lamp off at night, broken pole, dark street",
  accessibility: "broken pavement, missing ramp, blocked walkway",
};

const SIZE = 128;

function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export function extractFeatures(img) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);

  const hueHist = new Array(12).fill(0);
  let satSum = 0, satSq = 0, valSum = 0, valSq = 0;
  let dark = 0, bright = 0, specular = 0, green = 0, blue = 0, gray = 0, warm = 0;
  let rgSum = 0, ybSum = 0, rgSq = 0, ybSq = 0;
  const gridV = new Array(16).fill(0), gridN = new Array(16).fill(0);
  const lum = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const [h, s, v] = rgb2hsv(r, g, b);
      hueHist[Math.min(11, Math.floor(h * 12))] += s * v;
      satSum += s; satSq += s * s; valSum += v; valSq += v * v;
      lum[y * SIZE + x] = v;
      const cell = Math.floor(y / (SIZE / 4)) * 4 + Math.floor(x / (SIZE / 4));
      gridV[cell] += v; gridN[cell]++;
      if (v < 0.25) dark++;
      if (v > 0.9 && s < 0.25) bright++;
      if (v > 0.93) specular++;
      if (s < 0.12) gray++;
      if (h >= 0.2 && h <= 0.45 && s > 0.25) green++;
      if (h > 0.45 && h < 0.72 && s > 0.15) blue++;
      if ((h < 0.12 || h > 0.92) && s > 0.25) warm++;
      const rg = r - g, yb = 0.5 * (r + g) - b;
      rgSum += rg; ybSum += yb; rgSq += rg * rg; ybSq += yb * yb;
    }
  }
  const n = SIZE * SIZE;
  const hueTotal = hueHist.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < 12; i++) hueHist[i] /= hueTotal;

  const satMean = satSum / n, satStd = Math.sqrt(Math.max(0, satSq / n - satMean * satMean));
  const valMean = valSum / n, valStd = Math.sqrt(Math.max(0, valSq / n - valMean * valMean));
  for (let i = 0; i < 16; i++) gridV[i] = gridN[i] ? gridV[i] / gridN[i] : 0;

  // Sobel on luminance, per 4x4 cell, separated into horizontal / vertical energy
  const gridEdge = new Array(16).fill(0);
  const gridEdgeN = new Array(16).fill(0);
  let hEnergy = 0, vEnergy = 0, edgeSum = 0, edgeN = 0;
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const p = (yy, xx) => lum[yy * SIZE + xx];
      const gx = -p(y - 1, x - 1) - 2 * p(y, x - 1) - p(y + 1, x - 1) + p(y - 1, x + 1) + 2 * p(y, x + 1) + p(y + 1, x + 1);
      const gy = -p(y - 1, x - 1) - 2 * p(y - 1, x) - p(y - 1, x + 1) + p(y + 1, x - 1) + 2 * p(y + 1, x) + p(y + 1, x + 1);
      const mag = Math.sqrt(gx * gx + gy * gy);
      hEnergy += Math.abs(gy); vEnergy += Math.abs(gx);
      const strong = mag > 0.28 ? 1 : 0;
      edgeSum += strong; edgeN++;
      const cell = Math.floor(y / (SIZE / 4)) * 4 + Math.floor(x / (SIZE / 4));
      gridEdge[cell] += strong; gridEdgeN[cell]++;
    }
  }
  for (let i = 0; i < 16; i++) gridEdge[i] = gridEdgeN[i] ? gridEdge[i] / gridEdgeN[i] : 0;

  const rgMean = rgSum / n, ybMean = ybSum / n;
  const colorfulness = Math.sqrt(Math.sqrt(rgSq / n - rgMean ** 2 + ybSq / n - ybMean ** 2));

  return {
    hueHist, satMean, satStd, valMean, valStd, gridV, gridEdge,
    dark: dark / n, bright: bright / n, specular: specular / n,
    green: green / n, blue: blue / n, gray: gray / n, warm: warm / n,
    colorfulness,
    edgeMean: edgeSum / edgeN,
    hEdgeRatio: hEnergy / (hEnergy + vEnergy + 1e-6),
    lowerEdge: (gridEdge[8] + gridEdge[9] + gridEdge[10] + gridEdge[11] +
      gridEdge[12] + gridEdge[13] + gridEdge[14] + gridEdge[15]) / 8,
    hueEntropy: -hueHist.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0),
  };
}

const c = (v) => Math.max(0, Math.min(1, v));

export function scoreFeatures(f) {
  const night = c((0.38 - f.valMean) / 0.34);
  const specular = c(f.specular / 0.07);
  const blueish = c(f.blue / 0.16);
  const grayish = c(f.gray / 0.45);
  const greenish = c(f.green / 0.14);
  const colourful = c((f.colorfulness - 12) / 42);
  const texture = c((f.edgeMean - 0.05) / 0.2);
  const lowerTexture = c((f.lowerEdge - 0.08) / 0.24);
  const darkPatch = c(f.dark / 0.32);
  const brightSpot = c(f.bright / 0.05);
  const flat = c(1 - f.edgeMean / 0.22);

  return {
    road_damage: 0.26 * grayish + 0.26 * lowerTexture + 0.2 * darkPatch + 0.16 * (1 - colourful) + 0.12 * texture,
    waste: 0.34 * colourful + 0.24 * texture + 0.16 * greenish + 0.14 * (1 - grayish) + 0.12 * darkPatch,
    water_leakage: 0.34 * blueish + 0.28 * specular + 0.2 * grayish + 0.1 * (1 - colourful) + 0.08 * flat,
    lighting: 0.46 * night + 0.22 * brightSpot + 0.16 * (1 - colourful) + 0.1 * specular + 0.06 * grayish,
    accessibility: 0.3 * grayish + 0.24 * Math.abs(f.hEdgeRatio - 0.5) * 2 + 0.18 * (1 - darkPatch) + 0.16 * (1 - colourful) + 0.12 * texture,
  };
}

export function classifyFeatures(f, temperature = 7) {
  const raw = scoreFeatures(f);
  const entries = CATEGORIES.map((k) => ({ category: k, score: raw[k] }));
  const max = Math.max(...entries.map((e) => e.score));
  const exps = entries.map((e) => Math.exp((e.score - max) * temperature));
  const sum = exps.reduce((a, b) => a + b, 0);
  const probs = entries.map((e, i) => ({ category: e.category, p: exps[i] / sum, raw: e.score }));
  probs.sort((a, b) => b.p - a.p);
  const top = probs[0], second = probs[1];
  return {
    engine: "lite",
    engineLabel: "Vision Lite",
    top: top.category,
    confidence: top.p,
    margin: top.p - second.p,
    probs,
    ambiguous: top.p < 0.42 || top.p - second.p < 0.12,
    features: f,
  };
}

export async function classifyImage(source) {
  const img = await loadImage(source);
  const t0 = performance.now();
  const features = extractFeatures(img);
  const result = classifyFeatures(features);
  result.ms = Math.round((performance.now() - t0) * 10) / 10;
  return result;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image could not be decoded"));
    img.src = src;
  });
}
