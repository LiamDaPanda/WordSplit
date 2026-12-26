/* WordSplit — the practice test.
 *
 * The SSAT Upper Level verbal section as it is given: 30 synonyms, then 30
 * analogies, 30 minutes on one clock, five choices, move around freely. A right
 * answer is worth a point, a blank nothing, a wrong one costs a quarter.
 *
 * The clock is a finishing time, not a countdown, and the test is saved after
 * every tap. Locking the phone does not stop it and closing the app does not
 * lose it, which is as close to the real thing as a phone can get.
 */
(function () {
  const KEY = "wordsplit.test.v1";
  const SIZES = {
    full: { name: "Full section", each: 30, minutes: 30 },
    half: { name: "Half", each: 15, minutes: 15 },
    quick: { name: "Quick check", each: 5, minutes: 5 }
  };
  let ctx = null;
  let test = null;
  let ticker = null;
  let host = null;

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(test)); } catch (e) { /* still runs */ } };

  function mount(given) {
    ctx = given;
    test = load();
  }
  const running = () => !!test;
  function stop() {
    clearInterval(ticker);
    ticker = null;
  }

  function score(qs, answers) {
    const out = { right: 0, wrong: 0, blank: 0, synonym: [0, 0], analogy: [0, 0] };
    qs.forEach((q, i) => {
      const a = answers[i];
      const ok = a !== null && q.options[a].right;
      out[a === null ? "blank" : ok ? "right" : "wrong"] += 1;
      out[q.type][1] += 1;
      if (ok) out[q.type][0] += 1;
    });
    out.raw = out.right - out.wrong / 4;
    return out;
  }

  const nice = n => String(n).replace("-", "\u2212");

  /* ---------- before ---------- */

  function open(view) {
    host = view;
    ctx.setTitle("Practice test");
    const past = ctx.Store.getTests().slice(-6);
    view.innerHTML =
      ctx.backButton() +
      '<div class="rules"><p>Synonyms first, then analogies. Skip anything and come back to it. ' +
      "When the clock runs out, the test ends.</p>" +
      '<div class="scoreRules"><span><b>+1</b> right</span><span><b>0</b> blank</span><span><b>−¼</b> wrong</span></div>' +
      '<p class="small muted" style="margin-bottom:0">Cross out even one choice and guessing is worth it.</p></div>' +
      Object.keys(SIZES).map(k => {
        const z = SIZES[k];
        return '<button class="rowBtn" data-size="' + k + '"><span><span class="mName">' + z.name + '</span><span class="mDesc">' +
          z.each * 2 + " questions, " + z.minutes + " minutes</span></span></button>";
      }).join("") +
      (past.length ? '<h3 class="sectionTitle">Your tests</h3><div class="card">' + past.slice().reverse().map(t =>
        '<div class="pastTest"><span>' + new Date(t.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
        ' <span class="muted">' + t.of + ' questions</span></span><span class="bar"><i style="width:' +
        Math.max(0, 100 * t.raw / t.of) + '%"></i></span><b>' + nice(t.raw) + "</b></div>").join("") + "</div>" : "");
    ctx.wireBack(() => ctx.go("study"));
    view.querySelectorAll("[data-size]").forEach(b => b.addEventListener("click", () => begin(b.dataset.size)));
  }

  function begin(size) {
    const z = SIZES[size];
    const qs = ctx.SSAT.synonyms(z.each).concat(ctx.SSAT.analogies(z.each));
    test = {
      size, qs, at: 0, answers: qs.map(() => null), flags: qs.map(() => false),
      started: Date.now(), ends: Date.now() + z.minutes * 60000
    };
    save();
    render(host);
  }

  /* ---------- during ---------- */

  const clock = ms => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  function render(view) {
    host = view;
    if (Date.now() >= test.ends) return finish(true);
    ctx.setTitle("Practice test");
    const q = test.qs[test.at];
    const n = test.qs.length;
    view.innerHTML =
      '<div class="testTop"><span class="testClock" id="testClock"></span>' +
      '<button class="pill" id="testGrid">' + (test.at + 1) + " of " + n + "</button>" +
      '<button class="pill" id="testEnd">Finish</button></div>' +
      '<div class="answers">' + test.answers.map((a, i) => '<i class="' + (i === test.at ? "at" : a !== null ? "right" : "") + '"></i>').join("") + "</div>" +
      ctx.questionHTML(q) +
      '<div class="testNav"><button class="btn" id="testBack"' + (test.at ? "" : " disabled") + ">Back</button>" +
      '<button class="btn" id="testFlag" aria-pressed="' + test.flags[test.at] + '">' + (test.flags[test.at] ? "Marked" : "Mark") + "</button>" +
      '<button class="btn primary" id="testNext">' + (test.at + 1 === n ? "Review" : test.answers[test.at] === null ? "Skip" : "Next") + "</button></div>";
    window.scrollTo(0, 0);

    const choices = view.querySelectorAll(".choice");
    const paint = () => choices.forEach((b, i) => b.classList.toggle("picked", test.answers[test.at] === i));
    paint();
    choices.forEach((b, i) => b.addEventListener("click", () => {
      /* tapping the chosen answer again takes it back: a blank is a choice */
      test.answers[test.at] = test.answers[test.at] === i ? null : i;
      save();
      paint();
      ctx.Ink.sound("pencil");
      if (test.at + 1 < n) document.getElementById("testNext").textContent = test.answers[test.at] === null ? "Skip" : "Next";
    }));
    const move = to => { test.at = to; save(); ctx.Ink.sound("page"); render(view); ctx.Ink.turn(view); };
    document.getElementById("testBack").addEventListener("click", () => move(test.at - 1));
    document.getElementById("testNext").addEventListener("click", () => (test.at + 1 === n ? grid(view) : move(test.at + 1)));
    document.getElementById("testFlag").addEventListener("click", () => { test.flags[test.at] = !test.flags[test.at]; save(); render(view); });
    document.getElementById("testGrid").addEventListener("click", () => grid(view));
    document.getElementById("testEnd").addEventListener("click", () => grid(view));
    tick();
  }

  function tick() {
    stop();
    const paint = () => {
      const el = document.getElementById("testClock");
      if (!el || !test) return stop();
      const left = test.ends - Date.now();
      el.textContent = clock(left);
      el.classList.toggle("low", left < 60000);
      if (left <= 0) finish(true);
    };
    paint();
    if (test) ticker = setInterval(paint, 250);
  }

  function grid(view) {
    const blank = test.answers.filter(a => a === null).length;
    view.innerHTML =
      '<div class="testTop"><span class="testClock" id="testClock"></span></div>' +
      ["synonym", "analogy"].map(type =>
        '<h3 class="sectionTitle">' + (type === "synonym" ? "Synonyms" : "Analogies") + '</h3><div class="testGrid">' +
        test.qs.map((q, i) => q.type !== type ? "" :
          '<button data-q="' + i + '" class="' + (test.answers[i] !== null ? "done" : "") + (test.flags[i] ? " flagged" : "") +
          '" aria-label="Question ' + (i + 1) + (test.answers[i] !== null ? ", answered" : ", blank") + (test.flags[i] ? ", marked" : "") + '">' +
          (i + 1) + "</button>").join("") + "</div>").join("") +
      '<p class="muted center">' + (blank ? blank + " left blank" : "Every question answered") + "</p>" +
      '<button class="btn primary wide" id="testDone">Finish and score</button>' +
      '<button class="btn wide" id="testResume" style="margin-top:10px">Back to the question</button>';
    window.scrollTo(0, 0);
    view.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => { test.at = Number(b.dataset.q); save(); render(view); }));
    document.getElementById("testDone").addEventListener("click", () => finish(false));
    document.getElementById("testResume").addEventListener("click", () => render(view));
    tick();
  }

  /* ---------- after ---------- */

  function finish(ranOut) {
    stop();
    const t = test;
    const r = score(t.qs, t.answers);
    test = null;
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing to clear */ }
    ctx.Store.recordTest({ at: Date.now(), size: t.size, of: t.qs.length, raw: r.raw, right: r.right, wrong: r.wrong, blank: r.blank });
    t.qs.forEach((q, i) => {
      const a = t.answers[i];
      if (a === null) return;
      if (q.word) ctx.Store.record(q.word, q.options[a].right, { options: 5, mixup: q.options[a].right ? null : q.options[a].word });
      else ctx.Store.touch(q.options[a].right);
    });

    const took = clock(Date.now() - t.started);
    ctx.show(() => results(t, r, ranOut, took));
  }

  function results(t, r, ranOut, took) {
    ctx.setTitle("Your score");
    const missed = t.qs.map((q, i) => [q, t.answers[i], i]).filter(([q, a]) => a === null || !q.options[a].right);
    const lost = r.wrong / 4;
    host.innerHTML =
      '<div class="result">' + ctx.scoreHTML(nice(r.raw), t.qs.length) +
      '<p>raw score' + (ranOut ? ", when time ran out" : " in " + took) + "</p>" +
      '<div class="scoreRules"><span><b>' + r.right + "</b> right</span><span><b>" + r.blank + "</b> blank</span><span><b>" + r.wrong + "</b> wrong</span></div></div>" +
      '<div class="statGrid"><div class="stat"><span class="sv">' + r.synonym.join("/") + '</span><span class="sl">synonyms</span></div>' +
      '<div class="stat"><span class="sv">' + r.analogy.join("/") + '</span><span class="sl">analogies</span></div></div>' +
      (lost ? '<p class="small muted">Wrong answers cost you ' + lost + " point" + (lost === 1 ? "" : "s") +
        ". The real test turns the raw score into a scaled one that depends on that day's form, so this app does not guess it.</p>" : "") +
      (missed.length ? '<h3 class="sectionTitle">Go over these</h3>' + missed.map(([q, a, i]) =>
        '<details class="card missed"><summary><span class="missNo">' + (i + 1) + "</span><b>" +
        ctx.esc(q.type === "synonym" ? q.word : q.prompt + "…") + '</b><span class="small muted">' + (a === null ? "blank" : "you said " + ctx.esc(q.options[a].text)) +
        '</span><span class="small okText">' + ctx.esc(q.options.find(o => o.right).text) + "</span></summary>" + ctx.explain(q) + "</details>").join("") : "") +
      '<button class="btn primary wide" id="testAgain" style="margin-top:14px">Done</button>';
    window.scrollTo(0, 0);
    document.getElementById("testAgain").addEventListener("click", () => ctx.go("today"));
  }

  window.WordTest = { mount, open, render, running, stop, score, nice };
})();
