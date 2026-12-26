/* WordSplit — deciding what to ask next, and what to offer as wrong answers.
 *
 * Three questions, answered from what the student has actually done:
 *   plan()         which words are worth the next few minutes
 *   distractors()  which wrong answers are tempting without being unfair
 *   insights()     which words and word parts keep going wrong
 */
(function () {
  const Store = window.WordStore;
  const Lexicon = window.WordLexicon;
  let ctx = { words: [], rec: () => null, split: () => ({ parts: [] }) };

  function setup(given) {
    ctx = given;
    Store.setTiers(w => Lexicon.get(w).tier);
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const partIds = w => ctx.split(w).parts.filter(p => p.entry).map(p => p.entry.id);

  /* ---------- level ----------
   * How often a never-seen word is already known, by how rare it is. Guesses
   * are taken out, and a few imagined answers keep three lucky taps from
   * looking like mastery. */
  const START = [0.75, 0.5, 0.35, 0.2];
  function known(tier) {
    const row = (Store.getStats().first || {})[tier] || [0, 0, 0];
    const chance = row[1] ? row[2] / row[1] : 0;
    const rate = row[1] ? Math.max(0, (row[0] / row[1] - chance) / (1 - chance)) : 0;
    return (rate * row[1] + START[tier] * 4) / (row[1] + 4);
  }

  /* About how many words on the list are known: seen ones by how well they
   * would be remembered today, the rest by the rates above. */
  function vocabulary() {
    const rate = [0, 1, 2, 3].map(known);
    const first = Store.getStats().first || {};
    let total = 0;
    ctx.words.forEach(w => {
      const r = Store.recall(w);
      total += r === null ? rate[Lexicon.get(w).tier] : Store.entry(w).right ? r : 0;
    });
    return {
      words: Math.round(total),
      answers: Object.values(first).reduce((n, r) => n + r[1], 0)
    };
  }

  /* ---------- what to study ---------- */

  /* New words nobody needs to be taught waste a session, and so do words far
   * out of reach. The best next word is one that is probably not known but is
   * built from parts, or rarity, that are nearly there. */
  function newWords(n, filter) {
    const rate = [0, 1, 2, 3].map(known);
    const warm = new Map(); /* word parts met recently and answered well */
    const progress = Store.getProgress();
    Object.keys(progress).forEach(w => {
      if (!progress[w].right) return;
      partIds(w).forEach(id => warm.set(id, (warm.get(id) || 0) + 1));
    });
    const pool = ctx.words.filter(w => !Store.entry(w).seen && (!filter || filter(w)));
    return pool.map(w => {
      const p = rate[Lexicon.get(w).tier];
      const reach = 1 - Math.abs(p - 0.45) * 1.6;
      const kin = Math.min(2, partIds(w).reduce((m, id) => m + (warm.has(id) ? 1 : 0), 0));
      return [reach + kin * 0.25 + Math.random() * 0.5, w];
    }).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]);
  }

  function due(now) {
    const t = now || Date.now();
    return ctx.words.filter(w => Store.entry(w).seen && Store.entry(w).due <= t)
      .map(w => [Store.recall(w, t), w]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  }

  /* Fading words first, topped up with new ones. A backlog never crowds new
   * words out completely, or a week off would mean a month of only reviews. */
  function plan(n, filter) {
    const old = due().filter(w => !filter || filter(w));
    const room = Math.max(Math.ceil(n * 0.25), n - old.length);
    const fresh = newWords(room, filter);
    const back = old.slice(0, n - fresh.length);
    const out = shuffle(back.concat(fresh));
    if (out.length < n) {
      const rest = ctx.words.filter(w => !out.includes(w) && Store.entry(w).seen && (!filter || filter(w)))
        .map(w => [Store.recall(w), w]).sort((a, b) => a[0] - b[0]);
      out.push(...rest.slice(0, n - out.length).map(x => x[1]));
    }
    return out;
  }

  /* ---------- wrong answers ---------- */

  function looksLike(a, b) {
    let n = 0;
    while (n < a.length && a[n] === b[n]) n += 1;
    let m = 0;
    while (m < a.length && a[a.length - 1 - m] === b[b.length - 1 - m]) m += 1;
    return Math.max(n, m >= 5 ? m - 2 : 0);
  }

  /* A wrong option has to be wrong. Anything a dictionary lists as a synonym,
   * or that shares one with the answer, is out; so is a form of the word
   * itself. What is left is ranked by how likely it is to tempt: words already
   * mixed up with this one, its opposite, words that look like it. */
  function fair(word, other) {
    if (word === other || Lexicon.close(word, other)) return false;
    if (Lexicon.get(word).family.includes(other) || Lexicon.get(other).family.includes(word)) return false;
    const a = ctx.rec(word);
    const b = ctx.rec(other);
    if (!a || !b || a.def === b.def) return false;
    /* a definition that uses the other word, or most of the same words */
    if (a.def.includes(other) || b.def.includes(word)) return false;
    const x = keywords(a.def);
    const y = keywords(b.def);
    /* or a synonym of one that appears in the definition of the other */
    const hint = (w, keys) => Lexicon.get(w).syn.concat(Lexicon.get(w).near).some(s => keys.has(s.slice(0, 6)));
    if (hint(word, y) || hint(other, x)) return false;
    let same = 0;
    x.forEach(k => { if (y.has(k)) same += 1; });
    return same === 0 || same < Math.min(x.size, y.size) / 2;
  }
  const PLAIN = new Set("a an the of to in on or and with by for from that which is be as at it its very not one who having".split(" "));
  function keywords(def) {
    return new Set((def.toLowerCase().match(/[a-z]+/g) || []).filter(w => !PLAIN.has(w)).map(w => w.slice(0, 6)));
  }

  function distractors(word, n) {
    const rec = ctx.rec(word);
    const out = [];
    const take = other => {
      if (out.length >= n || out.includes(other) || !ctx.rec(other)) return;
      if (fair(word, other) && out.every(o => fair(o, other))) out.push(other);
    };
    const mix = Store.entry(word).mix || {};
    Object.keys(mix).sort((a, b) => mix[b] - mix[a]).slice(0, 1).forEach(take);
    shuffle(Lexicon.get(word).opp).slice(0, 1).forEach(take);
    const peers = ctx.words.filter(w => w !== word && ctx.rec(w).pos === rec.pos);
    shuffle(peers.filter(w => looksLike(word, w) >= 3)).slice(0, 6)
      .some(w => { const before = out.length; take(w); return out.length > before; });
    const tier = Lexicon.get(word).tier;
    const near = shuffle(peers.filter(w => Math.abs(Lexicon.get(w).tier - tier) <= 1));
    for (const w of near) { if (out.length >= n) break; take(w); }
    for (const w of shuffle(peers.concat(ctx.words))) { if (out.length >= n) break; take(w); }
    return out;
  }

  /* ---------- what keeps going wrong ---------- */

  function insights() {
    const progress = Store.getProgress();
    const parts = new Map();
    const mixups = [];
    const hard = [];
    Object.keys(progress).forEach(w => {
      const e = progress[w];
      if (!e.seen || !ctx.rec(w)) return;
      ctx.split(w).parts.filter(p => p.entry).forEach(p => {
        const row = parts.get(p.entry.id) || { entry: p.entry, right: 0, wrong: 0, words: [] };
        row.right += e.right;
        row.wrong += e.wrong;
        row.words.push(w);
        parts.set(p.entry.id, row);
      });
      if (e.wrong >= 2 && e.wrong >= e.right) hard.push([e.wrong - e.right, w]);
      Object.keys(e.mix || {}).forEach(o => { if (e.mix[o] >= 2 && ctx.rec(o)) mixups.push([e.mix[o], w, o]); });
    });
    const weak = [...parts.values()]
      .filter(r => r.wrong >= 2 && r.words.length >= 2 && r.wrong / (r.right + r.wrong) >= 0.4)
      .sort((a, b) => b.wrong / (b.right + b.wrong + 2) - a.wrong / (a.right + a.wrong + 2));
    return {
      weak: weak.slice(0, 4),
      mixups: mixups.sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => ({ n: x[0], word: x[1], picked: x[2] })),
      hard: hard.sort((a, b) => b[0] - a[0]).slice(0, 20).map(x => x[1])
    };
  }

  window.WordSmart = { setup, plan, due, newWords, distractors, fair, insights, vocabulary, known, shuffle };
})();
