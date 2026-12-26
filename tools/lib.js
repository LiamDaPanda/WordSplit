/* Shared by the tools and tests: loads the app's scripts into Node and turns
 * the hand-checked splits into a gold set. */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");

function load(files) {
  const store = {};
  global.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  global.window = {};
  files.forEach(f => (0, eval)(fs.readFileSync(path.join(ROOT, f), "utf8")));
  return global.window;
}

const ENGINE = ["js/morphemes.js", "js/data/core.js", "js/data/ssat.js", "js/data/lexicon.js",
  "js/lexicon.js", "js/splitter.js"];

function loadEngine(withWeights) {
  const W = load(ENGINE.concat(withWeights ? ["js/weights.js"] : [], ["js/learn.js"]));
  W.words = [...new Set(W.WS_LIST_CORE.concat(W.WS_LIST_SSAT).map(l => l.split("|")[0]))];
  W.WordSplitter.registerWords(W.words.concat(W.WS_COMMON.split(" ")));
  const defs = new Map(W.WS_LIST_CORE.concat(W.WS_LIST_SSAT).map(l => l.split("|")).map(r => [r[0], r[2]]));
  W.WordSplitter.registerMeanings(w => {
    if (!defs.has(w)) return "";
    const x = W.WordLexicon.get(w);
    return [defs.get(w)].concat(x.syn, x.near).join(" ");
  });
  W.WordSplitter.registerFamily(w => (defs.has(w) ? W.WordLexicon.get(w).family : null));
  return W;
}

/* An override names a spelling in a slot, and the slot decides which entry is
 * meant: "-al" in the suffix slot is the suffix, not the al- form of ad-.
 * (Reading it as a prefix is what used to score correct answers as wrong.) */
function goldSet(W) {
  const S = W.WordSplitter;
  const gold = [];
  Object.entries(S.OVERRIDES).forEach(([word, spec]) => {
    if (!/^[a-z]+$/.test(word)) return;
    if (spec === "=") return gold.push({ word, whole: true, ids: "" });
    const parts = S.fromOverride(word, spec).parts;
    if (parts.some(p => !p.entry)) return;
    gold.push({ word, whole: false, forms: parts.map(p => p.entry), ids: idsOf(parts) });
  });
  return gold;
}

/* Several entries can share a spelling ("-ous" and "-ious" are both "full
 * of"), so a reading is compared by what it says, not by which row it used. */
const idsOf = parts => parts.filter(p => p.entry)
  .map(p => p.entry.kind[0] + ":" + p.entry.id).join(",");
const sameReading = (parts, g) => {
  const got = parts.filter(p => p.entry).map(p => p.entry);
  if (g.whole) return parts.length === 1;
  if (parts.some(p => p.kind === "base" || p.kind === "link")) return false;
  return got.length === g.forms.length && got.every((e, i) => {
    const w = g.forms[i];
    return e.id === w.id || (e.kind === w.kind && e.meaning === w.meaning);
  });
};

module.exports = { ROOT, load, loadEngine, goldSet, sameReading };
