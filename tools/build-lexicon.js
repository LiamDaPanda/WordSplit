#!/usr/bin/env node
/* Builds the app's knowledge of what words mean to each other, from WordNet.
 *
 *   js/data/lexicon.js        synonyms, opposites and categories for the words
 *                             the app already lists. Loaded at startup.
 *   js/data/dictionary.json   short definitions for common English words the
 *                             app does not list. Fetched on the first lookup
 *                             that misses, so it costs nothing until needed.
 *
 * WordNet is not vendored. Point this at its dict/ folder:
 *
 *   npm pack wordnet-db && tar xzf wordnet-db-*.tgz
 *   node tools/build-lexicon.js package/dict
 *
 * A word has several senses and only one of them is ours, so each entry is
 * matched to a sense by comparing WordNet's gloss with the definition already
 * in the list. When nothing in the gloss agrees, the word is marked unsure and
 * is never used to write a quiz question.
 */
const fs = require("fs");
const path = require("path");

const DICT = process.argv[2];
if (!DICT || !fs.existsSync(path.join(DICT, "data.noun"))) {
  console.error("usage: node tools/build-lexicon.js <wordnet dict folder>");
  process.exit(1);
}
const ROOT = path.join(__dirname, "..");
const FILE_OF = { n: "noun", v: "verb", a: "adj", r: "adv" };
const POS_OF = { n: "n", v: "v", adj: "a", adv: "r" };

/* ---------- read WordNet ---------- */

const synsets = new Map(); /* pos+offset -> synset */
const senses = new Map();  /* pos+lemma  -> [synset key], commonest first */
for (const [p, name] of Object.entries(FILE_OF)) {
  for (const line of fs.readFileSync(path.join(DICT, "data." + name), "utf8").split("\n")) {
    if (!line || line[0] === " ") continue;
    const bar = line.indexOf("|");
    const f = line.slice(0, bar).trim().split(" ");
    const count = parseInt(f[3], 16);
    const words = [];
    for (let i = 0; i < count; i++) words.push(f[4 + i * 2].replace(/\((a|p|ip)\)$/, ""));
    let at = 4 + count * 2;
    const pointers = [];
    for (let i = 0, n = parseInt(f[at], 10); i < n; i++) {
      const q = at + 1 + i * 4;
      pointers.push({
        type: f[q], to: f[q + 2].replace("s", "a") + f[q + 1],
        src: parseInt(f[q + 3].slice(0, 2), 16), dst: parseInt(f[q + 3].slice(2), 16)
      });
    }
    synsets.set(p + f[0], { words, pointers, gloss: line.slice(bar + 1).trim() });
  }
  for (const line of fs.readFileSync(path.join(DICT, "index." + name), "utf8").split("\n")) {
    if (!line || line[0] === " ") continue;
    const f = line.trim().split(/\s+/);
    senses.set(p + f[0], f.slice(-parseInt(f[2], 10)).map(o => p + o));
  }
}
const tagged = new Map(); /* pos+lemma -> how often it was seen in tagged text */
const TYPE = { 1: "n", 2: "v", 3: "a", 4: "r", 5: "a" };
for (const line of fs.readFileSync(path.join(DICT, "index.sense"), "utf8").split("\n")) {
  if (!line) continue;
  const [key, , , n] = line.split(" ");
  const [lemma, rest] = key.split("%");
  const k = TYPE[rest[0]] + lemma;
  tagged.set(k, (tagged.get(k) || 0) + Number(n));
}

/* ---------- keep it fit for students ----------
 * WordNet is a complete dictionary, slurs and all. It marks many of them itself
 * with a usage pointer; the gloss catches most of the rest. */
