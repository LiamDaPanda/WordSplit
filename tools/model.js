/* Fits the splitter's weights.
 *
 * Each word offers a set of candidate readings, one or more of them right. The
 * model is log-linear over their features: P(reading) is proportional to
 * exp((heuristic score + weights . features) / T), and training raises the
 * probability of the right ones. Weights are pulled toward zero, harder for
 * single word parts (seen a handful of times) than for kinds of evidence
 * (seen on every word), so a rare root cannot be memorised from one example.
 */
const { sameReading } = require("./lib.js");
const T = 12;

function prepare(W, gold) {
  const S = W.WordSplitter;
  return gold.map(g => {
    const cands = S.candidates(g.word, 0).filter(c => !c.inflection);
    const right = cands.map(c => sameReading(c.parts, g));
    return {
      word: g.word, whole: g.whole, reachable: right.some(Boolean), right,
      base: cands.map(c => c.baseScore),
      feats: cands.map(c => Object.entries(c.features))
    };
  });
}

const isPart = key => /^[A-Z]+:/.test(key);

function fit(examples, opts) {
  const o = Object.assign({ epochs: 60, rate: 0.9, l2part: 0.02, l2kind: 0.0004 }, opts);
  const w = Object.create(null);
  const G = Object.create(null); /* AdaGrad accumulators */
  const use = examples.filter(e => e.reachable);
  for (let epoch = 0; epoch < o.epochs; epoch++) {
    const grad = Object.create(null);
    use.forEach(e => {
      const z = e.feats.map((f, i) => (e.base[i] + f.reduce((s, [k, v]) => s + (w[k] || 0) * v, 0)) / T);
      const top = Math.max(...z);
      const p = z.map(x => Math.exp(x - top));
      const all = p.reduce((a, b) => a + b, 0);
      const good = p.reduce((a, b, i) => a + (e.right[i] ? b : 0), 0);
      e.feats.forEach((f, i) => {
        const d = (e.right[i] ? p[i] / good : 0) - p[i] / all;
        if (Math.abs(d) < 1e-7) return;
        f.forEach(([k, v]) => { grad[k] = (grad[k] || 0) + d * v; });
      });
    });
    new Set(Object.keys(grad).concat(Object.keys(w))).forEach(k => {
      const g = (grad[k] || 0) - (isPart(k) ? o.l2part : o.l2kind) * (w[k] || 0);
      G[k] = (G[k] || 0) + g * g;
      w[k] = (w[k] || 0) + o.rate * T * 0.35 * g / Math.sqrt(G[k] + 1e-6);
      const cap = isPart(k) ? 12 : 70;
      w[k] = Math.max(-cap, Math.min(cap, w[k]));
    });
  }
  return w;
}

function score(examples, w) {
  const out = { split: [0, 0], whole: [0, 0], misses: [] };
  examples.forEach(e => {
    let best = -1;
    let bestZ = -Infinity;
    e.feats.forEach((f, i) => {
      const z = e.base[i] + f.reduce((s, [k, v]) => s + (w[k] || 0) * v, 0);
      if (z > bestZ) { bestZ = z; best = i; }
    });
    const row = e.whole ? out.whole : out.split;
    row[1] += 1;
    if (e.right[best]) row[0] += 1;
    else out.misses.push(e.word);
  });
  return out;
}

/* k-fold: every word is judged by a model that never saw it */
function crossValidate(examples, k, opts, seed) {
  let s = seed || 7;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const order = examples.map(e => [rnd(), e]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const total = { split: [0, 0], whole: [0, 0], misses: [] };
  for (let i = 0; i < k; i++) {
    const w = fit(order.filter((_, j) => j % k !== i), opts);
    const r = score(order.filter((_, j) => j % k === i), w);
    ["split", "whole"].forEach(t => { total[t][0] += r[t][0]; total[t][1] += r[t][1]; });
    total.misses.push(...r.misses);
  }
  return total;
}

module.exports = { prepare, fit, score, crossValidate };
