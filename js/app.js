/* WordSplit — views, navigation, and the study modes. */
(function () {
  const Store = window.WordStore;
  const Splitter = window.WordSplitter;
  const Learner = window.WordLearner || null;
  const Memes = window.WordMemes || null;
  const Analogy = window.WordAnalogy || null;
  const Lexicon = window.WordLexicon;
  const Smart = window.WordSmart;
  const SSAT = window.WordSSAT;
  const Test = window.WordTest;
  const Ink = window.WordInk;
  Ink.listen(() => Store.getSettings().sounds !== false);
  const MORPHEMES = window.WS_MORPHEMES;
  const ORIGIN_NAMES = window.WS_ORIGIN_NAMES;

  /* There is one list: the Upper Level SSAT. Nothing else is studied, offered,
   * or switchable.
   *
   * The everyday words loaded alongside it are not a second list — they are a
   * recognition dictionary. They exist so that looking a word up returns a
   * definition instead of a blank, and so the splitter has a vocabulary wide
   * enough to tell a real word from a typo. They are never drilled, never
   * counted, and never named as a choice. */
  const STUDY_LIST = {
    key: "ssat",
    name: "Upper Level SSAT",
    raw: window.WS_LIST_SSAT || []
  };
  const RECOGNITION = { key: "core", raw: window.WS_LIST_CORE || [] };
  const LISTS = { ssat: STUDY_LIST, core: RECOGNITION };

  const POS_NAMES = { n: "noun", v: "verb", adj: "adjective", adv: "adverb" };

  /* word -> {word, pos, def, lists[]} across every list, built once */
  const ALL_WORDS = new Map();
  [STUDY_LIST, RECOGNITION].forEach(list => {
    const key = list.key;
    LISTS[key].words = [];
    LISTS[key].raw.forEach(line => {
      const [word, pos, def] = line.split("|");
      if (!word) return;
      let rec = ALL_WORDS.get(word);
      if (!rec) {
        rec = { word, pos, def, lists: [] };
        ALL_WORDS.set(word, rec);
      }
      if (rec.lists.indexOf(key) === -1) rec.lists.push(key);
      LISTS[key].words.push(word);
    });
  });

  Splitter.registerWords([...ALL_WORDS.keys()].concat(String(window.WS_COMMON || "").split(" ")));
  Splitter.registerMeanings(w => {
    const rec = ALL_WORDS.get(w);
    if (!rec) return "";
    const x = Lexicon.get(w);
    return [rec.def].concat(x.syn, x.near).join(" ");
  });
  Splitter.registerFamily(w => (ALL_WORDS.has(w) ? Lexicon.get(w).family : null));

  /* Reading a word is quick; reading seven thousand is not. Kept until the
   * splitter learns something, at which point every reading may differ. */
  let splits = new Map();
  function splitOf(word) {
    let r = splits.get(word);
    if (!r) splits.set(word, (r = Splitter.split(word)));
    return r;
  }
  function forgetSplits() {
    splits = new Map();
    morphemeIndex = null;
    analogyReady = false;
  }
  const shared = { words: STUDY_LIST.words, rec: w => ALL_WORDS.get(w), split: splitOf };
  Smart.setup(shared);
  SSAT.setup(shared);

  const view = document.getElementById("view");
  const viewTitle = document.getElementById("viewTitle");
  const streakChip = document.getElementById("streakChip");
  const tabbar = document.getElementById("tabbar");

  let state = { view: "today", sub: "split", session: null, browseFilter: "all", rootFilter: "prefix" };

  /* ---------- helpers ---------- */

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  /* Everything that is studied, played, and browsed. */
  function activeWords() {
    return STUDY_LIST.words.length ? STUDY_LIST.words : [...ALL_WORDS.keys()];
  }

  /* Endings that let a definition be found for a form the dictionary does not
   * list directly. Two kinds:
   *
   *  - inflection, where the word is the same word ("abating" -> "abate")
   *  - derivation, where it is a word built from another ("audibility" ->
   *    "audible"), which is where most real lookups were failing: nobody
   *    types the dictionary headword, they type the form they just read.
   *
   * Sorted longest-ending-first at load, so "ibility" is tried before "ity"
   * and the table can be written in whatever order reads best. */
  const ENDINGS = [
    { end: "ibility", add: ["ible"], note: "the quality of being" },
    { end: "ability", add: ["able"], note: "the quality of being" },
    { end: "ically", add: ["ic", "ical"], note: "the adverb from" },
    { end: "ously", add: ["ous"], note: "the adverb from" },
    { end: "ently", add: ["ent"], note: "the adverb from" },
    { end: "antly", add: ["ant"], note: "the adverb from" },
    { end: "fully", add: ["ful", ""], note: "the adverb from" },
    { end: "ily", add: ["y"], note: "the adverb from" },
    { end: "ness", add: ["", "e"], note: "the quality of being" },
    { end: "ancy", add: ["ant", "ance"], note: "the state of being" },
    { end: "ency", add: ["ent", "ence"], note: "the state of being" },
    { end: "acy", add: ["ate", "ant"], note: "the state of being" },
    { end: "atory", add: ["ate"], note: "relating to" },
    { end: "ized", add: ["ize"], note: "past tense of" },
    { end: "ised", add: ["ise", "ize"], note: "past tense of" },
    { end: "izing", add: ["ize"], note: "the -ing form of" },
    { end: "ments", add: ["ment"], note: "plural of" },
    { end: "ies", add: ["y"], note: "plural of" },
    { end: "ied", add: ["y"], note: "past tense of" },
    { end: "ing", add: ["", "e"], note: "the -ing form of" },
    { end: "es", add: ["", "e"], note: "plural of" },
    { end: "ed", add: ["", "e"], note: "past tense of" },
    { end: "est", add: ["", "e"], note: "the superlative of" },
    { end: "er", add: ["", "e"], note: "the comparative of" },
    { end: "ly", add: ["", "e"], note: "the adverb from" },
    { end: "s", add: [""], note: "plural of" }
  ].sort((x, y) => y.end.length - x.end.length);

  /* Find a definition for any word: the entry itself, or the entry for the
   * form it is built from. Returns null only when the word is unknown. */
  function lookupWord(raw) {
    const word = String(raw || "").toLowerCase().trim();
    if (!word) return null;

    const direct = ALL_WORDS.get(word);
    if (direct) return { word, rec: direct, base: word, note: null };

    for (const rule of ENDINGS) {
      if (!word.endsWith(rule.end)) continue;
      const stem = word.slice(0, word.length - rule.end.length);
      if (stem.length < 2) continue;
      const forms = rule.add.map(a => stem + a);
      /* a final -y becomes -i before some endings ("happy" -> "happiest") */
      if (stem.endsWith("i")) forms.push(stem.slice(0, -1) + "y");
      /* a doubled final consonant is dropped before -ing/-ed ("running") */
      const last = stem[stem.length - 1];
      if (stem.length > 3 && last === stem[stem.length - 2] && "bdfglmnprt".includes(last)) {
        forms.push(stem.slice(0, -1));
      }
      for (const form of forms) {
        const rec = ALL_WORDS.get(form);
        if (rec) return { word, rec, base: form, note: rule.note };
      }
    }
    return null;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function sample(arr, n, exclude) {
    const pool = exclude ? arr.filter(x => x !== exclude) : arr;
    return shuffle(pool).slice(0, n);
  }

  /* The wordmark on Today, the screen's name everywhere else. */
  function setTitle(t) {
    viewTitle.innerHTML = t ? esc(t) : '<span class="mark" aria-label="WordSplit"><i>Word</i><i>Split</i></span>';
  }

  function toast(msg) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  function speak(word) {
    if (!Store.getSettings().speakWords) return;
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      u.rate = 0.9;
      window.speechSynthesis.speak(u);
    } catch (err) {
      /* speech is a nicety; never let it break a session */
    }
  }

  /* ---------- the peanut gallery ---------- */

  /* The run has to be counted here rather than in advance(), which does not
   * run until the reader taps Next — by then the caption is already on screen. */
  function noteAnswer(correct) {
    const s = state.session;
    if (!s) return { run: correct ? 1 : 0, hadMissed: false };
    const hadMissed = !!s.everMissed;
    if (correct) {
      s.run = (s.run || 0) + 1;
      return { run: s.run, hadMissed };
    }
    const ended = s.run || 0;
    s.everMissed = true;
    s.run = 0;
    return { run: ended, hadMissed };
  }

  function memeHTML(meme, correct) {
    if (!meme || !Memes || Store.getSettings().memes === false) return "";
    /* A real image wins when the library has one that fits the outcome; the
     * drawn face is the fallback, not the preference. */
    const img = Memes.Library.pick(correct, Store.getSettings().builtinMemes !== false);
    if (img) return memeCardHTML(img, meme.line, correct);
    return (
      '<div class="meme ' + (correct ? "ok" : "no") + '">' +
      icon("face-" + meme.face, "memeFace") +
      '<span class="memeLine">' + esc(meme.line) + "</span></div>"
    );
  }

  /* The classic layout: image, heavy condensed caption in white with a black
   * outline, laid over the bottom. The caption the meme was saved with wins;
   * otherwise the generated line rides along. */
  function memeCardHTML(img, fallbackLine, correct) {
    const caption = img.plain ? "" : img.caption || fallbackLine || "";
    return (
      '<figure class="memeCard lean' + (1 + Math.floor(Math.random() * 3)) + " " + (correct ? "ok" : "no") + (img.plain ? " plain" : img.top ? " top" : "") + '">' +
      '<img src="' + esc(img.url) + '" alt="" loading="lazy">' +
      (caption
        ? '<figcaption class="memeCap">' + esc(caption) + "</figcaption>"
        : "") +
      "</figure>"
    );
  }

  /* The marker's word on it, a star for a run, and a meme. */
  function feedbackHTML(correct, text) {
    const st = noteAnswer(correct);
    const meme = Memes ? Memes.answer(correct, st.run, st.hadMissed) : null;
    const run = correct && st.run >= 3 ? Ink.star(st.run) : "";
    if (run) setTimeout(() => Ink.sound("star"), 420);
    return (
      '<div class="feedback ' + (correct ? "ok" : "no") + '">' + run + "<span>" + esc(text) + "</span></div>" +
      memeHTML(meme, correct)
    );
  }

  /* ---------- split rendering ---------- */

  function pieceHTML(part, i) {
    let kindLabel = part.kind === "link" ? "joins" : part.kind;
    let meaning = part.meaning;
    if (part.kind === "base" && !meaning) {
      /* A leftover middle is only "the base word" when it really is one.
       * "abhorrence" leaves "abhorr", which is not a word and should not be
       * called one — it is a bound stem, so say that instead of overclaiming. */
      const isWord = ALL_WORDS.has(part.text);
      kindLabel = isWord ? "base" : "stem";
      meaning = isWord ? "a word on its own" : "what the affixes attach to";
    }
    return (
      '<button class="piece ' + part.kind + '" style="--i:' + (i || 0) + '" data-morpheme="' +
      esc(part.entry ? part.entry.kind + ":" + part.text : "") + '">' +
      '<span class="pieceText"><span>' + esc(part.text) + "</span></span>" +
      (meaning ? '<span class="pieceMeaning">' + esc(meaning) + "</span>" : "") +
      '<span class="pieceKind">' + esc(kindLabel) + "</span></button>"
    );
  }

  /* The word itself, each letter in the colour of the part it belongs to.
   * Some histories do not line up with the spelling (aver is ad + ver); those
   * are left plain rather than coloured wrongly. */
  function tinted(word, result) {
    if (result.parts.length < 2) return esc(word);
    let at = 0;
    let html = "";
    let lost = false;
    result.parts.forEach(part => {
      const from = word.indexOf(part.text, at);
      if (from === -1) { lost = true; return; }
      html += esc(word.slice(at, from)) + '<span class="t-' + part.kind + '">' + esc(part.text) + "</span>";
      at = from + part.text.length;
    });
    return lost ? esc(word) : html + esc(word.slice(at));
  }

  /* Links, except in the middle of a session, where following one would throw
   * the question away. */
  function chipRow(label, words) {
    if (!words.length) return "";
    const busy = state.session && state.session.index < state.session.items.length;
    return '<div class="kinRow"><span class="defLabel">' + label + '</span><span class="kin">' +
      words.map(w => ALL_WORDS.has(w) && !busy
        ? '<button class="kinWord" data-open="' + esc(w) + '">' + esc(w) + "</button>"
        : '<span class="kinWord plain">' + esc(w) + "</span>").join("") + "</span></div>";
  }

  function splitHTML(word, opts) {
    const options = opts || {};
    const result = splitOf(word);
    const found = lookupWord(word);
    const rec = found ? found.rec : options.rec || null;
    let html = "";

    /* The cut-up word is the headline. The word is written out above it only
     * when the parts do not spell it (aver is ad + ver) or there are none. */
    const pieces = result.parts.length > 1
      ? '<div class="pieces">' + result.parts.map(pieceHTML).join("") + "</div>" : "";
    const spelled = pieces && result.parts.map(p => p.text).join("") === word;
    if (options.showWord !== false) {
      if (!spelled) html += '<div class="wordHead"><span class="word">' + esc(word) + "</span></div>";
      html += pieces;
      if (options.showDefinition !== false) {
        /* A definition always appears. If the word is an inflected form, the
         * base word's meaning stands in, labelled so it is not a surprise. */
        if (rec && found && found.note) {
          html +=
            '<p class="defRow"><span class="defLabel">Meaning:</span>' +
            '<span class="defText">' + esc(found.note) + " <b>" + esc(found.base) +
            "</b>: " + esc(rec.def) + "</span></p>";
        } else if (rec) {
          html +=
            '<p class="defRow"><span class="defLabel">Meaning:</span>' +
            '<span class="defText">' + esc(rec.def) +
            (rec.pos ? ' <i class="pos">' + esc(POS_NAMES[rec.pos] || rec.pos) + "</i>" : "") + "</span></p>";
        } else {
          /* No dictionary entry, but if the parts are real the word can
           * still be explained by what they mean — which is the whole
           * premise of the app, so it should not go blank here. */
          const literal = Splitter.literalReading(result);
          html +=
            '<p class="defRow"><span class="defLabel">Meaning:</span>' +
            '<span class="defText muted">' +
            (literal
              ? "Not in the dictionary, but its parts read as <b>" +
                esc(literal) + "</b>."
              : "Not in the dictionary. This may be a typo, or a word " +
                "WordSplit has not learned yet.") +
            "</span></p>";
        }
      }
    }

    if (pieces) {
      if (options.showWord === false) html += pieces;

      if (result.inflection) {
        html +=
          '<p class="defRow small"><span class="defLabel">Ending:</span>' +
          '<span class="defText muted"><b>' + esc(result.inflection.label) +
          "</b>, " + esc(result.inflection.note) +
          ", removed to show the base.</span></p>";
      }

      const literal = Splitter.literalReading(result);
      if (literal) {
        html +=
          '<p class="defRow"><span class="defLabel">Read the parts:</span>' +
          '<span class="defText">' + esc(literal) + "</span></p>";
      }
    } else {
      html +=
        '<p class="small muted" style="margin-top:12px">' +
        (result.confidence === "whole"
          ? "This one is a single unit: there is no prefix or suffix to peel off."
          : "This word does not come apart into parts worth knowing. Learn it whole.") +
        "</p>";
    }

    if (options.showKin !== false && options.showWord !== false) {
      const x = Lexicon.get(word);
      if (x.sure) html += chipRow("Synonyms:", x.syn.concat(x.near).slice(0, 5)) + chipRow("Opposites:", x.opp.slice(0, 3));
    }

    if (options.showExamples !== false) {
      const shared = relatedWords(word, result);
      if (shared.length) {
        html +=
          chipRow("Same root:", shared);
      }
    }

    /* Teaching the splitter is only offered where a reading is actually in
     * question — not mid-quiz, and not for words it refused to split. */
    if (options.allowTeach && Learner && !result.overridden) {
      html +=
        '<div class="teach" data-teach-word="' + esc(word) + '">' +
        '<span class="small muted">Is this breakdown right?</span>' +
        '<span class="teachBtns">' +
        '<button class="pill" data-teach="yes">Yes</button>' +
        '<button class="pill" data-teach="other">Show other readings</button>' +
        "</span></div>";
    }
    return html;
  }

  /* The ranked alternatives, for someone to pick the right one from. */
  function alternativesHTML(word) {
    const cands = Splitter.candidates(word, 6);
    if (cands.length < 2) {
      return '<p class="small muted">The splitter only sees one way to read this word.</p>';
    }
    return (
      '<h3 class="sectionTitle">Pick the right reading</h3>' +
      '<div class="list">' +
      cands.map((c, i) =>
        '<button class="listItem" data-pick="' + esc(c.signature) +
        '" data-pick-word="' + esc(word) + '"><span>' +
        '<span class="lw">' + c.parts.map(p => esc(p.text)).join(" + ") + "</span>" +
        '<span class="ld">' +
        c.parts.map(p => esc(p.entry ? p.meaning : "stem")).join(" · ") +
        "</span></span>" +
        (i === 0 ? '<span class="small muted">current</span>' : "") +
        "</button>"
      ).join("") +
      "</div>" +
      '<p class="small muted">Choosing one teaches the splitter. It learns the ' +
      "word parts, not just this word, so related words shift too.</p>"
    );
  }

  /* morpheme id -> words containing it. Splitting the whole corpus costs a
   * beat, so build it once on first use instead of on every card render. */
  let morphemeIndex = null;
  function getMorphemeIndex() {
    if (morphemeIndex) return morphemeIndex;
    morphemeIndex = new Map();
    ALL_WORDS.forEach((rec, word) => {
      splitOf(word).parts.forEach(part => {
        if (!part.entry) return;
        let bucket = morphemeIndex.get(part.entry.id);
        if (!bucket) {
          bucket = [];
          morphemeIndex.set(part.entry.id, bucket);
        }
        if (bucket.indexOf(word) === -1) bucket.push(word);
      });
    });
    return morphemeIndex;
  }

  function wordsWithMorpheme(entryId) {
    return getMorphemeIndex().get(entryId) || [];
  }

  /* Other study words that share this word's root, so the parts pay off. */
  function relatedWords(word, result) {
    const roots = result.parts.filter(p => p.kind === "root" && p.entry);
    if (!roots.length) return [];
    const out = [];
    roots.forEach(p => {
      wordsWithMorpheme(p.entry.id).forEach(other => {
        if (other !== word && out.indexOf(other) === -1 && out.length < 6) out.push(other);
      });
    });
    return out;
  }

  /* ---------- view: analogies ---------- */

  /* Put two words in and the app names the relation between them, then lists
   * other pairs that stand in the same one. Meaning comes first (puppy : dog),
   * because that is what the SSAT asks about; how the words are built comes
   * second (benevolent : malevolent). */
  function renderAnalogy(preload, view) {
    const a = (preload && preload[0]) || "";
    const b = (preload && preload[1]) || "";

    view.innerHTML =
      '<form class="pairRow" id="pairForm">' +
      '<input class="field" id="pairA" type="search" autocapitalize="none" ' +
      'autocorrect="off" spellcheck="false" placeholder="word" value="' +
      esc(a) + '">' +
      '<span class="pairIs">is to</span>' +
      '<input class="field" id="pairB" type="search" autocapitalize="none" ' +
      'autocorrect="off" spellcheck="false" placeholder="word" value="' +
      esc(b) + '">' +
      '<button class="btn primary" id="pairGo" type="submit">Find</button>' +
      "</form>" +
      '<div id="pairResult"></div>';

    document.getElementById("pairForm").addEventListener("submit", e => {
      e.preventDefault();
      showAnalogy(
        document.getElementById("pairA").value,
        document.getElementById("pairB").value
      );
    });

    if (a && b) showAnalogy(a, b);
    else {
      document.getElementById("pairResult").innerHTML =
        '<div class="card"><p class="small muted" style="margin-top:0">Put in two ' +
        "words that feel related and the app works out how, then finds other " +
        "pairs that relate the same way.</p>" +
        '<div class="sectionTitle" style="margin-top:14px">Try one</div>' +
        '<div class="chips">' +
        [["puppy", "dog"], ["timid", "bold"], ["surgeon", "scalpel"], ["candid", "frank"],
         ["benevolent", "malevolent"]].map(([x, y]) =>
          '<button class="chip" data-pair="' + esc(x) + "|" + esc(y) + '">' +
          esc(x) + " : " + esc(y) + "</button>").join("") +
        "</div></div>";
      view.querySelectorAll("[data-pair]").forEach(chip => {
        chip.addEventListener("click", () => {
          const [x, y] = chip.dataset.pair.split("|");
          document.getElementById("pairA").value = x;
          document.getElementById("pairB").value = y;
          showAnalogy(x, y);
        });
      });
    }
  }

  function showAnalogy(rawA, rawB) {
    const box = document.getElementById("pairResult");
    if (!box) return;
    const a = String(rawA || "").toLowerCase().trim();
    const b = String(rawB || "").toLowerCase().trim();
    if (!a || !b) return;

    const sense = SSAT.relate(a, b);
    if (sense) {
      box.innerHTML =
        '<div class="card"><div class="relHead">' + esc(a) + ' <span class="relIs">is to</span> ' + esc(b) + "</div>" +
        '<p class="relSay">' + esc(sense.text) + "</p></div>" +
        '<h3 class="sectionTitle">Pairs that relate the same way</h3><div class="list">' +
        sense.more.map(p => '<button class="listItem" data-a="' + esc(p[0]) + '" data-b="' + esc(p[1]) + '"><span>' +
          '<span class="lw">' + esc(p[0]) + ' <span class="relIs">is to</span> ' + esc(p[1]) + "</span></span></button>").join("") +
        "</div>" + buildLinkHTML(a, b);
      box.querySelectorAll("[data-a]").forEach(btn => btn.addEventListener("click", () => {
        document.getElementById("pairA").value = btn.dataset.a;
        document.getElementById("pairB").value = btn.dataset.b;
        showAnalogy(btn.dataset.a, btn.dataset.b);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }));
      return;
    }

    readyAnalogy();
    const missing = [a, b].filter(w => !Analogy || !splitOf(w).parts.some(p => p.entry));
    if (!Analogy) {
      box.innerHTML = '<div class="card"><p class="muted">Analogies are unavailable.</p></div>';
      return;
    }

    const rel = Analogy.relate(a, b);
    if (!rel) {
      box.innerHTML =
        '<div class="card"><div class="feedback no">No link found</div>' +
        "<p>The app does not know how <b>" + esc(a) + "</b> and <b>" + esc(b) + "</b> are related: " +
        "not by meaning, and not by a shared root." +
        (missing.length
          ? " " + esc(missing.join(" and ")) + " may also be outside the dictionary."
          : "") +
        "</p></div>" +
        pairSplitHTML(a, b);
      return;
    }

    const pairs = Analogy.analogues(a, b, 12);
    box.innerHTML =
      '<div class="card">' +
      '<div class="relHead">' + esc(a) + ' <span class="relIs">is to</span> ' + esc(b) + "</div>" +
      '<div class="relTag' + (rel.opposite ? " opposed" : "") + '">' + esc(rel.label) + "</div>" +
      relDetailHTML(rel) +
      "</div>" +
      (pairs.length
        ? '<h3 class="sectionTitle">Pairs that relate the same way</h3>' +
          '<div class="list">' + pairs.map(p =>
            '<button class="listItem" data-word="' + esc(p.a) + '"' +
            (p.b ? ' data-pair-b="' + esc(p.b) + '"' : "") + '>' +
            '<span class="liText"><span class="lw">' + esc(p.a) +
            (p.b ? ' <span class="relIs">is to</span> ' + esc(p.b) : "") + "</span>" +
            '<span class="ld">' + esc(pairGloss(p)) + "</span></span>" +
            (Analogy.isStudy(p.a) ? '<span class="dot ' + Store.level(p.a) + '"></span>' : "") +
            "</button>").join("") + "</div>"
        : '<p class="small muted center">No other pair in the dictionary relates ' +
          "this way. The link is real, but this one is on its own.</p>") +
      pairSplitHTML(a, b);

    box.querySelectorAll(".listItem").forEach(btn => {
      btn.addEventListener("click", () => {
        const other = btn.dataset.pairB;
        if (other) {
          document.getElementById("pairA").value = btn.dataset.word;
          document.getElementById("pairB").value = other;
          showAnalogy(btn.dataset.word, other);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        else visit(() => showWordDetail(btn.dataset.word));
      });
    });
  }

  let analogyReady = false;
  function readyAnalogy() {
    if (analogyReady || !Analogy) return;
    Analogy.index([...ALL_WORDS.keys()], splitOf, STUDY_LIST.words);
    analogyReady = true;
  }

  /* When two words are linked by meaning and also by build, say both. */
  function buildLinkHTML(a, b) {
    readyAnalogy();
    const rel = Analogy && Analogy.relate(a, b);
    return rel ? '<h3 class="sectionTitle">How they are built</h3><div class="card">' +
      '<div class="relTag">' + esc(rel.label) + "</div>" + relDetailHTML(rel) + "</div>" : "";
  }

  function relDetailHTML(rel) {
    if (rel.type === "shared-root") {
      return '<p class="defRow"><span class="defLabel">Shared root:</span>' +
        '<span class="defText"><b>' + esc(rel.fromText) + "</b>, " +
        esc(rel.fromMeaning) + "</span></p>";
    }
    const arrow = '<span class="relArrow">→</span>';
    return (
      '<p class="defRow"><span class="defLabel">Changes:</span><span class="defText">' +
      "<b>" + esc(rel.fromText || "nothing") + "</b> " + arrow + " <b>" +
      esc(rel.toText || "nothing") + "</b></span></p>" +
      (rel.fromMeaning || rel.toMeaning
        ? '<p class="defRow"><span class="defLabel">Meaning:</span>' +
          '<span class="defText">' + esc(rel.fromMeaning || "—") + " " + arrow +
          " " + esc(rel.toMeaning || "—") + "</span></p>"
        : "")
    );
  }

  function pairGloss(p) {
    const rec = ALL_WORDS.get(p.b || p.a);
    return rec ? rec.def : "";
  }

  function pairSplitHTML(a, b) {
    return (
      '<h3 class="sectionTitle">Both, broken apart</h3>' +
      '<div class="card">' + splitHTML(a, { showExamples: false, allowTeach: false }) + "</div>" +
      '<div class="card" style="margin-top:10px">' +
      splitHTML(b, { showExamples: false, allowTeach: false }) + "</div>"
    );
  }

  /* ---------- view: split ---------- */

  function renderSplit(preload, view) {
    const words = activeWords();

    view.innerHTML =
      '<form class="searchRow" id="splitForm">' +
      '<input class="field" id="splitInput" type="search" autocapitalize="none" ' +
      'autocorrect="off" spellcheck="false" enterkeyhint="search" ' +
      'placeholder="Type a word">' +
      '<button class="btn primary" id="splitGo" type="submit">Split</button>' +
      "</form>" +
      '<div id="splitResult"></div>' +
      '<button class="btn wide" id="randomBtn">' + "Split a random word</button>";

    const input = document.getElementById("splitInput");
    const result = document.getElementById("splitResult");

    /* Only real words get broken apart. Typing letters that are not a word
     * used to produce a confident-looking split of nothing, so an unknown
     * string now says so and offers the split as an explicit choice. */
    const run = force => {
      const value = input.value.trim().toLowerCase();
      if (!value) {
        result.innerHTML = "";
        return;
      }
      if (!/^[a-z][a-z'-]*$/.test(value)) {
        result.innerHTML =
          '<div class="card"><p class="muted">Letters only, please. ' +
          esc(value) + " is not a word.</p></div>";
        return;
      }

      const found = lookupWord(value);
      if (splitOf(value).parts.length > 1) setTimeout(() => Ink.sound("snip"), 260);
      if (found || force) {
        result.innerHTML = '<div class="card">' + splitHTML(value, { allowTeach: true }) + "</div>" +
          (found ? "" : '<p class="small muted center">Split from its parts alone. ' +
            "This word is not in the dictionary, so treat it as a guess.</p>");
        return;
      }
      /* not on the lists: try the bigger dictionary, then offer near misses */
      Lexicon.define(value).then(rec => {
        if (input.value.trim().toLowerCase() !== value) return;
        if (rec) {
          result.innerHTML = '<div class="card">' + splitHTML(value, { rec, allowTeach: true }) + "</div>";
          return;
        }
        const near = Lexicon.suggest(value, ALL_WORDS.keys());
        result.innerHTML =
          '<div class="card"><div class="wordHead"><span class="word">' + esc(value) + "</span></div>" +
          (near.length
            ? '<p style="margin-bottom:8px">Not a word I know. Did you mean:</p><div class="chips">' +
              near.map(w => '<button class="chip" data-try="' + esc(w) + '">' + esc(w) + "</button>").join("") + "</div>"
            : '<p class="muted">Not in the dictionary. Check the spelling, or split it anyway ' +
              "to see which parts it has.</p>") +
          '<button class="btn wide" id="forceSplit" style="margin-top:12px">Split it anyway</button></div>';
        document.getElementById("forceSplit").addEventListener("click", () => run(true));
        result.querySelectorAll("[data-try]").forEach(b => b.addEventListener("click", () => {
          input.value = b.dataset.try;
          run(false);
        }));
      });
    };

    document.getElementById("splitForm").addEventListener("submit", e => {
      e.preventDefault();
      input.blur(); /* dismisses the iOS keyboard so the result is visible */
      run(false);
    });
    input.addEventListener("search", () => run(false));
    if (preload) {
      input.value = preload;
      run(false);
    }
    document.getElementById("randomBtn").addEventListener("click", () => {
      const w = words[Math.floor(Math.random() * words.length)];
      input.value = w;
      run(false);
      speak(w);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* one per local day, drawn from words worth knowing but not obscure */
  function wordOfTheDay() {
    const pool = STUDY_LIST.words.filter(w => {
      const t = Lexicon.get(w).tier;
      return (t === 1 || t === 2) && splitOf(w).parts.length > 1;
    });
    const day = Math.round(new Date(new Date().setHours(12, 0, 0, 0)).getTime() / 86400000);
    return pool[(day * 7919) % pool.length];
  }

  /* ---------- view: today ---------- */

  function renderToday() {
    setTitle("");
    const stats = Store.getStats();
    const goal = Store.getSettings().dailyGoal;
    const waiting = Smart.due();
    const n = Store.getSettings().sessionLength;
    const fresh = !stats.studied;
    const old = Math.min(waiting.length, n - Math.ceil(n * 0.25));
    const vocab = Smart.vocabulary();
    const look = Smart.insights();
    const word = wordOfTheDay();
    const last = Store.getTests().slice(-1)[0];

    const plan = fresh ? "A first set of " + n + " words. The app works out your level from how you do"
      : old ? old + " word" + (old === 1 ? "" : "s") + " starting to fade, " + (n - old) + " new"
        : "Nothing is fading. " + n + " new words at your level";

    const dots = Array.from({ length: goal }, (_, i) =>
      '<i class="' + (i < stats.today ? "in" : "") + '" style="--i:' + i + '">' + "</i>").join("");
    const mark = (100 * vocab.words / STUDY_LIST.words.length).toFixed(1);

    view.innerHTML =
      '<section class="hero"><p class="stamp">' + new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) + "</p>" +
      "<h2>" + (stats.today >= goal ? "Done for today" : fresh ? "Pencil ready?" : "Today\u2019s words") + "</h2>" +
      "<p>" + plan + ".</p>" +
      '<div class="sheet" role="img" aria-label="' + stats.today + " of " + goal + ' answers today">' + dots + "</div>" +
      '<p class="goal small"><b>' + stats.today + "</b> of " + goal + " answers</p>" +
      '<button class="btn primary wide" id="startToday">' + (stats.today >= goal ? "Do another set" : stats.today ? "Keep going" : "Start") + "</button></section>" +

      (Test.running() ? '<button class="rowBtn urgent" id="resumeTest"><span><span class="mName">Your practice test is still running</span>' +
        '<span class="mDesc">Go back to it</span></span></button>' : "") +

      weekHTML(stats) +

      (vocab.answers >= 12
        ? '<div class="ruler"><p>You probably know <b>' + vocab.words.toLocaleString() + "</b> of the " + STUDY_LIST.words.length.toLocaleString() +
          ' words.</p><div class="rule"><i style="left:' + mark + '%"></i></div>' +
          '<p class="small muted">A guess from ' + vocab.answers + " first tries, with lucky ones taken out.</p></div>"
        : "") +

      (look.weak.length || look.mixups.length || look.hard.length
        ? '<h3 class="sectionTitle">What keeps catching you</h3><div>' +
          look.weak.slice(0, 2).map(r => '<button class="trouble" data-part="' + r.entry.kind + ":" + esc(r.entry.key) + '">' +
            '<span class="lw"><span class="t-' + r.entry.kind + '">' + esc(r.entry.key) + "</span></span><span>" + esc(r.entry.meaning.split(",")[0]) +
            '</span><span class="penNote">missed ' + r.wrong + " of " + (r.right + r.wrong) + "</span></button>").join("") +
          look.mixups.slice(0, 2).map(m => '<div class="trouble"><span><b>' + esc(m.word) + "</b> or <b>" + esc(m.picked) +
            '</b>?</span><span class="penNote">mixed up ' + m.n + " times</span></div>").join("") +
          (look.hard.length >= 3 ? '<button class="btn wide" id="fixHard" style="margin-top:12px">Work on your ' + look.hard.length + " hardest words</button>" : "") +
          "</div>" : "") +

      '<h3 class="sectionTitle">Word of the day</h3>' +
      '<div class="daily" data-open="' + esc(word) + '" role="button" tabindex="0">' +
      splitHTML(word, { showExamples: false, showKin: false }) + "</div>" +

      '<button class="rowBtn" id="toTest"><span><span class="mName">' +
      (last ? "Last practice test: " + Test.nice(last.raw) + " of " + last.of : "Take a practice test") + '</span><span class="mDesc">' +
      (last ? "See if you can beat it" : "Find out where you stand before you study") + "</span></span></button>";

    document.getElementById("startToday").addEventListener("click", () => startSession("today"));
    document.getElementById("toTest").addEventListener("click", () => { go("study", null, true); Test.running() ? Test.render(view) : Test.open(view); });
    const resume = document.getElementById("resumeTest");
    if (resume) resume.addEventListener("click", () => go("study"));
    const fix = document.getElementById("fixHard");
    if (fix) fix.addEventListener("click", () => startSession("today", look.hard));
    view.querySelectorAll("[data-part]").forEach(b => b.addEventListener("click", () => {
      const [kind, form] = b.dataset.part.split(":");
      visit(() => showMorphemeDetail(kind, form));
    }));
  }

  /* The last seven days as a star chart: a star for a full day, a pencil
   * mark for a day with some work in it. */
  function weekHTML(stats) {
    if (!stats.studied) return "";
    const goal = Store.getSettings().dailyGoal;
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const n = stats.log[Store.dayKey(d.getTime())] || 0;
      days.push('<div class="day' + (i ? "" : " now") + '" title="' + n + ' answers"><span>' +
        d.toLocaleDateString(undefined, { weekday: "short" }) + "</span>" + (n >= goal ? Ink.star() : n ? "<b>" + n + "</b>" : "") + "</div>");
    }
    return '<div class="week" aria-label="Answers over the last seven days">' + days.join("") + "</div>";
  }

  /* ---------- view: explore ---------- */

  const SUBS = [["split", "Split"], ["pairs", "Pairs"], ["words", "Words"], ["roots", "Roots"]];

  /* Four ways to look something up, sharing one tab. */
  function renderExplore() {
    const outer = document.getElementById("view");
    setTitle("Explore");
    outer.innerHTML = '<div class="seg" role="tablist">' + SUBS.map(([id, label]) =>
      '<button role="tab" data-sub="' + id + '" aria-selected="' + (state.sub === id) + '">' + label + "</button>").join("") +
      '</div><div id="subview"></div>';
    outer.querySelectorAll("[data-sub]").forEach(b => b.addEventListener("click", () => go("explore", b.dataset.sub)));
    ({ split: renderSplit, pairs: renderAnalogy, words: renderBrowse, roots: renderRoots })[state.sub](null, document.getElementById("subview"));
  }

  /* ---------- view: practice ---------- */

  /* eg: each mode shows what it asks, instead of a picture of a brain. */
  const MODES = [
    { id: "synonyms", group: "SSAT questions", name: "Synonyms", desc: "Closest meaning, five choices", eg: "ACRID = ?" },
    { id: "analogies", group: "SSAT questions", name: "Analogies", desc: "Finish the pair, five choices", eg: "puppy : dog ::<br>kitten : ?" },
    { id: "meaning", group: "Learn the words", name: "Pick the meaning", desc: "Word first", eg: "lucid = ?" },
    { id: "word", group: "Learn the words", name: "Pick the word", desc: "Definition first", eg: "? = easy to<br>understand" },
    { id: "flashcards", group: "Learn the words", name: "Flashcards", desc: "Flip, then grade yourself", eg: "lucid \u21c4 clear" },
    { id: "spell", group: "Learn the words", name: "Spell it", desc: "From memory", eg: "l _ _ _ d" },
    { id: "parts", group: "Learn the parts", name: "Parts quiz", desc: "What does this piece mean?", eg: '<span class="t-prefix">bene</span>volent' },
    { id: "build", group: "Learn the parts", name: "Build it", desc: "Put the pieces together", eg: '<span class="t-prefix">in</span> <span class="t-root">cred</span> <span class="t-suffix">ible</span>' }
  ];

  /* One <use> of the sprite in index.html; colour comes from the theme. */
  function icon(id, cls) {
    return '<svg class="' + (cls || "gIcon") + '" aria-hidden="true"><use href="#i-' +
      id + '"/></svg>';
  }

  function renderStudy() {
    setTitle("Practice");
    if (state.session) return renderSession();
    if (Test.running()) return Test.render(view);

    let group = "";
    view.innerHTML =
      '<button class="booklet" id="openTest"><span class="bookTop">Verbal section</span><span class="bookName">Practice test</span>' +
      '<span class="bookInfo">60 questions, 30 minutes</span><span class="bookStop">Do not open until you are ready.</span></button>' +
      MODES.map(m => {
        const head = m.group === group ? "" : '<h3 class="sectionTitle">' + esc(m.group) + "</h3>";
        group = m.group;
        return head + '<button class="rowBtn modeCard" data-mode="' + m.id + '"><span><span class="mName">' + esc(m.name) +
          '</span><span class="mDesc">' + esc(m.desc) + '</span></span><span class="eg">' + m.eg + "</span></button>";
      }).join("");

    document.getElementById("openTest").addEventListener("click", () => Test.open(view));
    view.querySelectorAll(".modeCard").forEach(btn => {
      btn.addEventListener("click", () => startSession(btn.dataset.mode));
    });
  }

  function stat(value, label) {
    return '<div class="stat"><span class="sv">' + esc(value) + '</span>' +
      '<span class="sl">' + esc(label) + "</span></div>";
  }

  let sessionCounter = 0;

  /* The daily session asks each word the hardest question it is ready for:
   * recognise it first, produce it once it has settled. */
  function kindFor(word) {
    const e = Store.entry(word);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const synonym = SSAT.synonymPool().includes(word);
    if (!e.seen || e.s < 2) return "meaning";
    if (e.s < 8) return pick(synonym ? ["word", "synonyms"] : ["word", "meaning"]);
    return pick(["spell", "word"].concat(synonym ? ["synonyms"] : [], buildableWord(word) ? ["build"] : []));
  }

  const FILTERS = {
    parts: w => splitOf(w).parts.some(p => p.entry),
    build: w => buildableWord(w)
  };

  /* mode: a mode id, or "today". only: a fixed list of words to work through */
  function startSession(mode, only) {
    const n = Store.getSettings().sessionLength;
    let items;
    if (mode === "analogies") {
      items = SSAT.analogies(n).map(q => ({ kind: "analogies", q, word: null }));
    } else if (mode === "synonyms") {
      const can = new Set(SSAT.synonymPool());
      items = SSAT.synonyms(n, Smart.plan(n * 2, w => can.has(w))).map(q => ({ kind: "synonyms", q, word: q.word }));
    } else {
      const words = only || Smart.plan(n, FILTERS[mode]);
      items = words.map(word => ({ word, kind: mode === "today" ? kindFor(word) : mode }));
    }
    if (!items.length) {
      toast("No words fit that mode yet");
      return;
    }

    state.session = {
      /* stamped so a timer left over from a previous session cannot advance
       * this one when someone quits and restarts quickly */
      id: (sessionCounter += 1),
      mode,
      items,
      first: items.length,
      index: 0,
      right: 0,
      wrong: 0,
      missed: [],
      marks: [],
      answered: false,
      flipped: false
    };
    if (state.view !== "study") go("study", null, true);
    else renderSession();
  }

  function endSession() {
    stopQuestionTimer();
    const from = state.session && state.session.mode;
    state.session = null;
    go(from === "today" ? "today" : "study");
  }

  /* ---------- the clock ----------
   *
   * The Upper Level SSAT verbal section is 60 questions in 30 minutes, which
   * is 30 seconds each — and knowing a word is not the same skill as knowing
   * it in half a minute. Modes with one definite answer are timed; flashcards
   * are not, because a self-graded card has no moment at which it is wrong.
   */
  const TIMED_MODES = ["meaning", "word", "parts", "spell", "synonyms", "analogies", "build"];
  let questionTicker = null;

  function stopQuestionTimer() {
    if (questionTicker) {
      clearInterval(questionTicker);
      questionTicker = null;
    }
  }

  function questionLimit(mode) {
    const secs = Store.getSettings().questionSeconds;
    if (!secs || TIMED_MODES.indexOf(mode) === -1) return 0;
    return secs;
  }

  function timerHTML(secs) {
    return (
      Ink.clock("qTimer", "qLeft", 100, secs)
    );
  }

  function startQuestionTimer(s, secs) {
    stopQuestionTimer();
    if (!secs) return;
    const endsAt = Date.now() + secs * 1000;
    const at = s.index;
    const id = s.id;

    const paint = () => {
      /* A timer from an abandoned question must never fire into a later one. */
      if (!state.session || state.session.id !== id || state.session.index !== at) {
        return stopQuestionTimer();
      }
      const ring = document.getElementById("qTimer");
      const label = document.getElementById("qLeft");
      if (!ring) return stopQuestionTimer();
      const left = Math.max(0, endsAt - Date.now());
      const pct = (100 * left) / (secs * 1000);
      ring.style.setProperty("--left", pct);
      ring.classList.toggle("low", left <= 5000);
      if (label) label.textContent = Math.ceil(left / 1000);
      if (left > 0) return;

      stopQuestionTimer();
      /* Running out is a miss, the same as it is on the test: no answer, no
       * credit. The answer is still shown, because the point is to learn it. */
      if (!s.answered && typeof s.onTimeout === "function") s.onTimeout();
    };
    paint();
    questionTicker = setInterval(paint, 100);
  }

  function renderSession() {
    const s = state.session;
    if (s.index >= s.items.length) return renderSessionDone();

    const item = s.items[s.index];
    const kind = item.kind;
    const word = item.word;
    if (kind === "synonyms" && !item.q) {
      item.q = SSAT.synonym(word);
      if (!item.q) { item.kind = "meaning"; return renderSession(); }
    }
    const secs = questionLimit(kind);
    s.onTimeout = null;
    s.shownAt = s.flipped ? s.shownAt : Date.now();
    s.limit = secs;
    const header =
      '<div class="sessionTop"><button class="iconBtn" id="quitBtn" aria-label="End session">' + icon("x") + "</button>" +
      '<div class="answers" role="img" aria-label="Question ' + (s.index + 1) + " of " + s.items.length + '">' + s.items.map((_, i) =>
        '<i class="' + (i < s.index ? s.marks[i] : i === s.index ? "at" : "") + '"></i>').join("") + "</div>" +
      (secs ? timerHTML(secs) : "") + "</div>" +
      (item.again ? '<p class="small againTag">' + icon("repeat", "tIcon") + "You missed this one earlier</p>" : "");

    const DRAW = {
      flashcards: flashcardHTML, meaning: w => choiceHTML(w, "meaning"), word: w => choiceHTML(w, "word"),
      parts: partsHTML, spell: spellHTML, build: buildHTML,
      synonyms: () => testQuestionHTML(item.q), analogies: () => testQuestionHTML(item.q)
    };
    const BIND = {
      flashcards: bindFlashcard, meaning: bindChoice, word: bindChoice, parts: bindParts, spell: bindSpell,
      build: bindBuild, synonyms: () => bindTestQuestion(item.q), analogies: () => bindTestQuestion(item.q)
    };
    view.innerHTML = header + DRAW[kind](word) + '<div id="after"></div>';
    window.scrollTo(0, 0);
    if (!s.flipped) Ink.turn(view);
    document.getElementById("quitBtn").addEventListener("click", endSession);
    BIND[kind](word);

    startQuestionTimer(s, secs);
    if (word && kind !== "word" && kind !== "spell" && kind !== "build") speak(word);
  }

  /* how: what the answer proves (see Store.record) */
  function advance(correct, word, how) {
    stopQuestionTimer();
    const s = state.session;
    const item = s.items[s.index];
    s.marks[s.index] = correct ? "right" : "missed";
    Ink.sound("page");
    if (word) Store.record(word, correct, how);
    else Store.touch(correct);
    if (!item.again) {
      if (correct) s.right += 1;
      else s.wrong += 1;
    }
    if (!correct && word) {
      if (!s.missed.includes(word)) s.missed.push(word);
      /* Bring a miss back a few questions later, once, while there is still
       * something to forget. Seeing the answer is not the same as knowing it. */
      if (!item.again) {
        const at = Math.min(s.items.length, s.index + 4 + Math.floor(Math.random() * 3));
        s.items.splice(at, 0, { word, kind: item.kind === "flashcards" ? "flashcards" : "meaning", again: true });
      }
    }
    s.index += 1;
    s.answered = false;
    s.flipped = false;
    s.build = null;
    renderSession();
  }

  function nextButton(correct, word, how) {
    const s = state.session;
    const spent = (Date.now() - s.shownAt) / 1000;
    const proof = Object.assign({ slow: !!s.limit && spent > s.limit * 0.7 }, how);
    const host = document.getElementById("after");
    const next = document.createElement("button");
    next.className = "btn primary wide nextBtn";
    next.textContent = s.index + 1 >= s.items.length && correct ? "Finish" : "Next";
    host.appendChild(next);
    next.addEventListener("click", () => advance(correct, word, proof));
    next.focus({ preventScroll: true });
    /* long enough to see the answer being marked */
    setTimeout(() => { if (host.isConnected) host.scrollIntoView({ behavior: "smooth", block: "start" }); }, 750);

    /* Auto-advance is off by default: a right answer still has an
     * explanation worth reading, and being yanked to the next card mid-
     * sentence is worse than tapping Next. */
    const delay = Store.getSettings().autoAdvanceMs || 0;
    if (delay && correct) {
      const at = s.index;
      setTimeout(() => {
        const now = state.session;
        if (now && now.id === s.id && now.index === at && now.answered) advance(true, word, proof);
      }, delay);
    }
  }

  function explain(html) {
    stopQuestionTimer();
    const panel = document.createElement("div");
    panel.className = "after";
    panel.innerHTML = html;
    document.getElementById("after").appendChild(panel);
  }

  function renderSessionDone() {
    stopQuestionTimer();
    const s = state.session;
    const total = s.right + s.wrong;
    const pct = total ? Math.round((s.right / total) * 100) : 0;
    view.innerHTML =
      '<div class="result">' + scoreHTML(s.right, total) +
      '<p class="penNote big">' + remark(pct) + "</p>" +
      memeHTML(Memes ? Memes.summary(pct) : null, pct >= 50) + "</div>" +
      (s.missed.length
        ? '<h3 class="sectionTitle">Worth another look</h3><div class="list">' + s.missed.map(wordRow).join("") + "</div>"
        : "") +
      '<button class="btn primary wide" id="againBtn" style="margin-top:14px">' +
      (s.mode === "today" ? "Keep going" : "Go again") + "</button>" +
      '<button class="btn wide" id="doneBtn" style="margin-top:10px">Done</button>';
    Ink.turn(view);
    if (pct >= 80) setTimeout(() => { Ink.punch(view.querySelector(".doneNum"), 60); Ink.sound("star"); }, 500);
    document.getElementById("againBtn").addEventListener("click", () => startSession(s.mode));
    document.getElementById("doneBtn").addEventListener("click", endSession);
    updateStreakChip();
  }

  /* The mark at the top of the paper, circled. */
  function scoreHTML(n, of) {
    return '<div class="doneNum">' + Ink.ring() + n + "<span>/" + of + "</span></div>";
  }
  function remark(pct) {
    return pct === 100 ? "Perfect. Show-off." : pct >= 85 ? "Excellent work!" : pct >= 65 ? "Good. Fix the rest below."
      : pct >= 40 ? "Getting there. Keep at it." : "See me after class.";
  }

  function wordRow(w) {
    const rec = ALL_WORDS.get(w);
    return '<button class="listItem" data-open="' + esc(w) + '"><span><span class="lw">' + tinted(w, splitOf(w)) +
      '</span><span class="ld">' + esc(rec ? rec.def : "") + '</span></span><span class="dot ' + Store.level(w) + '"></span></button>';
  }

  /* --- SSAT questions: synonyms and analogies --- */

  function testQuestionHTML(q) {
    return '<div class="ask">' + (q.type === "synonym"
      ? '<div class="prompt">Closest in meaning to</div>' + Ink.bigWord(esc(q.word.toUpperCase()), true)
      : '<div class="prompt">Finish the analogy</div><div class="analogyLine">' + esc(q.prompt[0].toUpperCase() + q.prompt.slice(1)) + "…</div>") +
      '</div><div class="choices">' + q.options.map((o, i) =>
        Ink.option(i, 'data-i="' + i + '"', esc(o.text))).join("") + "</div>";
  }

  function explainQuestion(q) {
    if (q.type === "analogy") {
      return '<p class="defRow"><span class="defLabel">Say it:</span><span class="defText">' + esc(q.explain) + "</span></p>";
    }
    const other = ALL_WORDS.get(q.answer);
    return splitHTML(q.word, { showExamples: false }) + '<p class="defRow"><span class="defLabel">' + esc(q.answer) +
      ':</span><span class="defText">' + esc(other ? other.def : "") + "</span></p>";
  }

  function bindTestQuestion(q) {
    const s = state.session;
    const reveal = (picked, timedOut) => {
      if (s.answered) return;
      s.answered = true;
      const correct = picked !== null && q.options[picked].right;
      view.querySelectorAll(".choice").forEach((b, i) => {
        b.disabled = true;
        if (q.options[i].right) Ink.grade(b, true, i === picked);
        else if (i === picked) Ink.grade(b, false, true);
      });
      const mix = !correct && picked !== null ? q.options[picked].word : null;
      explain(feedbackHTML(correct, correct ? "Correct" : timedOut ? "Out of time" : "Not quite") + explainQuestion(q) +
        (mix && ALL_WORDS.get(mix) ? '<p class="defRow small"><span class="defLabel">' + esc(mix) + ':</span><span class="defText muted">' +
          esc(ALL_WORDS.get(mix).def) + "</span></p>" : ""));
      nextButton(correct, q.word || null, { options: 5, mixup: mix });
    };
    view.querySelectorAll(".choice").forEach((btn, i) => btn.addEventListener("click", () => reveal(i, false)));
    s.onTimeout = () => reveal(null, true);
  }

  /* --- flashcards --- */

  function flashcardHTML(word) {
    const s = state.session;
    const rec = ALL_WORDS.get(word);
    const settings = Store.getSettings();
    let inner;

    if (!s.flipped) {
      inner =
        Ink.bigWord(esc(word)) +
        (settings.showHints ? hintHTML(word) : "") +
        '<div class="tapHint">Tap to turn over</div>';
    } else {
      inner =
        '<div class="prompt"><b>' + esc(word) + "</b></div>" +
        '<div class="bigDef">' + esc(rec ? rec.def : "") + "</div>" +
        splitHTML(word, { showWord: false, showDefinition: false, showExamples: false });
    }

    return (
      '<div class="flip' + (s.flipped ? " back" : "") + '" id="flipCard">' + inner + "</div>" +
      (s.flipped
        ? '<div class="row"><button class="btn wide" id="missBtn">Missed it</button>' +
          '<button class="btn primary wide" id="gotBtn">Got it</button></div>'
        : "")
    );
  }

  function hintHTML(word) {
    const result = splitOf(word);
    const parts = result.parts.filter(p => p.entry);
    if (!parts.length) return "";
    return (
      '<div class="literal">' +
      parts.map(p => "<b>" + esc(p.text) + "</b> = " + esc(p.meaning)).join(" · ") +
      "</div>"
    );
  }

  function bindFlashcard(word) {
    const s = state.session;
    const card = document.getElementById("flipCard");
    card.addEventListener("click", () => {
      if (s.flipped) return;
      s.hinted = !!card.querySelector(".literal");
      s.flipped = true;
      Ink.sound("page");
      renderSession();
    });
    if (s.flipped) {
      document.getElementById("gotBtn").addEventListener("click", () => advance(true, word, { recall: true, hinted: s.hinted }));
      document.getElementById("missBtn").addEventListener("click", () => advance(false, word));
    }
  }

  /* --- multiple choice --- */

  function choiceHTML(word, direction) {
    const rec = ALL_WORDS.get(word);
    const distractors = Smart.distractors(word, 3);
    const options = shuffle([word].concat(distractors));
    state.session.options = options;

    if (direction === "meaning") {
      return (
        '<div class="ask"><div class="prompt">What does it mean?</div>' +
        Ink.bigWord(esc(word)) + "</div>" +
        '<div class="choices">' +
        options.map((w, i) => {
          const r = ALL_WORDS.get(w);
          return Ink.option(i, 'data-word="' + esc(w) + '"', esc(r ? r.def : w));
        }).join("") +
        "</div>"
      );
    }
    return (
      '<div class="ask"><div class="prompt">Which word means this?</div>' +
      '<div class="bigDef">' + esc(rec ? rec.def : "") + "</div></div>" +
      '<div class="choices">' +
      options.map((w, i) => Ink.option(i, 'data-word="' + esc(w) + '"', esc(w))).join("") +
      "</div>"
    );
  }

  function bindChoice(word) {
    const s = state.session;
    view.querySelectorAll(".choice").forEach(btn => {
      btn.addEventListener("click", () => {
        if (s.answered) return;
        s.answered = true;
        const picked = btn.dataset.word;
        const correct = picked === word;

        view.querySelectorAll(".choice").forEach(b => {
          b.disabled = true;
          if (b.dataset.word === word) Ink.grade(b, true, b === btn);
          else if (b === btn) Ink.grade(b, false, true);
        });

        showAfterAnswer(word, correct, false, picked);
      });
    });

    s.onTimeout = () => {
      if (s.answered) return;
      s.answered = true;
      view.querySelectorAll(".choice").forEach(b => {
        b.disabled = true;
        if (b.dataset.word === word) Ink.grade(b, true, false);
      });
      showAfterAnswer(word, false, true);
    };
  }

  function showAfterAnswer(word, correct, timedOut, picked) {
    const other = !correct && picked ? ALL_WORDS.get(picked) : null;
    explain(feedbackHTML(correct, correct ? "Correct" : timedOut ? "Out of time" : "Not quite") +
      splitHTML(word, { showExamples: false }) +
      (other ? '<p class="defRow small"><span class="defLabel">' + esc(picked) + ':</span><span class="defText muted">' +
        esc(other.def) + "</span></p>" : ""));
    nextButton(correct, word, { options: 4, mixup: picked });
  }

  /* --- parts quiz --- */

  function partsHTML(word) {
    const result = splitOf(word);
    const candidates = result.parts.filter(p => p.entry);
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    state.session.target = target;

    const sameKind = MORPHEMES[target.entry.kind].filter(m => m.id !== target.entry.id);
    const wrong = sample(sameKind, 3).map(m => m.meaning);
    const options = shuffle([target.meaning].concat(wrong));

    return (
      '<div class="ask"><div class="prompt">In <b>' + esc(word) +
      "</b>, what does this part mean?</div>" +
      '<div class="pieces quiz">' +
      result.parts.map(p => '<span class="piece ' + p.kind + (p === target ? "" : " dim") + '"><span class="pieceText"><span>' +
        esc(p.text) + "</span></span>" + (p === target ? '<span class="pieceMeaning">means what?</span>' : "") + "</span>").join("") +
      "</div></div>" +
      '<div class="choices">' +
      options.map((m, i) => Ink.option(i, 'data-meaning="' + esc(m) + '"', esc(m))).join("") +
      "</div>"
    );
  }

  function bindParts(word) {
    const s = state.session;
    const target = s.target;

    /* Shared by the tap and by the clock running out, so a timeout reveals
     * exactly what an answer would have. */
    const reveal = (correct, picked, timedOut) => {
      if (s.answered) return;
      s.answered = true;
      view.querySelectorAll(".choice").forEach(b => {
        b.disabled = true;
        if (b.dataset.meaning === target.meaning) Ink.grade(b, true, b === picked);
        else if (b === picked) Ink.grade(b, false, true);
      });

      const entry = target.entry;
      explain(feedbackHTML(correct, correct ? "Correct" : timedOut ? "Out of time" : "Not quite") +
        "<p><b>" + esc(entry.key) + "-</b> (" +
        esc(ORIGIN_NAMES[entry.origin] || entry.origin) + ") means <b>" +
        esc(entry.meaning) + "</b>.</p>" +
        (entry.examples.length
          ? '<p class="examples"><b>Also in:</b> ' +
            entry.examples.map(e => esc(e)).join(", ") + "</p>"
          : ""));

      nextButton(correct, word, { options: 0 });
    };

    view.querySelectorAll(".choice").forEach(btn => {
      btn.addEventListener("click", () => {
        reveal(btn.dataset.meaning === target.meaning, btn, false);
      });
    });

    s.onTimeout = () => reveal(false, null, true);
  }

  /* --- build it ---
   *
   * The same tile mechanic as the Build It game, but as a study mode: one word
   * at a time, scheduled like every other mode
   * rather than against a clock and a score. Reading a definition and then
   * assembling the word from its prefix, root and suffix is the one exercise
   * that makes you use the breakdown rather than just recognise it.
   */

  /* Only offer a word whose parts genuinely spell it. Anything else has no
   * fair answer, which is the whole reason the game guards this too. */
  function buildableWord(word) {
    const parts = splitOf(word).parts;
    if (parts.length < 2) return null;
    if (parts.some(p => !p.entry)) return null;
    const answer = parts.map(p => p.text);
    if (answer.join("") !== word) return null;
    if (answer.some(t => t.length < 2)) return null;
    return { parts, answer };
  }

  function makeBuildState(word) {
    const built = buildableWord(word);
    if (!built) return null;
    const decoys = [];
    built.parts.forEach(part => {
      const same = MORPHEMES[part.entry.kind].filter(m => m.id !== part.entry.id);
      sample(same, 2).forEach(m => {
        if (built.answer.indexOf(m.key) === -1 && decoys.indexOf(m.key) === -1) {
          decoys.push(m.key);
        }
      });
    });
    return {
      answer: built.answer,
      tiles: shuffle(built.answer.concat(decoys.slice(0, 4))),
      placed: [],
      usedIdx: []
    };
  }

  function buildHTML(word) {
    const s = state.session;
    if (!s.build || s.buildAt !== s.index) {
      s.build = makeBuildState(word);
      s.buildAt = s.index;
    }
    const rec = ALL_WORDS.get(word);
    return (
      '<div class="ask"><div class="prompt">Build the word that means</div>' +
      '<div class="bigDef">' + esc(rec ? rec.def : "") + "</div>" +
      '<p class="small muted">' + s.build.answer.length + " parts, starts with <b>" +
      esc(word[0].toUpperCase()) + "</b></p>" +
      '<div id="buildArea">' + buildAreaHTML() + "</div></div>" +
      '<div id="buildTray">' + buildTrayHTML() + "</div>" +
      '<button class="btn primary wide" id="checkBuild" style="margin-top:14px"' +
      (s.build.placed.length ? "" : " disabled") + ">Check</button>"
    );
  }

  function buildAreaHTML() {
    const b = state.session.build;
    return (
      '<div class="slotRow">' +
      (b.placed.length
        ? b.placed.map((t, i) =>
            '<button class="tile placed" data-remove="' + i + '">' + esc(t) + "</button>"
          ).join("")
        : '<span class="slotHint">tap the parts below, in order</span>') +
      "</div>"
    );
  }

  function buildTrayHTML() {
    const b = state.session.build;
    return (
      '<div class="tileTray">' +
      b.tiles.map((t, i) =>
        '<button class="tile" data-tile="' + i + '"' +
        (b.usedIdx.indexOf(i) !== -1 ? " disabled" : "") + ">" + esc(t) + "</button>"
      ).join("") +
      "</div>"
    );
  }

  function bindBuild(word) {
    const s = state.session;

    /* Only the tiles are redrawn on a tap. Re-rendering the whole session
     * would restart the question clock, which would make the timer a reward
     * for fiddling. */
    const repaint = () => {
      const area = document.getElementById("buildArea");
      const tray = document.getElementById("buildTray");
      const check = document.getElementById("checkBuild");
      if (!area || !tray || !check) return;
      area.innerHTML = buildAreaHTML();
      tray.innerHTML = buildTrayHTML();
      check.disabled = !s.build.placed.length;
      wire();
    };

    const reveal = timedOut => {
      if (s.answered) return;
      s.answered = true;
      const correct = !timedOut && s.build.placed.join("") === s.build.answer.join("");
      document.querySelectorAll("#buildTray .tile, #buildArea .tile").forEach(t => {
        t.disabled = true;
      });
      const check = document.getElementById("checkBuild");
      if (check) check.disabled = true;

      Ink.sound(correct ? "right" : "wrong");
      explain(feedbackHTML(correct, correct ? "Correct"
          : (timedOut ? "Out of time. It was " : "It was ") + word) +
        splitHTML(word, { showExamples: false, allowTeach: false }));

      nextButton(correct, word, { recall: true });
    };

    function wire() {
      view.querySelectorAll("#buildTray [data-tile]").forEach(btn => {
        btn.addEventListener("click", () => {
          if (s.answered) return;
          const i = parseInt(btn.dataset.tile, 10);
          if (s.build.usedIdx.indexOf(i) !== -1) return;
          /* tracked by index, so two tiles spelling the same thing are not
           * spent by one tap */
          s.build.usedIdx.push(i);
          s.build.placed.push(s.build.tiles[i]);
          Ink.sound("pencil");
          repaint();
        });
      });
      view.querySelectorAll("#buildArea [data-remove]").forEach(btn => {
        btn.addEventListener("click", () => {
          if (s.answered) return;
          const at = parseInt(btn.dataset.remove, 10);
          s.build.placed.splice(at, 1);
          s.build.usedIdx.splice(at, 1);
          repaint();
        });
      });
    }

    wire();
    const check = document.getElementById("checkBuild");
    if (check) check.addEventListener("click", () => reveal(false));
    s.onTimeout = () => reveal(true);
  }

  /* --- spelling --- */

  function spellHTML(word) {
    const rec = ALL_WORDS.get(word);
    const settings = Store.getSettings();
    return (
      '<div class="ask"><div class="prompt">Spell the word that means</div>' +
      '<div class="bigDef">' + esc(rec ? rec.def : "") + "</div>" +
      (settings.showHints ? '<p class="small muted">Starts with <b>' +
        esc(word[0].toUpperCase()) + "</b>, " + word.length + " letters</p>" : "") +
      "</div>" +
      '<input class="field" id="spellInput" type="text" autocapitalize="none" ' +
      'autocorrect="off" autocomplete="off" spellcheck="false" placeholder="your answer">' +
      '<button class="btn primary wide" id="checkBtn" style="margin-top:10px">Check</button>'
    );
  }

  function bindSpell(word) {
    const s = state.session;
    const input = document.getElementById("spellInput");
    const check = document.getElementById("checkBtn");

    const submit = timedOut => {
      if (s.answered) return;
      s.answered = true;
      const correct = !timedOut && input.value.trim().toLowerCase() === word;
      input.disabled = true;
      check.disabled = true;

      Ink.sound(correct ? "right" : "wrong");
      explain(feedbackHTML(correct, correct ? "Correct"
          : (timedOut ? "Out of time. It was " : "It was ") + word) +
        splitHTML(word, { showExamples: false }));

      nextButton(correct, word, { recall: true, hinted: Store.getSettings().showHints });
    };

    check.addEventListener("click", () => submit(false));
    input.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      /* or the same key press lands on Next, which has just taken the focus */
      e.preventDefault();
      submit(false);
    });
    s.onTimeout = () => submit(true);
    input.focus();
  }

  /* ---------- view: play ---------- */

  const Games = window.WordGames || null;
  if (Games) {
    Games.mount({
      esc, shuffle, sample, toast, stat, splitHTML, showWordDetail: w => visit(() => showWordDetail(w)), icon, Ink, scoreHTML, wordRow,
      memeHTML, distractors: Smart.distractors, activeWords, ALL_WORDS, Store, Splitter, MORPHEMES
    });
  }

  function renderPlay() {
    setTitle("Play");
    if (!Games) {
      view.innerHTML = '<div class="empty">' + icon("play", "bigIcon") +
        "Games are unavailable.</div>";
      return;
    }
    Games.render(view);
  }

  /* ---------- view: browse ---------- */

  function renderBrowse(_, view) {
    const words = activeWords();
    const sum = Store.summary(words);

    view.innerHTML =
      '<input class="field" id="browseSearch" type="search" autocapitalize="none" ' +
      'autocorrect="off" spellcheck="false" placeholder="Search ' + words.length.toLocaleString() + ' words…" value="' + esc(state.browseQuery || "") + '">' +
      '<div class="chips" style="margin:12px 0">' +
      ["all", "new", "shaky", "learning", "mastered"].map(f =>
        '<button class="chip" data-filter="' + f + '" aria-pressed="' +
        (state.browseFilter === f ? "true" : "false") + '">' + esc(f) +
        (f === "all" ? " (" + words.length + ")" : " (" + sum[f] + ")") + "</button>"
      ).join("") +
      "</div>" +
      '<div class="list" id="browseList"></div>';

    const search = document.getElementById("browseSearch");
    const list = document.getElementById("browseList");

    const draw = () => {
      const q = search.value.trim().toLowerCase();
      state.browseQuery = search.value;
      let items = words.filter(w => {
        if (state.browseFilter !== "all" && Store.level(w) !== state.browseFilter) return false;
        if (!q) return true;
        const rec = ALL_WORDS.get(w);
        return w.indexOf(q) === 0 || (rec && rec.def.toLowerCase().indexOf(q) !== -1);
      });
      const shown = items.slice(0, 120);
      if (!shown.length) {
        list.innerHTML = '<div class="empty">' + icon("search", "bigIcon") + "No words match.</div>";
        return;
      }
      list.innerHTML =
        shown.map(wordRow).join("") +
        (items.length > shown.length
          ? '<p class="small muted center">Showing 120 of ' + items.length + "</p>"
          : "");

    };

    search.addEventListener("input", draw);
    view.querySelectorAll(".chip").forEach(chip => {
      chip.addEventListener("click", () => {
        state.browseFilter = chip.dataset.filter;
        renderBrowse(null, view);
      });
    });
    draw();
  }

  function backButton() {
    return '<button class="backBtn" id="backBtn">' + icon("back", "bIcon") + "Back</button>";
  }
  function wireBack(fn) {
    document.getElementById("backBtn").addEventListener("click", fn || goBack);
  }

  /* How well the word would be remembered today, and when it will have faded
   * enough to be worth asking again. */
  function memoryHTML(word, e) {
    if (!e.seen) return '<p class="small muted center">You have not studied this one yet.</p>';
    const now = Math.round(100 * Store.recall(word));
    const days = Math.max(0, Math.ceil((e.due - Date.now()) / 86400000));
    return '<div class="card memory"><div class="spread"><span>Memory</span><b>' + now + '%</b></div><div class="progressbar"><i style="width:' + now +
      '%"></i></div><p class="small muted">' + e.right + " right, " + e.wrong + " wrong. " +
      (days ? "Next review in " + days + " day" + (days === 1 ? "" : "s") + "." : "Ready to review now.") + "</p></div>";
  }

  function showWordDetail(word) {
    setTitle("Word details");
    const e = Store.entry(word);
    view.innerHTML = backButton() +
      '<div class="card">' + splitHTML(word, { allowTeach: true }) + "</div>" +
      memoryHTML(word, e) +
      '<button class="btn wide" id="speakBtn" style="margin-top:12px">' +
      icon("speaker", "bIcon") + " Say it</button>";

    wireBack();
    document.getElementById("speakBtn").addEventListener("click", () => {
      if (!("speechSynthesis" in window)) return toast("Speech not supported here");
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(word));
    });
  }

  /* Tapping a coloured piece jumps to that morpheme's card. Delegated from
   * the view root so it covers splits rendered after the initial paint. */
  view.addEventListener("click", e => {
    const piece = e.target.closest(".piece[data-morpheme]");
    if (!piece || !piece.dataset.morpheme || piece.closest("[data-open]")) return;
    if (state.session) return; /* mid-quiz taps must not navigate away */
    const [kind, form] = piece.dataset.morpheme.split(":");
    visit(() => showMorphemeDetail(kind, form));
  });

  /* Any word shown anywhere can be opened. */
  view.addEventListener("click", e => {
    const link = e.target.closest("[data-open]");
    if (!link || (state.session && state.session.index < state.session.items.length)) return;
    visit(() => showWordDetail(link.dataset.open));
  });

  view.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches('[role="button"][data-open]')) e.target.click();
  });

  /* Teaching: confirm a reading, or open the alternatives and pick one. */
  view.addEventListener("click", e => {
    const btn = e.target.closest("[data-teach]");
    if (btn) {
      const host = btn.closest(".teach");
      const word = host.dataset.teachWord;
      if (btn.dataset.teach === "yes") {
        const current = splitOf(word);
        Learner.learnFromChoice(word, current.signature);
        host.innerHTML = '<span class="small ok">Noted, thanks.</span>';
        return;
      }
      const panel = document.createElement("div");
      panel.className = "altPanel";
      panel.innerHTML = alternativesHTML(word);
      host.parentNode.insertBefore(panel, host.nextSibling);
      btn.disabled = true;
      return;
    }

    /* only the split reading picker owns this; game answers are data-answer */
    const pick = e.target.closest("[data-pick]");
    if (!pick || state.view === "play") return;
    const word = pick.dataset.pickWord;
    const changed = Learner.learnFromChoice(word, pick.dataset.pick);
    toast(changed ? "Learned. Thanks!" : "Could not use that reading");
    forgetSplits();
    if (document.getElementById("splitInput")) renderSplit(word, document.getElementById("subview"));
    else here();
  });

  /* ---------- view: roots ---------- */

  function renderRoots(_, view) {
    const kind = state.rootFilter;
    const entries = MORPHEMES[kind];

    view.innerHTML =
      '<div class="chips" style="margin-bottom:12px">' +
      [["prefix", "Prefixes"], ["root", "Roots"], ["suffix", "Suffixes"]].map(([k, label]) =>
        '<button class="chip" data-kind="' + k + '" aria-pressed="' +
        (kind === k ? "true" : "false") + '">' + label + " (" + MORPHEMES[k].length + ")</button>"
      ).join("") +
      "</div>" +
      '<input class="field" id="rootSearch" type="search" autocapitalize="none" ' +
      'autocorrect="off" spellcheck="false" placeholder="Search meanings and spellings…">' +
      '<div class="list" id="rootList" style="margin-top:12px"></div>';

    const search = document.getElementById("rootSearch");
    const list = document.getElementById("rootList");

    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const items = entries.filter(e =>
        !q || e.variants.some(v => v.indexOf(q) === 0) || e.meaning.toLowerCase().indexOf(q) !== -1
      );
      if (!items.length) {
        list.innerHTML = '<div class="empty">' + icon("roots", "bigIcon") + "Nothing matches.</div>";
        return;
      }
      list.innerHTML = items.map(e =>
        '<button class="listItem" data-id="' + esc(e.id) + '"><span>' +
        '<span class="lw">' + esc(e.variants.join(", ")) + '</span>' +
        '<span class="ld">' + esc(e.meaning) + "</span></span>" +
        '<span class="small muted">' + esc(e.origin) + "</span></button>"
      ).join("");
      list.querySelectorAll(".listItem").forEach(btn => {
        btn.addEventListener("click", () => {
          const entry = entries.find(x => x.id === btn.dataset.id);
          visit(() => showMorphemeDetail(kind, entry.key));
        });
      });
    };

    search.addEventListener("input", draw);
    view.querySelectorAll(".chip").forEach(chip => {
      chip.addEventListener("click", () => {
        state.rootFilter = chip.dataset.kind;
        renderRoots(null, view);
      });
    });
    draw();
  }

  function showMorphemeDetail(kind, form) {
    const entry = (MORPHEMES[kind] || []).find(e => e.variants.indexOf(form) !== -1) ||
      ["prefix", "root", "suffix"].reduce((found, k) =>
        found || MORPHEMES[k].find(e => e.variants.indexOf(form) !== -1), null);

    if (!entry) {
      toast("No entry for that part");
      return;
    }

    setTitle("Word part");
    const inCorpus = wordsWithMorpheme(entry.id).slice(0, 24);

    view.innerHTML =
      backButton() +
      '<div class="card">' +
      '<div class="confidence">' + esc(entry.kind) + " · " +
      esc(ORIGIN_NAMES[entry.origin] || entry.origin) + "</div>" +
      '<div class="wordHead"><span class="word">' + esc(entry.variants.join(", ")) + "</span></div>" +
      '<p class="defRow"><span class="defLabel">Means:</span>' +
      '<span class="defText">' + esc(entry.meaning) + "</span></p>" +
      (entry.examples.length
        ? '<p class="defRow examples"><span class="defLabel">Examples:</span>' +
          '<span class="defText">' + entry.examples.map(e => esc(e)).join(", ") +
          "</span></p>"
        : "") +
      "</div>" +
      (inCorpus.length
        ? '<h3 class="sectionTitle">Words that use it (' + inCorpus.length + ')</h3>' +
          '<div class="list">' + inCorpus.map(wordRow).join("") + "</div>"
        : '<p class="small muted center">No study words use this part yet.</p>');

    wireBack();
  }

  /* ---------- view: settings ---------- */

  function renderSettings() {
    setTitle("Settings");
    const s = Store.getSettings();
    const stats = Store.getStats();

    view.innerHTML =
      '<h3 class="sectionTitle">Studying</h3><div class="card">' +
      '<div class="settingRow"><div><div class="sname">Words per session</div>' +
      '<div class="sdesc">How many questions a study run holds</div></div>' +
      '<select class="field" id="sessionLength" style="width:auto">' +
      [10, 15, 20, 30, 50].map(n =>
        '<option value="' + n + '"' + (s.sessionLength === n ? " selected" : "") + ">" + n + "</option>"
      ).join("") +
      "</select></div>" +
      '<div class="settingRow"><div><div class="sname">Daily goal</div>' +
      '<div class="sdesc">Answers that count as a full day</div></div>' +
      '<select class="field" id="dailyGoal" style="width:auto">' + [10, 20, 40, 60].map(n =>
        '<option value="' + n + '"' + (s.dailyGoal === n ? " selected" : "") + ">" + n + "</option>").join("") + "</select></div>" +
      settingSwitch("showHints", "Show part hints", "Reveal prefix and root clues before you answer", s.showHints) +
      '<div class="settingRow"><div><div class="sname">Auto-advance</div>' +
      '<div class="sdesc">Move on by itself after a correct answer</div></div>' +
      '<select class="field" id="autoAdvanceMs" style="width:auto">' +
      [[0, "Off"], [3000, "After 3s"], [5000, "After 5s"], [8000, "After 8s"]].map(
        ([v, label]) =>
          '<option value="' + v + '"' +
          ((s.autoAdvanceMs || 0) === v ? " selected" : "") + ">" + label + "</option>"
      ).join("") +
      "</select></div>" +
      '<div class="settingRow"><div><div class="sname">Time per question</div>' +
      '<div class="sdesc">The SSAT verbal section allows 30 seconds</div></div>' +
      '<select class="field" id="questionSeconds" style="width:auto">' +
      [[0, "Off"], [20, "20s"], [30, "30s (SSAT)"], [45, "45s"]]
        .map(([v, label]) =>
          '<option value="' + v + '"' +
          ((s.questionSeconds || 0) === v ? " selected" : "") + ">" + label + "</option>"
        ).join("") +
      "</select></div>" +
      settingSwitch("speakWords", "Speak words aloud", "Read each word using the device voice", s.speakWords) +
      settingSwitch("sounds", "Sounds", "Pencil, pen and scissors. Quiet, and they mix with your music.", s.sounds !== false) +
      settingSwitch("memes", "Memes", "Something reacts to every answer. Turn it off for quiet study.", s.memes !== false) +
      "</div>" +

      '<h3 class="sectionTitle">Appearance</h3><div class="card">' +
      '<div class="settingRow"><div><div class="sname">Theme</div>' +
      '<div class="sdesc">White paper, or a chalkboard at night</div></div>' +
      '<select class="field" id="theme" style="width:auto">' +
      [["system", "Match phone"], ["light", "Paper"], ["dark", "Chalkboard"]].map(([v, label]) =>
        '<option value="' + v + '"' + (s.theme === v ? " selected" : "") + ">" + label + "</option>"
      ).join("") +
      "</select></div></div>" +

      (Memes ? memeSectionHTML() : "") +

      (Learner ? learningSectionHTML() : "") +

      '<h3 class="sectionTitle">Progress</h3><div class="card">' +
      '<div class="levels">' + (sum => [["mastered", "good"], ["learning", "warn"], ["shaky", "bad"]].map(([k, c]) =>
        '<div><b style="color:var(--' + c + ')">' + sum[k].toLocaleString() + "</b><span>" + k + "</span></div>").join(""))(Store.summary(STUDY_LIST.words)) + "</div>" +
      '<div class="statGrid">' +
      stat(stats.studied || 0, "answers given") +
      stat(stats.studied ? Math.round((stats.correct / stats.studied) * 100) + "%" : "—", "accuracy") +
      "</div>" +
      '<button class="btn bad wide" id="resetBtn" style="margin-top:12px">Reset all progress</button>' +
      "</div>" +

      (location.protocol === "wordsplit:" ? "" : /* already installed */
      '<h3 class="sectionTitle">Add to Home Screen</h3><div class="card small muted">' +
      "<p style=\"margin-top:0\">In Safari, tap the <b>Share</b> button, then " +
      "<b>Add to Home Screen</b>. WordSplit then opens full screen and works " +
      "with no connection. All " + ALL_WORDS.size + " words and " +
      (MORPHEMES.prefix.length + MORPHEMES.root.length + MORPHEMES.suffix.length) +
      " word parts are stored on the device.</p></div>") +
      '<p class="small muted center">Synonyms, opposites and extra definitions from ' +
      '<a href="https://wordnet.princeton.edu/">WordNet</a>, \u00a9 Princeton University. ' +
      '<a href="licenses/WORDNET.txt">Licence</a>.</p>';

    document.getElementById("autoAdvanceMs").addEventListener("change", e => {
      Store.setSetting("autoAdvanceMs", parseInt(e.target.value, 10));
    });

    document.getElementById("questionSeconds").addEventListener("change", e => {
      Store.setSetting("questionSeconds", parseInt(e.target.value, 10));
    });

    ["showHints", "speakWords", "sounds", "memes", "builtinMemes"].forEach(key => {
      document.getElementById(key).addEventListener("change", e => {
        Store.setSetting(key, e.target.checked);
      });
    });

    document.getElementById("dailyGoal").addEventListener("change", e => {
      Store.setSetting("dailyGoal", parseInt(e.target.value, 10));
    });

    document.getElementById("sessionLength").addEventListener("change", e => {
      Store.setSetting("sessionLength", parseInt(e.target.value, 10));
    });

    document.getElementById("theme").addEventListener("change", e => {
      Store.setSetting("theme", e.target.value);
      applyTheme();
    });

    if (Learner) {
      document.getElementById("adaptiveSplit").addEventListener("change", e => {
        Store.setSetting("adaptiveSplit", e.target.checked);
        Learner.setEnabled(e.target.checked);
        forgetSplits();
        toast(e.target.checked ? "Adaptive splitting on" : "Using the plain rules");
      });
      document.getElementById("resetLearnBtn").addEventListener("click", () => {
        if (!window.confirm("Forget the corrections made on this device? The " +
          "model the app shipped with is kept.")) return;
        Learner.reset();
        forgetSplits();
        renderSettings();
        toast("Corrections forgotten");
      });
    }

    document.getElementById("resetBtn").addEventListener("click", () => {
      if (!window.confirm("Erase every word's progress and streak? This cannot be undone.")) return;
      Store.resetProgress();
      updateStreakChip();
      renderSettings();
      toast("Progress reset");
    });

    if (Memes) wireMemeSection();
  }

  /* ---------- your memes ---------- */

  function memeSectionHTML() {
    const mine = Memes.Library.list();
    return (
      '<h3 class="sectionTitle">Your memes</h3><div class="card">' +
      '<p class="small muted" style="margin-top:0">Add the memes you actually ' +
      "find funny and they show up when you answer. They are stored on this " +
      "device, work offline, and are never uploaded anywhere.</p>" +

      '<div class="memeAdd">' +
      '<label class="btn wide" for="memeFile">' + icon("image", "bIcon") +
      " Choose images</label>" +
      '<input type="file" id="memeFile" accept="image/*" multiple hidden>' +
      '<div class="memeUrlRow">' +
      '<input class="field" id="memeUrl" type="url" inputmode="url" ' +
      'autocapitalize="none" autocorrect="off" spellcheck="false" ' +
      'placeholder="…or paste an image URL">' +
      '<button class="btn" id="memeUrlAdd">Add</button>' +
      "</div></div>" +

      settingSwitch(
        "builtinMemes",
        "Include the built-in ones",
        Memes.Library.builtinCount + " photos that came with the app",
        Store.getSettings().builtinMemes !== false
      ) +

      (mine.length
        ? '<div class="memeList">' + mine.map(m =>
            '<div class="memeItem" data-id="' + m.id + '">' +
            '<img src="' + esc(m.url) + '" alt="">' +
            '<div class="memeItemBody">' +
            '<input class="field memeCapInput" value="' + esc(m.caption) +
            '" placeholder="Caption (optional)" maxlength="80">' +
            '<div class="memeItemRow">' +
            '<select class="field memeMood">' +
            [["any", "Either"], ["right", "Right"], ["wrong", "Wrong"]]
              .map(([v, label]) => '<option value="' + v + '"' +
                (m.mood === v ? " selected" : "") + ">" + label + "</option>").join("") +
            "</select>" +
            '<button class="btn bad memeDel" aria-label="Remove">' +
            icon("x", "bIcon") + "</button>" +
            "</div></div></div>"
          ).join("") + "</div>" +
          '<button class="btn bad wide" id="memeClear" style="margin-top:12px">' +
          "Remove all " + mine.length + " memes</button>"
        : '<p class="small muted memeEmpty">Nothing added yet.</p>') +

      '<details class="credits"><summary>Photo credits</summary>' +
      '<p class="small muted">All from Wikimedia Commons under open licences. The app ' +
      "crops them and adds the captions; each captioned version is shared under the " +
      "same licence as its photo.</p>" +
      '<ul class="creditList">' +
      Memes.Library.credits().map(c =>
        '<li><a href="' + esc(c.source) + '" target="_blank" rel="noopener">' +
        esc(c.title) + "</a> by " + esc(c.artist) +
        ' <a class="lic" href="' + esc(c.licenseUrl) + '" target="_blank" rel="noopener">' + esc(c.license) + "</a></li>"
      ).join("") + "</ul></details>" +
      "</div>"
    );
  }

  function wireMemeSection() {
    const redraw = () => renderSettings();

    const file = document.getElementById("memeFile");
    if (file) {
      file.addEventListener("change", () => {
        const chosen = [...file.files];
        if (!chosen.length) return;
        Promise.all(chosen.map(f =>
          Memes.Library.fromFile(f).then(() => null).catch(err => f.name + ": " + err.message)
        )).then(errs => {
          const failed = errs.filter(Boolean);
          toast(failed.length ? failed[0] : "Added " + chosen.length +
            (chosen.length === 1 ? " meme" : " memes"));
          redraw();
        });
      });
    }

    const urlBtn = document.getElementById("memeUrlAdd");
    if (urlBtn) {
      urlBtn.addEventListener("click", () => {
        const field = document.getElementById("memeUrl");
        const url = field.value.trim();
        if (!url) return;
        urlBtn.disabled = true;
        urlBtn.textContent = "…";
        Memes.Library.fromURL(url)
          .then(() => { toast("Added"); redraw(); })
          .catch(err => {
            urlBtn.disabled = false;
            urlBtn.textContent = "Add";
            toast(err.message);
          });
      });
    }

    view.querySelectorAll(".memeItem").forEach(item => {
      const id = parseInt(item.dataset.id, 10);
      item.querySelector(".memeMood").addEventListener("change", e => {
        Memes.Library.update(id, { mood: e.target.value });
      });
      item.querySelector(".memeCapInput").addEventListener("change", e => {
        Memes.Library.update(id, { caption: e.target.value.trim() });
      });
      item.querySelector(".memeDel").addEventListener("click", () => {
        Memes.Library.remove(id).then(redraw);
      });
    });

    const clearBtn = document.getElementById("memeClear");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (!window.confirm("Remove every meme you have added?")) return;
        Memes.Library.clear().then(() => { toast("Memes removed"); redraw(); });
      });
    }
  }

  /* What the splitter has learned, shown rather than hidden: the morphemes it
   * currently trusts most and least, and how much of that came from here. */
  function learningSectionHTML() {
    const s = Store.getSettings();
    const info = Learner.stats();
    const tw = Learner.topWeights(4);
    const row = r =>
      '<li><b>' + esc(r.key) + "</b> <span class=\"muted\">" + esc(r.kind) + " · " +
      esc(r.meaning) + "</span></li>";

    return (
      '<h3 class="sectionTitle">Word splitting</h3><div class="card">' +
      settingSwitch(
        "adaptiveSplit",
        "Learn from corrections",
        "Let the splitter improve as you correct it",
        s.adaptiveSplit !== false
      ) +
      '<div class="statGrid" style="margin-top:12px">' +
      stat(info.corrections, "corrections made") +
      stat(info.learnedHere, "weights changed here") +
      "</div>" +
      '<p class="small muted" style="margin-top:12px">The app ships with ' +
      info.shipped + " weights already trained on its verified splits. Every " +
      "correction you make in the Split view adjusts the word part itself, so " +
      "related words shift too.</p>" +
      (tw.top.length
        ? '<p class="small" style="margin-bottom:4px"><b>Trusts most</b></p>' +
          '<ul class="weightList">' + tw.top.map(row).join("") + "</ul>" +
          '<p class="small" style="margin:10px 0 4px"><b>Trusts least</b></p>' +
          '<ul class="weightList">' + tw.bottom.map(row).join("") + "</ul>"
        : "") +
      '<button class="btn wide" id="resetLearnBtn" style="margin-top:12px">' +
      "Forget my corrections</button></div>"
    );
  }

  function settingSwitch(id, name, desc, checked) {
    return (
      '<div class="settingRow"><div><div class="sname">' + esc(name) + "</div>" +
      '<div class="sdesc">' + esc(desc) + "</div></div>" +
      '<label class="switch"><input type="checkbox" id="' + esc(id) + '"' +
      (checked ? " checked" : "") + '><span class="yes"></span><span class="no"></span></label></div>'
    );
  }

  /* ---------- chrome ---------- */

  const night = window.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const theme = Store.getSettings().theme;
    const dark = theme === "dark" || (theme !== "light" && night.matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.querySelector('meta[name="theme-color"]').content = dark ? "#1d302a" : "#fbfcfa";
  }
  night.addEventListener("change", applyTheme);

  function updateStreakChip() {
    const stats = Store.getStats();
    if (stats.streak > 0) {
      streakChip.hidden = false;
      streakChip.innerHTML = Ink.star(stats.streak) + '<span>day' + (stats.streak === 1 ? "" : "s") + " running</span>";
    } else {
      streakChip.hidden = true;
    }
  }

  const VIEWS = {
    today: renderToday,
    study: renderStudy,
    play: renderPlay,
    explore: renderExplore,
    settings: renderSettings
  };

  /* Where Back leads. Opening a word from a word from a quiz result has to
   * unwind the same way, to the same place on the page. */
  let here = () => VIEWS[state.view]();
  let trail = [];
  function visit(fn) {
    trail.push([here, window.scrollY]);
    here = fn;
    fn();
    window.scrollTo(0, 0);
    Ink.turn(view);
  }
  function goBack() {
    const [fn, y] = trail.pop() || [() => VIEWS[state.view](), 0];
    here = fn;
    fn();
    window.scrollTo(0, y);
  }

  /* keep: arriving to start something, so do not tear down the session */
  function go(name, sub, keep) {
    state.view = name;
    if (sub) state.sub = sub;
    if (!keep) {
      stopQuestionTimer();
      state.session = null;
    }
    /* a running game clock would otherwise keep ticking into the next view */
    if (name !== "play" && Games) Games.stop();
    Test.stop();
    trail = [];
    here = () => VIEWS[name]();
    tabbar.querySelectorAll(".tab").forEach(tab => {
      if (tab.dataset.view === name) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    window.scrollTo(0, 0);
    here();
    Ink.turn(view);
  }

  Test.mount({
    esc, Store, SSAT, go, Ink, scoreHTML, backButton, wireBack,
    setTitle,
    questionHTML: testQuestionHTML,
    explain: explainQuestion,
    show: fn => { here = fn; fn(); updateStreakChip(); }
  });

  tabbar.addEventListener("click", e => {
    const tab = e.target.closest(".tab");
    if (tab) go(tab.dataset.view);
  });

  applyTheme();
  updateStreakChip();
  if (Learner) Learner.setEnabled(Store.getSettings().adaptiveSplit !== false);
  /* Loads in the background: answers given before it lands fall back to the
   * drawn reactions rather than waiting on a database. */
  if (Memes) Memes.Library.load();
  go("today");

  if ("serviceWorker" in navigator) {
    /* Whether a worker was already driving this page when it loaded. On a
     * first-ever visit there is nothing to replace, so taking control is not
     * an update and must not trigger a reload. */
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").then(reg => {
        /* Ask on every launch. The browser makes its own update check, but it
         * is tied to navigation, and an app opened from the Home Screen may go
         * a long time without one — which is exactly the case where a shipped
         * change looks like it never arrived. */
        if (reg && reg.update) reg.update().catch(() => {});
      }).catch(() => {
        /* offline caching is best-effort */
      });
    });

    /* The cache is deliberately cache-first, which means a visit that arrives
     * after an update still renders the *previous* build: by the time the new
     * worker has installed and claimed the page, the old HTML and scripts are
     * already on screen. Left alone the update only appears on some later
     * launch — and an app opened from the Home Screen may not fully relaunch
     * for weeks, which is how a shipped feature can look like it never
     * arrived. Reload once, as soon as the new worker takes over. */
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
})();
