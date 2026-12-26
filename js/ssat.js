/* WordSplit — questions in the form the SSAT asks them.
 *
 *   synonym   a word in capitals and five choices; pick the closest meaning
 *   analogy   "puppy is to dog as ..." and five choices
 *
 * Synonym answers come from WordNet and analogies from the hand-written bank in
 * js/data/analogies.js, so every right answer can be explained and every wrong
 * one has been checked against it.
 */
(function () {
  const Lexicon = window.WordLexicon;
  const Smart = window.WordSmart;
  const shuffle = Smart.shuffle;
  let ctx = null;
  let pool = null;

  function setup(given) {
    ctx = given;
    pool = null;
  }

  /* ---------- synonyms ---------- */

  /* Read through by hand: 816 pairs, these set aside. WordNet is right that
   * each can mean the other somewhere; a student would be right to object. */
  const WEAK = new Set(("aggravate=exasperate exacerbate=exasperate apoplexy=stroke advocacy=protagonism " +
    "amuse=disport appropriate=capture chaff=straw cheer=exhort consecutive=straight dull=irksome " +
    "entail=implicate euphony=music falsify=interpolate glean=reap gratify=pander inhabit=live " +
    "lurk=waylay materialism=philistinism molecule=mote pique=temper exhort=inspire stain=stigma " +
    "torsion=tortuousness contortion=tortuousness contortion=torsion banal=threadbare " +
    "hackneyed=threadbare threadbare=trite impede=occlude coalesce=mix cite=refer comprise=consist " +
    "hold=maintain derive=gain idealistic=rarefied lofty=rarefied alert=brisk forfeit=waive " +
    "denounce=stigmatize descend=fall").split(" "));

  /* The answer has to be a word the app also teaches, the same part of speech,
   * and WordNet has to agree with our definition about which sense is meant. */
  function answersFor(word) {
    const x = Lexicon.get(word);
    const rec = ctx.rec(word);
    if (!x.sure || !rec) return [];
    return x.syn.filter(s => {
      const r = ctx.rec(s);
      return r && r.pos === rec.pos && Lexicon.get(s).sure && !x.family.includes(s) &&
        !WEAK.has([word, s].sort().join("=")) && !s.startsWith(word.slice(0, 5)) && Lexicon.get(s).syn.includes(word);
    });
  }
  function synonymPool() {
    if (!pool) pool = ctx.words.filter(w => answersFor(w).length);
    return pool;
  }

  function synonym(word) {
    const answers = answersFor(word);
    if (!answers.length) return null;
    const answer = answers[Math.floor(Math.random() * answers.length)];
    const wrong = [];
    const ok = w => !wrong.includes(w) && Smart.fair(answer, w) && wrong.every(x => !Lexicon.close(x, w));
    Smart.distractors(word, 9).filter(ok).forEach(w => { if (wrong.length < 4) wrong.push(w); });
    if (wrong.length < 4) return null;
    return {
      type: "synonym", word, answer, prompt: word,
      options: shuffle([answer].concat(wrong)).map(w => ({ text: w, right: w === answer, word: w }))
    };
  }

  /* ---------- analogies ---------- */

  const MASS = new Set("bread wine cheese drama dance beer glass football copper granite".split(" "));
  const art = w => (MASS.has(w) ? w : (/^[aeiou]/.test(w) ? "an " : "a ") + w);
  const cap = s => s[0].toUpperCase() + s.slice(1);

  const BANK = String(window.WS_ANALOGIES || "").trim().split("\n").map(line => {
    const [id, group, sentence, pairs] = line.split("|");
    return { id, group, sentence, pairs: pairs.split(" ").map(p => p.split(":")) };
  });

  function say(rel, a, b) {
    return cap(rel.sentence
      .replace(/\bA \{a\}/g, art(a)).replace(/\bA \{b\}/g, art(b))
      .replace(/\ba \{a\}/g, art(a)).replace(/\ba \{b\}/g, art(b))
      .replace(/\{A\}/g, cap(a)).replace(/\{B\}/g, cap(b))
      .replace(/\{a\}/g, a).replace(/\{b\}/g, b)) + ".";
  }

  /* Words that would answer the same question. If one is right, none of the
   * others may be offered as wrong. */
  const ALIKE = ["exhaustion fatigue", "instruct teach guide", "smoke fire heat", "injury pain accident",
    "laughter humor elation", "grief resentment offense pain", "wisdom intelligence knowledge skill",
    "den lair burrow lodge nest", "speed distance", "hammer chisel axe", "brush pen", "kitchen bakery",
    "museum theater", "hospital laboratory", "flock herd pack swarm pride", "team crew cast class",
    "food moisture water", "money food", "courage virtue fervor", "doubt gloom", "emotion interest",
    "illness pain", "guard defend", "wander defy", "steal deceive", "royalty justice wisdom",
    "sound order", "experience knowledge", "write sew", "bread crust", "rind peel husk crust shell",
    "generosity virtue", "stinginess dishonesty cruelty", "love peace hope"].map(s => s.split(" "));
  const alike = (a, b) => ALIKE.some(set => set.includes(a) && set.includes(b));

  const any = list => list[Math.floor(Math.random() * list.length)];

  function analogy(relation) {
    const rel = relation || any(BANK);
    const [stem, match, ...spare] = shuffle(rel.pairs);
    if (stem.some(w => match.includes(w))) return analogy(rel);
    const explain = say(rel, stem[0], stem[1]) + " " + say(rel, match[0], match[1]);
    const base = { type: "analogy", relation: rel.id, stem, match, explain, sentence: rel.sentence };

    /* Two shapes, as on the test: choose the matching pair, or finish it. */
    if (Math.random() < 0.5) {
      const others = BANK.filter(r => r.group !== rel.group);
      const wrong = shuffle(others).slice(0, 3).map(r => any(r.pairs));
      /* the right idea the wrong way round is the classic trap */
      if (rel.id !== "same" && rel.id !== "opposite") {
        const back = spare.find(p => !p.some(w => stem.includes(w) || match.includes(w)));
        wrong.push(back ? [back[1], back[0]] : any(others[0].pairs));
      } else wrong.push(any(others[3].pairs));
      const seen = new Set([match.join()]);
      for (const p of wrong) {
        if (seen.has(p.join()) || p.some(w => stem.includes(w))) return analogy(rel);
        seen.add(p.join());
      }
      return Object.assign(base, {
        prompt: stem[0] + " is to " + stem[1] + " as",
        options: shuffle([match].concat(wrong)).map(p => ({ text: p[0] + " is to " + p[1], right: p === match }))
      });
    }
    const taken = new Set([match[1], stem[1], match[0]]);
    const wrong = [];
    spare.concat(shuffle(BANK.filter(r => r.group !== rel.group)).flatMap(r => [any(r.pairs)])).forEach(p => {
      const w = p[1];
      /* another pair may share the answer (lion and owl both have symbols) */
      const alsoRight = rel.pairs.some(q => q[0] === match[0] && q[1] === w);
      if (wrong.length < 4 && !taken.has(w) && !alsoRight && !alike(match[1], w) &&
        !Lexicon.close(match[1], w)) {
        taken.add(w);
        wrong.push(w);
      }
    });
    if (wrong.length < 4) return analogy(rel);
    return Object.assign(base, {
      prompt: stem[0] + " is to " + stem[1] + " as " + match[0] + " is to",
      options: shuffle([match[1]].concat(wrong)).map(w => ({ text: w, right: w === match[1] }))
    });
  }

  /* n analogies with the relations spread out rather than repeated */
  function analogies(n) {
    const out = [];
    const seen = new Set();
    let bag = [];
    while (out.length < n) {
      if (!bag.length) bag = shuffle(BANK);
      const q = analogy(bag.pop());
      const key = q.stem.join() + q.match.join();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(q);
    }
    return out;
  }

  function synonyms(n, words) {
    const out = [];
    for (const w of words || shuffle(synonymPool())) {
      if (out.length >= n) break;
      const q = synonym(w);
      if (q) out.push(q);
    }
    return out;
  }

  /* ---------- the relation between any two words ----------
   * What the Pairs screen asks first; js/analogy.js covers how words are built. */
  function relate(a, b) {
    for (const rel of BANK) {
      for (const p of rel.pairs) {
        const fwd = p[0] === a && p[1] === b;
        if (fwd || (p[0] === b && p[1] === a)) {
          return { id: rel.id, text: say(rel, p[0], p[1]), more: shuffle(rel.pairs).filter(q => q !== p).slice(0, 6)
            .map(q => (fwd ? q : [q[1], q[0]])) };
        }
      }
    }
    const like = id => shuffle(BANK.find(r => r.id === id).pairs).slice(0, 6);
    if (Lexicon.opposite(a, b)) return { id: "opposite", text: cap(a) + " is the opposite of " + b + ".", more: like("opposite") };
    const x = Lexicon.get(a);
    const y = Lexicon.get(b);
    if (x.syn.includes(b) || y.syn.includes(a)) return { id: "same", text: cap(a) + " means nearly the same as " + b + ".", more: like("same") };
    if (x.kind.includes(b)) return { id: "kind", text: cap(a) + " is a kind of " + b + ".", more: like("kind") };
    if (y.kind.includes(a)) return { id: "kind", text: cap(b) + " is a kind of " + a + ".", more: like("kind").map(p => [p[1], p[0]]) };
    if (Lexicon.close(a, b)) return { id: "same", text: cap(a) + " is close in meaning to " + b + ".", more: like("same") };
    return null;
  }

  window.WordSSAT = { setup, synonym, synonyms, synonymPool, analogy, analogies, relate, say, BANK };
})();
