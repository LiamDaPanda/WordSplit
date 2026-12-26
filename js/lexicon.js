/* WordSplit — what words mean to each other.
 *
 * Synonyms, opposites and categories, built from WordNet by
 * tools/build-lexicon.js, plus the lazily loaded dictionary of common words
 * the study list does not include.
 */
(function () {
  const rows = new Map();
  String(window.WS_LEXICON || "").split("\n").forEach(line => {
    const [head, syn, near, opp, kind, family, tier] = line.split("|");
    if (!head) return;
    const unsure = head.endsWith("?");
    rows.set(unsure ? head.slice(0, -1) : head, {
      sure: !unsure,
      syn: syn ? syn.split(",") : [],
      near: near ? near.split(",") : [],
      opp: opp ? opp.split(",") : [],
      kind: kind ? kind.split(",") : [],
      family: family ? family.split(",") : [],
      tier: Number(tier)
    });
  });
  const NONE = { sure: false, syn: [], near: [], opp: [], kind: [], family: [], tier: 3 };
  const get = word => rows.get(word) || NONE;

  /* Everything that would be a fair answer to "which is closest in meaning?" —
   * so a wrong option can be checked for being accidentally right. */
  function close(a, b) {
    if (a === b) return true;
    const x = get(a);
    const y = get(b);
    const xs = x.syn.concat(x.near);
    const ys = y.syn.concat(y.near);
    return xs.includes(b) || ys.includes(a) || xs.some(w => ys.includes(w));
  }
  const opposite = (a, b) => get(a).opp.includes(b) || get(b).opp.includes(a);

  /* ---------- the bigger dictionary ---------- */
  let extra = null;
  let loading = null;
  function loadExtra() {
    if (extra) return Promise.resolve(extra);
    if (!loading) {
      loading = fetch("js/data/dictionary.json")
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(d => (extra = d.words))
        .catch(() => { loading = null; return {}; });
    }
    return loading;
  }
  function define(word) {
    return loadExtra().then(words => {
      const row = Object.prototype.hasOwnProperty.call(words, word) ? words[word] : null;
      if (!row) return null;
      const bar = row.indexOf("|");
      return { word, pos: row.slice(0, bar), def: row.slice(bar + 1), lists: ["extra"] };
    });
  }

  /* ---------- "did you mean" ---------- */

  /* Edit distance with neighbouring swaps counted as one slip, which is how
   * people actually mistype. Gives up once past the limit. */
  function distance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let before = [];
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
        row.push(v);
        if (v < low) low = v;
      }
      if (low > limit) return limit + 1;
      before = prev;
      prev = row;
    }
    return prev[b.length];
  }
  function suggest(raw, words, n) {
    const limit = raw.length <= 4 ? 1 : 2;
    const out = [];
    words.forEach(w => {
      const d = distance(raw, w, limit);
      if (d <= limit) out.push([d + (w[0] === raw[0] ? 0 : 0.6), w]);
    });
    return out.sort((x, y) => x[0] - y[0] || x[1].localeCompare(y[1])).slice(0, n || 4).map(x => x[1]);
  }

  window.WordLexicon = { get, close, opposite, define, suggest, distance, size: rows.size };
})();
