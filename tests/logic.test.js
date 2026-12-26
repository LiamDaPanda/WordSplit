/* node --test tests/logic.test.js
 *
 * Everything that can be checked without a browser: the splitter, the memory
 * model, how questions are written, and that what ships is all there. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, load } = require("../tools/lib.js");

const FILES = ["js/morphemes.js", "js/data/core.js", "js/data/ssat.js", "js/data/lexicon.js", "js/data/analogies.js",
  "js/lexicon.js", "js/splitter.js", "js/weights.js", "js/learn.js", "js/store.js", "js/smart.js", "js/ssat.js", "js/memes.js"];

function app() {
  const w = load(FILES);
  const recs = new Map();
  [...w.WS_LIST_SSAT, ...w.WS_LIST_CORE].forEach(l => {
    const [word, pos, def] = l.split("|");
    if (!recs.has(word)) recs.set(word, { word, pos, def });
  });
  const words = [...new Set(w.WS_LIST_SSAT.map(l => l.split("|")[0]))];
  w.WordSplitter.registerWords([...recs.keys(), ...w.WS_COMMON.split(" ")]);
  w.WordSplitter.registerFamily(x => (recs.has(x) ? w.WordLexicon.get(x).family : null));
  const ctx = { words, rec: x => recs.get(x), split: x => w.WordSplitter.split(x) };
  w.WordSmart.setup(ctx);
  w.WordSSAT.setup(ctx);
  return { w, words, recs };
}
const shared = app();
const DAY = 86400000;

test("a derived split keeps every letter", () => {
  const bad = [];
  shared.words.forEach(word => {
    const { parts, overridden } = shared.w.WordSplitter.split(word);
    if (overridden) return; /* hand-written histories may differ: aver is ad + ver */
    let at = 0;
    parts.forEach(p => {
      const i = word.indexOf(p.text, at);
      if (i === -1) bad.push(word);
      else at = i + p.text.length;
    });
  });
  assert.deepStrictEqual(bad, []);
});

test("splitter reads known words and leaves whole ones alone", () => {
  const read = w => shared.w.WordSplitter.split(w).parts.map(p => p.text).join("+");
  assert.equal(read("benevolent"), "bene+vol+ent");
  assert.equal(read("incredulous"), "in+cred+ulous");
  ["father", "star", "butter", "summer"].forEach(w => assert.ok(!read(w).includes("+"), w + " became " + read(w)));
});

test("a right answer lasts longer each time, a miss brings it back sooner", () => {
  const { w } = app();
  const S = w.WordStore;
  const real = Date.now;
  let now = real();
  const w1 = shared.words[0];
  Date.now = () => now;
  try {
    let gap = 0;
    for (let i = 0; i < 5; i++) {
      S.record(w1, true, { options: 4 });
      const next = S.entry(w1).due - now;
      assert.ok(next > gap, "gap " + i + " did not grow");
      gap = next;
      now = S.entry(w1).due;
    }
    S.record(w1, false, { options: 4 });
    assert.ok(S.entry(w1).due - now < gap);
    assert.ok(S.recall(w1, now) > S.recall(w1, now + 30 * DAY));
  } finally { Date.now = real; }
});

test("progress from the old schedule is carried over", () => {
  const src = fs.readFileSync(path.join(ROOT, "js/store.js"), "utf8");
  const saved = { abate: { box: 4, seen: 6, right: 5, wrong: 1, due: Date.now() + DAY, last: Date.now() - DAY } };
  const data = { "wordsplit.progress.v1": JSON.stringify(saved) };
  const win = {};
  new Function("window", "localStorage", src)(win, {
    getItem: k => (k in data ? data[k] : null), setItem: (k, x) => { data[k] = x; }, removeItem: k => { delete data[k]; }
  });
  const e = win.WordStore.entry("abate");
  assert.equal(e.right, 5);
  assert.ok(e.s > 0, "no stability");
  assert.ok(win.WordStore.recall("abate") > 0.5);
});