const BLOCK_USAGE = new Set(["ethnic_slur", "obscenity", "vulgarism", "disparagement", "derogation", "dirty_word"]);
const BLOCK_GLOSS = /\b(offensive|slur|vulgar|obscen\w*|derogatory|disparaging|sexual\w*|genital\w*|prostitut\w*|intercourse|penis|vagina|erotic\w*|orgasm\w*|masturbat\w*|pornograph\w*|brothel|rape|incest\w*|narcotic|heroin|cocaine|marijuana|condom|breasts?|buttocks|anus|semen|scrotum|testi\w+|nude|nudity|suicide)\b/i;
const BLOCK_WORD = new Set(["scotch", "gyp", "jew", "queer", "gay", "whore", "slut", "bitch", "bastard",
  "damn", "hell", "ass", "arse", "crap", "piss", "shit", "fuck", "cock", "dick", "tit", "boob", "bugger",
  "harlot", "strumpet", "savage", "coloured", "colored", "oriental", "retard", "retarded", "cripple", "spastic"]);
const blocked = (word, s) => BLOCK_WORD.has(word) || BLOCK_GLOSS.test(s.gloss) ||
  s.pointers.some(q => q.type === ";u" &&
    (synsets.get(q.to) || { words: [] }).words.some(w => BLOCK_USAGE.has(w)));

/* ---------- match our definition to one sense ---------- */

const STOP = new Set(("a an the of to in on or and with by for from that which is be being as at it its " +
  "something someone one very not no into than having used especially who whose make cause").split(" "));
const stem = w => w.replace(/(ies|ied)$/, "y").replace(/(ing|edly|ed|ness|ly|es|s|e)$/, "").slice(0, 7);
const content = text => new Set((text.toLowerCase().match(/[a-z]+/g) || [])
  .filter(w => w.length > 2 && !STOP.has(w)).map(stem));

function matchSense(word, pos, def) {
  const keys = senses.get(POS_OF[pos] + word);
  if (!keys) return null;
  const want = content(def);
  let best = null;
  keys.forEach((key, rank) => {
    const s = synsets.get(key);
    const have = content(s.gloss.replace(/"[^"]*"/g, " ") + " " +
      s.words.filter(w => w !== word).join(" ").replace(/_/g, " "));
    let hits = 0;
    want.forEach(w => { if (have.has(w)) hits += 1; });
    const score = hits / Math.sqrt(want.size || 1) - rank * 0.12;
    if (!best || score > best.score) best = { key, hits, rank, score };
  });
  /* one sense and no overlap is still that sense; many senses is a guess */
  best.sure = best.hits > 0 || keys.length === 1;
  return best;
}

/* ---------- relations for the words we list ---------- */

global.window = {};
for (const f of ["js/data/core.js", "js/data/ssat.js"]) {
  (0, eval)(fs.readFileSync(path.join(ROOT, f), "utf8"));
}
const list = new Map();
[...window.WS_LIST_SSAT, ...window.WS_LIST_CORE].forEach(line => {
  const [w, pos, def] = line.split("|");
  if (!list.has(w)) list.set(w, { pos, def });
});

