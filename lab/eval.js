// Evaluation harness for the shipped Vision Lite engine.
// Loads assets/demo/CREDITS.json, classifies every labelled demo photo, prints
// top-1 accuracy, a confusion matrix and per-image confidence.
import { classifyImage, CATEGORIES } from "../assets/js/vision.js";

const out = document.getElementById("out");

async function main() {
  const credits = await (await fetch("../assets/demo/CREDITS.json")).json();
  const rows = [];
  for (const item of credits) {
    const url = "../" + item.file;
    const res = await classifyImage(url);
    rows.push({
      file: item.file,
      truth: item.category,
      pred: res.top,
      conf: Math.round(res.confidence * 100),
      correct: res.top === item.category,
      probs: res.probs.map((p) => `${p.category}:${Math.round(p.p * 100)}`).join(" "),
      ms: res.ms,
    });
  }
  const correct = rows.filter((r) => r.correct).length;
  const acc = correct / rows.length;

  const confusion = {};
  CATEGORIES.forEach((t) => { confusion[t] = {}; CATEGORIES.forEach((p) => { confusion[t][p] = 0; }); });
  rows.forEach((r) => { confusion[r.truth][r.pred]++; });

  const perCat = CATEGORIES.map((c) => {
    const subset = rows.filter((r) => r.truth === c);
    return { c, n: subset.length, hit: subset.filter((r) => r.correct).length };
  });

  window.__eval = { rows, acc, correct, total: rows.length, perCat, confusion };

  out.innerHTML = `
    <div class="grid">
      <div>
        <div class="big">${(acc * 100).toFixed(1)}%</div>
        <div>top-1 accuracy · ${correct}/${rows.length} images · mean ${Math.round(rows.reduce((s, r) => s + r.ms, 0) / rows.length)} ms/image</div>
        <table style="margin-top:18px">
          <thead><tr><th>Category</th><th>Hit</th><th>n</th></tr></thead>
          <tbody>${perCat.map((p) => `<tr><td>${p.c}</td><td class="${p.hit === p.n ? "ok" : ""}">${p.hit}</td><td>${p.n}</td></tr>`).join("")}</tbody>
        </table>
      </div>
      <div>
        <table>
          <thead><tr><th>image</th><th>truth</th><th>predicted</th><th>conf</th><th>probabilities</th></tr></thead>
          <tbody>
            ${rows.map((r) => `<tr>
              <td><img class="thumb" src="../${r.file}" /></td>
              <td>${r.truth}</td>
              <td class="${r.correct ? "ok" : "bad"}">${r.pred}</td>
              <td>${r.conf}%</td>
              <td><code>${r.probs}</code></td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

main().catch((e) => { out.textContent = "failed: " + e.message; window.__eval = { error: e.message }; });
