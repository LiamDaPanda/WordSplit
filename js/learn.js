/* WordSplit — the adaptive layer.
 *
 * The splitter's hand-written scoring gets most words right. On top of it this
 * module keeps a learned weight per scoring feature, trained by a structured
 * perceptron: show it the correct reading of a word, and it pushes weight
 * toward the features of that reading and away from the one it had preferred.
 *
 * The point is that a correction generalizes. Weights live on the morpheme,
 * not the word, so being told once that "convoluted" is con+volut shifts every
 * other word built from that root too.
 *
 * The app ships pre-trained (js/weights.js) on the verified splits in the
 * override table, and keeps learning on the device from corrections made in
 * the Split view. Nothing here calls out to a network or an external model —
 * it is a linear model over a few hundred sparse features, trained in-process.
 *
 * The shipped weights are fitted offline by tools/train.js; tools/evaluate.js
 * measures them on words they were not trained on. What runs here is only the
 * online part: a small perceptron step whenever someone corrects a split.
 */
(function () {
  const Splitter = window.WordSplitter;

  const WEIGHTS_KEY = "wordsplit.weights.v1";
  const LOG_KEY = "wordsplit.learnlog.v1";

  /* How far the learned weights may move a decision. The heuristic score
   * spread between a good and a bad reading is roughly 20-60 points, so this
   * ceiling lets learning settle genuinely close calls without letting it
   * overrule strong structural evidence. */
  const MAX_WEIGHT = 12;
  const PERCEPTRON_LR = 2.5;
  const CANDIDATE_CAP = 10;
  const MARGIN = 8; /* score gap below which a win counts as too close */

  /* Shipped model, then whatever this device has learned on top of it. Kept
   * apart so a reset returns to the trained baseline rather than to nothing. */
  const base = Object.assign(Object.create(null), window.WS_BASE_WEIGHTS || {});
  let deltas = Object.create(null);
  let weights = Object.create(null);
  let log = { corrections: 0, confirmations: 0, trainedAt: null };
  let enabled = true;
  /* word -> the reading someone picked for it. The weights generalise from a
   * correction, but only nudge; this makes sure the word itself changes. */
  const PICKS_KEY = "wordsplit.picks.v1";
  let picks = Object.create(null);

  function recompute() {
    weights = Object.create(null);
    for (const k in base) weights[k] = base[k];
    for (const k in deltas) weights[k] = clamp((weights[k] || 0) + deltas[k], k);
  }

  function load() {
    try {
      const raw = localStorage.getItem(WEIGHTS_KEY);
      if (raw) deltas = Object.assign(Object.create(null), JSON.parse(raw));
      const rawLog = localStorage.getItem(LOG_KEY);
      if (rawLog) log = Object.assign(log, JSON.parse(rawLog));
      const rawPicks = localStorage.getItem(PICKS_KEY);
      if (rawPicks) picks = Object.assign(Object.create(null), JSON.parse(rawPicks));
    } catch (err) {
      deltas = Object.create(null);
    }
    recompute();
  }

  function persist() {
    try {
      localStorage.setItem(WEIGHTS_KEY, JSON.stringify(deltas));
      localStorage.setItem(LOG_KEY, JSON.stringify(log));
      localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
      return true;
    } catch (err) {
      return false;
    }
  }

  /* A weight on one word part is a nudge. A weight on a kind of evidence ("this
   * leftover appears nowhere else") applies to every word, is learned from all
   * of them, and has to be able to outvote the spelling. */
  const MAX_EVIDENCE = 70;
  function clamp(v, key) {
    const cap = /^[A-Z]+:/.test(key) ? MAX_WEIGHT : MAX_EVIDENCE;
    return Math.max(-cap, Math.min(cap, v));
  }

  /* The hook the splitter calls for every candidate it scores. */
  function scoreAdjust(features) {
    if (!enabled) return 0;
    let total = 0;
    for (const key in features) {
      const w = weights[key];
      if (w) total += w * features[key];
    }
    return total;
  }

  /* Structural features encode the heuristic's own design; morpheme-identity
   * features are the ones a correction should really move. */
  function isMorphemeFeature(key) {
    return key.charCodeAt(1) === 58 /* ':' */ &&
      (key[0] === "R" || key[0] === "P" || key[0] === "S");
  }

  /* ---------- online learning from corrections ---------- */

  /* Structured perceptron: reward the reading the person chose, penalize the
   * one the model preferred. Returns true when weights actually moved. */
  function learnFromChoice(word, chosenSignature) {
    const cands = Splitter.candidates(word, CANDIDATE_CAP);
    if (cands.length < 2) return false;
    const chosen = cands.find(c => c.signature === chosenSignature);
    const predicted = cands[0];
    if (!chosen) return false;
    picks[word] = chosenSignature;

    if (chosen.signature === predicted.signature) {
      log.confirmations += 1;
      /* Already right, but if the runner-up is breathing down its neck, widen
       * the gap a little so the next similar word is not a coin flip. */
      const runnerUp = cands[1];
      if (runnerUp && chosen.score - runnerUp.score < MARGIN) {
        update(chosen.features, PERCEPTRON_LR * 0.4);
        update(runnerUp.features, -PERCEPTRON_LR * 0.4);
      }
      persist();
      return true;
    }

    log.corrections += 1;
    update(chosen.features, PERCEPTRON_LR);
    update(predicted.features, -PERCEPTRON_LR);
    persist();
    return true;
  }

  /* Updates land in the device's delta layer, on top of the shipped model. */
  function update(features, delta) {
    for (const key in features) {
      deltas[key] = (deltas[key] || 0) + delta * features[key];
      weights[key] = clamp((base[key] || 0) + deltas[key], key);
    }
  }

  /* ---------- introspection ---------- */

  function stats() {
    return {
      features: Object.keys(weights).length,
      shipped: Object.keys(base).length,
      learnedHere: Object.keys(deltas).length,
      corrections: log.corrections,
      confirmations: log.confirmations,
      trainedAt: log.trainedAt,
      enabled
    };
  }

  /* The morphemes the model currently trusts most and least — the closest
   * thing to "what did it learn", in plain sight rather than hidden. */
  function topWeights(n) {
    const MORPHEMES = window.WS_MORPHEMES;
    const byId = new Map();
    ["prefix", "root", "suffix"].forEach(kind => {
      MORPHEMES[kind].forEach(entry => byId.set(entry.id, entry));
    });
    const rows = [];
    for (const key in weights) {
      if (!isMorphemeFeature(key)) continue;
      const entry = byId.get(key.slice(2));
      if (!entry) continue;
      rows.push({ key: entry.key, kind: entry.kind, meaning: entry.meaning, weight: weights[key] });
    }
    rows.sort((a, b) => b.weight - a.weight);
    const count = n || 5;
    return { top: rows.slice(0, count), bottom: rows.slice(-count).reverse() };
  }

  function setEnabled(on) {
    enabled = !!on;
  }

  /* Forget what this device learned, keeping the model it shipped with. */
  function reset() {
    deltas = Object.create(null);
    picks = Object.create(null);
    log = { corrections: 0, confirmations: 0, trainedAt: null };
    recompute();
    persist();
  }


  load();
  Splitter.setScorer(scoreAdjust);
  Splitter.setPicks(word => (enabled ? picks[word] : null));

  window.WordLearner = {
    scoreAdjust,
    learnFromChoice,
    stats,
    topWeights,
    setEnabled,
    reset,
  };
})();