test("a session is full, has no repeats, and mixes due with new", () => {
  const { w, words } = app();
  assert.equal(w.WordSmart.plan(20).length, 20);
  const real = Date.now;
  const t0 = real();
  Date.now = () => t0 - 60 * DAY;
  words.slice(0, 40).forEach(x => w.WordStore.record(x, true, { options: 4 }));
  Date.now = real;
  const plan = w.WordSmart.plan(20);
  assert.equal(new Set(plan).size, 20);
  const old = plan.filter(x => w.WordStore.entry(x).seen).length;
  assert.equal(old, 15);
});

test("every synonym question has one defensible answer", () => {
  const { w, words, recs } = shared;
  let n = 0;
  w.WordSSAT.synonyms(5000).forEach(q => {
    n += 1;
    assert.equal(q.options.length, 5);
    assert.equal(new Set(q.options.map(o => o.text)).size, 5, q.word);
    assert.equal(q.options.filter(o => o.right).length, 1);
    q.options.filter(o => !o.right).forEach(o => {
      assert.ok(!w.WordLexicon.close(q.word, o.text), q.word + " ~ " + o.text);
      assert.ok(!w.WordLexicon.close(q.answer, o.text), q.answer + " ~ " + o.text);
    });
  });
  assert.ok(n > 900, "only " + n);
  assert.ok(words.length > 4800 && recs.size > 7000);
});

test("every analogy question has one answer, and it is not the only odd one", () => {
  const { w } = shared;
  w.WordSSAT.BANK.forEach(rel => {
    const have = new Set(rel.pairs.map(p => p.join(":")));
    assert.equal(have.size, rel.pairs.length, rel.id + " repeats a pair");
    for (let i = 0; i < 120; i++) {
      const q = w.WordSSAT.analogy(rel);
      assert.equal(q.options.length, 5);
      assert.equal(new Set(q.options.map(o => o.text)).size, 5, q.prompt);
      assert.equal(q.options.filter(o => o.right).length, 1);
      assert.ok(!/[{}]/.test(q.explain), q.explain);
      q.options.filter(o => !o.right).forEach(o => {
        const pair = o.text.includes(" is to ") ? o.text.split(" is to ") : [q.match[0], o.text];
        assert.ok(!have.has(pair.join(":")), q.prompt + " also accepts " + o.text);
      });
    }
  });
});

test("wrong answers are never the answer in other words", () => {
  const { w, words, recs } = shared;
  for (let i = 0; i < words.length; i += 9) {
    const list = w.WordSmart.distractors(words[i], 3);
    assert.equal(list.length, 3, words[i]);
    list.forEach(o => {
      assert.ok(!w.WordLexicon.close(words[i], o), words[i] + " ~ " + o);
      assert.notEqual(recs.get(o).def, recs.get(words[i]).def);
    });
  }
});

test("the offline list matches what the page loads", () => {
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const version = sw.match(/VERSION = (\d+)/)[1];
  const listed = [...sw.matchAll(/^\s+(v\()?"\.\/([^"]*)"/gm)].map(m => ({ path: m[2], versioned: !!m[1] }));
  listed.filter(a => a.path).forEach(a => assert.ok(fs.existsSync(path.join(ROOT, a.path)), a.path + " is listed but missing"));
  const names = new Set(listed.map(a => a.path));
  [...fs.readFileSync(path.join(ROOT, "css/styles.css"), "utf8").matchAll(/url\("\.\.\/([^"]+)"\)/g)].forEach(m =>
    assert.ok(sw.includes('"./' + m[1] + '"'), m[1] + " is not cached"));
  [...page.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].forEach(m => {
    const [file, v] = m[1].split("?v=");
    assert.equal(v, version, file + " is not on version " + version);
    assert.ok(names.has(file), file + " is not cached");
  });
  const memes = fs.readdirSync(path.join(ROOT, "memes"));
  memes.forEach(f => assert.ok(names.has("memes/" + f), f + " is not cached"));
  const credits = shared.w.WordMemes.Library.credits();
  assert.equal(credits.length, memes.length);
  credits.forEach(c => {
    assert.match(c.license, /^(Public domain|CC0|CC BY(-SA)? \d\.\d)/);
    assert.ok(c.artist && c.source.startsWith("https://"));
  });
});