const plain = w => /^[a-z]+$/.test(w) && !BLOCK_WORD.has(w);
const freq = (w, p) => tagged.get(p + w) || 0;
const rows = [];
let unsure = 0;
let missing = 0;
list.forEach(({ pos, def }, word) => {
  const m = matchSense(word, pos, def);
  if (!m) { missing += 1; return; }
  if (!m.sure) unsure += 1;
  const p = POS_OF[pos];
  const s = synsets.get(m.key);
  const at = s.words.indexOf(word) + 1;

  const syn = new Set(s.words.filter(w => plain(w) && w !== word));
  const near = new Set(); /* an adjective's cluster: close, not identical */
  const opp = new Set();
  const kind = new Set();
  const add = (set, key, dst) => {
    const t = synsets.get(key);
    (dst ? [t.words[dst - 1]] : t.words).forEach(w => {
      if (plain(w) && w !== word && !syn.has(w)) set.add(w);
    });
  };
  s.pointers.forEach(q => {
    if (q.type === "!" && (!q.src || q.src === at)) add(opp, q.to, q.dst);
    if (q.type === "&" && p === "a") {
      add(near, q.to);
      synsets.get(q.to).pointers.forEach(r => { if (r.type === "!") add(opp, r.to, r.dst); });
    }
    if ((q.type === "@" || q.type === "@i") && p === "n") add(kind, q.to);
  });
  const order = set => [...set].sort((a, b) => (list.has(b) - list.has(a)) || freq(b, p) - freq(a, p));
  /* Words built from the same stem, as recorded by lexicographers rather than
   * guessed from spelling: calamitous - calamity, yes; marshal - marsh, no. */
  const family = new Set();
  (senses.get(p + word) || []).forEach(key => {
    const t = synsets.get(key);
    const me = t.words.indexOf(word) + 1;
    t.pointers.forEach(q => {
      if (!["+", "\\", "<"].includes(q.type) || (q.src && q.src !== me)) return;
      (q.dst ? [synsets.get(q.to).words[q.dst - 1]] : synsets.get(q.to).words).forEach(w => {
        let n = 0;
        while (n < w.length && w[n] === word[n]) n += 1;
        if (plain(w) && w !== word && n >= 3 && n >= Math.min(w.length, word.length) - 3) family.add(w);
      });
    });
  });
  const cells = [order(syn).slice(0, 6), order(near).slice(0, 6), order(opp).slice(0, 4), order(kind).slice(0, 2),
    order(family).slice(0, 5)];
  /* how often it turned up in running text: 0 everyday ... 3 rare */
  const seen = "nvar".split("").reduce((n, q) => n + freq(word, q), 0);
  const tier = seen >= 8 ? 0 : seen >= 2 ? 1 : seen === 1 ? 2 : 3;
  rows.push(word + (m.sure ? "" : "?") + "|" + cells.map(c => c.join(",")).join("|") + "|" + tier);
});

/* ---------- definitions for common words we do not list ---------- */

const extra = {};
const seen = new Set();
senses.forEach((keys, k) => {
  const w = k.slice(1);
  if (!plain(w) || w.length < 3 || list.has(w) || seen.has(w)) return;
  seen.add(w);
  let best = null;
  for (const p of "nvar") {
    const n = freq(w, p);
    if (senses.has(p + w) && (!best || n > best.n)) best = { p, n };
  }
  if (best.n < 1) return; /* never seen in running text: obscure or technical */
  const every = "nvar".split("").flatMap(p => senses.get(p + w) || []).map(key => synsets.get(key));
  if (every.some(s => blocked(w, s))) return;
  const gloss = synsets.get(senses.get(best.p + w)[0]).gloss
    .split(/;\s*"/)[0].split(/;\s/)[0].replace(/^\([^)]*\)\s*/, "").trim();
  if (!gloss) return;
  const cut = gloss.length > 110 ? gloss.slice(0, 110).replace(/\s+\S*$/, "") + "…" : gloss;
  extra[w] = ({ a: "adj", r: "adv" }[best.p] || best.p) + "|" + cut;
});
const NOTICE = "Derived from WordNet 3.1. Copyright 2011 by Princeton University. " +
  "All rights reserved. Licence: licenses/WORDNET.txt";
fs.writeFileSync(path.join(ROOT, "js/data/lexicon.js"),
  "/* GENERATED by tools/build-lexicon.js — do not edit.\n * " + NOTICE + "\n" +
  " * word|synonyms|near|opposites|is a kind of|same family|rarity      (? = sense uncertain) */\n" +
  "window.WS_LEXICON = `" + rows.join("\n") + "`;\n" +
  "/* common words that are not on the lists: proof that a leftover is a real word */\n" +
  "window.WS_COMMON = `" + Object.keys(extra).sort().join(" ") + "`;\n");

fs.writeFileSync(path.join(ROOT, "js/data/dictionary.json"),
  JSON.stringify({ _notice: NOTICE, words: extra }));

console.log("listed words:", list.size, "| with relations:", rows.length,
  "| sense unsure:", unsure, "| not in WordNet:", missing);
console.log("extra definitions:", Object.keys(extra).length);
