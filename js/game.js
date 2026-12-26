/* WordSplit — Play.
 *
 * Three games over the same word data the study modes use. They are scored and
 * timed rather than scheduled: the point is a reason to go fast and come back,
 * not another spaced-repetition queue. Answers still count toward progress, so
 * playing is real study.
 *
 * Rush     60 seconds, rapid questions, a combo multiplier for a clean run.
 * Build    assemble the word from prefix / root / suffix tiles.
 * Survival three lives, no clock, questions widen as you climb.
 *
 * app.js hands in everything shared through mount(); this file owns its own
 * state and is responsible for clearing its timer when the view goes away.
 */
(function () {
  const GAMES = [
    {
      id: "rush",
      name: "Word Rush",
      desc: "60 seconds. A run of right answers multiplies your score.",
      art: '<i class="face"><i class="hand"></i></i>'
    },
    {
      id: "build",
      name: "Build It",
      desc: "Ten words in bits. Put them back together.",
      art: '<span class="t-prefix">in</span><span class="t-root">cred</span><span class="t-suffix">ible</span>'
    },
    {
      id: "survival",
      name: "Survival",
      desc: "Three erasers. Every mistake costs one, and the choices keep growing.",
      art: "<i></i><i></i><i></i>"
    }
  ];

  const ROUND_SECONDS = 60;
  const BUILD_ROUNDS = 10;
  const COMBO_CAP = 5;
  const WRONG_PENALTY_MS = 3000;

  let ctx = null;
  let state = null;
  let ticker = null;

  function mount(context) {
    ctx = context;
  }

  /* Any navigation away must kill the clock, or a finished game keeps
   * counting down in the background and fires into the next view. */
  function stop() {
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    state = null;
  }

  function render(view) {
    if (!state) return renderMenu(view);
    if (state.over) return renderOver(view);
    return renderRound(view);
  }

  /* ---------- menu ---------- */

  function renderMenu(view) {
    const esc = ctx.esc;
    const scores = ctx.Store.getGameStats();

    view.innerHTML =
      '<p class="muted" style="margin-top:0">The same words, as a game. ' +
      "Everything you answer still counts toward your progress.</p>" +
      GAMES.map(g => {
        const s = scores[g.id] || { best: 0, played: 0 };
        return (
          '<button class="gameCard ' + g.id + '" data-game="' + g.id + '">' +
          '<span class="gameArt" aria-hidden="true">' + g.art + "</span>" +
          '<span class="mName">' + esc(g.name) + "</span>" +
          '<span class="mDesc">' + esc(g.desc) + "</span>" +
          '<span class="penNote">' + (s.played ? "best: " + s.best : "not played yet") + "</span></button>"
        );
      }).join("");

    view.querySelectorAll("[data-game]").forEach(btn => {
      btn.addEventListener("click", () => start(btn.dataset.game, view));
    });
  }

  /* ---------- shared question generation ---------- */

  function pickWord(pool, needParts) {
    for (let tries = 0; tries < 40; tries++) {
      const w = pool[Math.floor(Math.random() * pool.length)];
      if (!needParts) return w;
      const parts = ctx.Splitter.split(w).parts.filter(p => p.entry);
      if (parts.length >= 2) return w;
    }
    return null;
  }

  /* Rush and Survival alternate between the two multiple-choice directions so
   * the same card never feels like the last one. */
  function makeQuestion(pool, choiceCount) {
    const word = pickWord(pool);
    const rec = ctx.ALL_WORDS.get(word);
    if (!rec) return null;
    const wrong = ctx.distractors(word, choiceCount - 1);
    const options = ctx.shuffle([word].concat(wrong));
    return {
      kind: Math.random() < 0.5 ? "meaning" : "word",
      word,
      rec,
      options
    };
  }

  /* A build puzzle is only fair if the tiles genuinely spell the word: every
   * piece has to be a real morpheme, they must join back to the word exactly,
   * and a one-letter tile is a guess rather than a decision. */
  function buildable(word) {
    const parts = ctx.Splitter.split(word).parts;
    if (parts.length < 2) return null;
    if (parts.some(p => !p.entry)) return null;
    const answer = parts.map(p => p.text);
    if (answer.join("") !== word) return null;
    if (answer.some(t => t.length < 2)) return null;
    return { parts, answer };
  }

  function makeBuild(pool) {
    let word = null;
    let built = null;
    for (let tries = 0; tries < 60 && !built; tries++) {
      word = pool[Math.floor(Math.random() * pool.length)];
      built = buildable(word);
    }
    if (!built) return null;
    const parts = built.parts;
    const answer = built.answer;
    const decoys = [];
    parts.forEach(p => {
      const same = ctx.MORPHEMES[p.entry.kind].filter(m => m.id !== p.entry.id);
      ctx.sample(same, 2).forEach(m => {
        if (answer.indexOf(m.key) === -1 && decoys.indexOf(m.key) === -1) {
          decoys.push(m.key);
        }
      });
    });

    return {
      word,
      rec: ctx.ALL_WORDS.get(word),
      answer,
      parts,
      tiles: ctx.shuffle(answer.concat(decoys.slice(0, 4)))
    };
  }

  /* ---------- game lifecycle ---------- */

  function start(id, view) {
    stop();
    const pool = ctx.activeWords();
    if (pool.length < 6) {
      ctx.toast("Turn on a word list first");
      return renderMenu(view);
    }

    state = {
      id,
      pool,
      view,
      score: 0,
      combo: 0,
      bestCombo: 0,
      right: 0,
      wrong: 0,
      round: 0,
      lives: id === "survival" ? 3 : 0,
      level: 1,
      missed: [],
      marks: [],
      answered: false,
      endsAt: id === "rush" ? Date.now() + ROUND_SECONDS * 1000 : 0,
      over: false
    };
    nextQuestion();

    if (id === "rush") {
      ticker = setInterval(() => {
        if (!state || state.over) return;
        if (Date.now() >= state.endsAt) return finish();
        const ring = document.getElementById("timeRing");
        const label = document.getElementById("timeLeft");
        const left = Math.max(0, state.endsAt - Date.now());
        const pct = (100 * left) / (ROUND_SECONDS * 1000);
        if (ring) {
          ring.style.setProperty("--left", pct);
          ring.classList.toggle("low", left <= 10000);
        }
        if (label) label.textContent = Math.ceil(left / 1000);
      }, 100);
    }
    render(view);
  }

  function nextQuestion() {
    state.answered = false;
    state.round += 1;
    if (state.id === "build") {
      state.q = makeBuild(state.pool);
      state.placed = [];
    } else {
      /* Survival widens the field as the streak climbs, so later questions
       * genuinely ask more than the first ones. */
      const choices = state.id === "survival" ? Math.min(3 + Math.floor(state.level / 4), 6) : 4;
      state.q = makeQuestion(state.pool, choices);
    }
    if (!state.q) finish();
  }

  function scoreCorrect() {
    state.right += 1;
    state.run = (state.run || 0) + 1;
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const mult = Math.min(state.combo, COMBO_CAP);
    state.score += 10 * mult;
    if (state.id === "survival") state.level += 1;
  }

  function scoreWrong(word) {
    state.wrong += 1;
    /* kept so the commentary can mourn the run this answer just ended */
    state.lastRun = state.run || 0;
    state.run = 0;
    state.everMissed = true;
    state.combo = 0;
    if (word && state.missed.indexOf(word) === -1) state.missed.push(word);
    if (state.id === "rush") state.endsAt -= WRONG_PENALTY_MS;
    if (state.id === "survival") {
      state.lives -= 1;
      if (state.lives <= 0) return true;
    }
    return false;
  }

  function finish() {
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    if (!state) return;
    state.over = true;
    const value =
      state.id === "survival" ? state.right :
      state.id === "build" ? state.score : state.score;
    state.record = ctx.Store.recordGame(state.id, value);
    render(state.view);
  }

  /* ---------- round rendering ---------- */

  /* Score on the left, and whatever measures this game's runway on the right:
   * a countdown ring, remaining lives, or the round counter. */
  function statusBar() {
    const pctLeft = state.id === "rush"
      ? (100 * Math.max(0, state.endsAt - Date.now())) / (ROUND_SECONDS * 1000)
      : 0;
    const secs = Math.ceil(Math.max(0, state.endsAt - Date.now()) / 1000);

    /* Rush shows a clock. The others show what is left as marks. */
    const gauge = state.id === "rush" ? ctx.Ink.clock("timeRing", "timeLeft", pctLeft, secs) : "";

    let sub;
    if (state.id === "survival") {
      /* Always three, with the spent ones worn away, so the row keeps its
       * width and a lost life reads as a change rather than a reflow. */
      sub = '<span class="erasers" role="img" aria-label="' + state.lives + ' lives left">' + [0, 1, 2].map(i =>
        '<i class="' + (i < state.lives ? "" : "spent") + '"></i>').join("") + "</span>";
    } else if (state.id === "build") {
      sub = '<span class="answers">' + Array.from({ length: BUILD_ROUNDS }, (_, i) =>
        '<i class="' + (state.marks[i] || (i === state.round - 1 ? "at" : "")) + '"></i>').join("") + "</span>";
    } else {
      sub = '<span class="sub">' + state.right + " right, " + state.wrong + " missed</span>";
    }

    const combo = state.combo > 1
      ? '<span class="combo">' + Math.min(state.combo, COMBO_CAP) + "\u00d7</span>"
      : "";

    return (
      '<div class="gameHead"><span class="score">' + (state.id === "survival" ? state.right : state.score) + "</span>" +
      combo + sub + gauge + "</div>"
    );
  }

  /* Redraws the header in place, without disturbing the answered question
   * underneath it. */
  function refreshStatus(view) {
    const head = view.querySelector(".gameHead");
    if (!head) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = statusBar();
    const fresh = wrap.firstChild;
    if (fresh) head.replaceWith(fresh);
  }

  function renderRound(view) {
    const esc = ctx.esc;
    const body = state.id === "build" ? buildHTML() : choiceHTML();
    view.innerHTML =
      statusBar() + body +
      '<button class="btn wide" id="quitGame" style="margin-top:14px">End game</button>';

    document.getElementById("quitGame").addEventListener("click", finish);
    if (state.id === "build") bindBuild();
    else bindChoice();
  }

  function choiceHTML() {
    const esc = ctx.esc;
    const q = state.q;
    if (q.kind === "meaning") {
      return (
        '<div class="ask"><div class="prompt">What does it mean?</div>' +
        ctx.Ink.bigWord(esc(q.word)) + "</div>" +
        '<div class="choices">' +
        q.options.map((w, i) => {
          const r = ctx.ALL_WORDS.get(w);
          return ctx.Ink.option(i, 'data-answer="' + esc(w) + '"', esc(r ? r.def : w));
        }).join("") +
        "</div>"
      );
    }
    return (
      '<div class="ask"><div class="prompt">Which word means this?</div>' +
      '<div class="bigDef">' + esc(q.rec.def) + "</div></div>" +
      '<div class="choices">' +
      q.options.map((w, i) => ctx.Ink.option(i, 'data-answer="' + esc(w) + '"', esc(w))).join("") +
      "</div>"
    );
  }

  function bindChoice() {
    const view = state.view;
    view.querySelectorAll(".choice").forEach(btn => {
      btn.addEventListener("click", () => {
        if (state.answered) return;
        state.answered = true;
        const correct = btn.dataset.answer === state.q.word;

        view.querySelectorAll(".choice").forEach(b => {
          b.disabled = true;
          if (b.dataset.answer === state.q.word) ctx.Ink.grade(b, true, b === btn);
          else if (b === btn) ctx.Ink.grade(b, false, true);
        });

        ctx.Store.record(state.q.word, correct, {
          options: view.querySelectorAll(".choice").length,
          mixup: correct ? null : btn.dataset.answer
        });
        let dead = false;
        if (correct) scoreCorrect();
        else dead = scoreWrong(state.q.word);

        flash(correct);
        /* The header carries lives and score, and the pause below is long
         * enough that leaving a spent heart lit would read as a bug. */
        refreshStatus(view);
        /* Rush stays quick — a short beat, then on. Survival pauses so the
         * word that cost a life can actually be read. */
        const pause = correct ? 420 : state.id === "rush" ? 900 : 1500;
        if (!correct) showMiss();
        setTimeout(() => {
          if (!state || state.over) return;
          if (dead) return finish();
          if (state.id === "rush" && Date.now() >= state.endsAt) return finish();
          nextQuestion();
          if (!state.over) render(view);
        }, pause);
      });
    });
  }

  function showMiss() {
    const esc = ctx.esc;
    const panel = document.createElement("div");
    panel.className = "missCard";
    panel.innerHTML =
      "<b>" + esc(state.q.word) + "</b>: " + esc(state.q.rec.def);
    const quit = document.getElementById("quitGame");
    if (quit) quit.parentNode.insertBefore(panel, quit);
  }

  function flash(ok) {
    const el = document.createElement("div");
    el.className = "flash " + (ok ? "ok" : "no");
    const meme = memeFor(ok);
    const img = meme && window.WordMemes
      ? window.WordMemes.Library.pick(ok, ctx.Store.getSettings().builtinMemes !== false)
      : null;
    if (img) {
      /* An image needs room, so the sticker becomes a card rather than a
       * line of text pinned over the question. */
      el.classList.add("withCard");
      el.innerHTML = ctx.memeHTML(meme, ok);
    } else if (meme) {
      el.classList.add("withFace");
      el.innerHTML = ctx.icon("face-" + meme.face, "flashFace") +
        "<span>" + ctx.esc(meme.line) + "</span>";
    } else {
      el.textContent = ok
        ? ["Nice", "Yes", "Got it", "Sharp"][Math.floor(Math.random() * 4)] +
          (state.combo > 2 ? " \u00d7" + Math.min(state.combo, COMBO_CAP) : "")
        : "Missed";
    }
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  /* null when the commentary is switched off, so every caller falls back to
   * the plain wording rather than rendering an empty sticker. */
  function memeFor(ok) {
    const Memes = window.WordMemes;
    if (!Memes || ctx.Store.getSettings().memes === false) return null;
    return Memes.answer(ok, ok ? state.run || 0 : state.lastRun || 0, !!state.everMissed);
  }

  function gameOverMeme(pct, isBest) {
    const Memes = window.WordMemes;
    if (!Memes || ctx.Store.getSettings().memes === false) return null;
    return Memes.gameOver(pct, !!isBest);
  }

  function memeChip(meme, ok) {
    if (!meme) return "";
    return ctx.memeHTML(meme, ok);
  }

  /* ---------- Build It ---------- */

  function buildHTML() {
    const esc = ctx.esc;
    const q = state.q;
    const placed = state.placed;

    return (
      '<div class="ask"><div class="prompt">Build the word that means</div>' +
      '<div class="bigDef">' + esc(q.rec ? q.rec.def : "") + "</div>" +
      '<p class="small muted">' + q.answer.length + " parts, starts with <b>" +
      esc(q.word[0].toUpperCase()) + "</b></p>" +
      '<div class="slotRow">' +
      (placed.length
        ? placed.map((t, i) =>
            '<button class="tile placed" data-remove="' + i + '">' + esc(t) + "</button>"
          ).join("")
        : '<span class="slotHint">tap the parts below, in order</span>') +
      "</div></div>" +
      '<div class="tileTray">' +
      q.tiles.map((t, i) =>
        '<button class="tile" data-tile="' + i + '"' +
        (usedTile(i) ? " disabled" : "") + ">" + esc(t) + "</button>"
      ).join("") +
      "</div>" +
      '<button class="btn primary wide" id="checkBuild" style="margin-top:14px"' +
      (placed.length ? "" : " disabled") + ">Check</button>"
    );
  }

  /* Tiles are tracked by index so a repeated spelling is not double-spent. */
  function usedTile(i) {
    return state.usedIdx ? state.usedIdx.indexOf(i) !== -1 : false;
  }

  function bindBuild() {
    const view = state.view;
    if (!state.usedIdx) state.usedIdx = [];

    view.querySelectorAll("[data-tile]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (state.answered) return;
        const i = parseInt(btn.dataset.tile, 10);
        if (usedTile(i)) return;
        state.usedIdx.push(i);
        state.placed.push(state.q.tiles[i]);
        ctx.Ink.sound("pencil");
        render(view);
      });
    });

    view.querySelectorAll("[data-remove]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (state.answered) return;
        const at = parseInt(btn.dataset.remove, 10);
        state.placed.splice(at, 1);
        state.usedIdx.splice(at, 1);
        render(view);
      });
    });

    const check = document.getElementById("checkBuild");
    if (check) {
      check.addEventListener("click", () => {
        if (state.answered) return;
        state.answered = true;
        const correct = state.placed.join("") === state.q.answer.join("");

        ctx.Store.record(state.q.word, correct, { recall: true });
        if (correct) scoreCorrect();
        else scoreWrong(state.q.word);
        state.marks[state.round - 1] = correct ? "right" : "missed";
        const meme = memeFor(correct);
        ctx.Ink.sound(correct ? "right" : "wrong");
        refreshStatus(view);

        const panel = document.createElement("div");
        panel.className = "after";
        panel.innerHTML =
          '<div class="feedback ' + (correct ? "ok" : "no") + '"><span>' +
          (correct ? "Correct" : "It was " + ctx.esc(state.q.word)) + "</span></div>" +
          memeChip(meme, correct) +
          ctx.splitHTML(state.q.word, { showExamples: false, allowTeach: false });
        view.insertBefore(panel, document.getElementById("quitGame"));
        check.disabled = true;

        setTimeout(() => {
          if (!state || state.over) return;
          if (state.round >= BUILD_ROUNDS) return finish();
          state.usedIdx = [];
          nextQuestion();
          if (!state.over) render(view);
        }, correct ? 1100 : 2200);
      });
    }
  }

  /* ---------- results ---------- */

  function renderOver(view) {
    const esc = ctx.esc;
    const total = state.right + state.wrong;
    const pct = total ? Math.round((state.right / total) * 100) : 0;
    const game = GAMES.find(g => g.id === state.id);
    const rec = state.record || {};

    view.innerHTML =
      '<div class="result">' + (state.id === "survival"
        ? '<div class="doneNum">' + ctx.Ink.ring() + state.right + "</div><p>right before the erasers ran out</p>"
        : '<div class="doneNum">' + ctx.Ink.ring() + state.score + "</div><p>points</p>") +
      '<p class="penNote big">' + (rec.isBest ? "New best!" : "Best so far: " + (rec.best || 0)) + "</p>" +
      memeChip(gameOverMeme(pct, rec.isBest), rec.isBest || pct >= 50) +
      "</div>" +
      '<div class="statGrid">' +
      ctx.stat(state.right, "correct") +
      ctx.stat(state.wrong, "missed") +
      ctx.stat(pct + "%", "accuracy") +
      ctx.stat("×" + Math.min(state.bestCombo, COMBO_CAP), "best combo") +
      "</div>" +
      (state.missed.length
        ? '<h3 class="sectionTitle">Worth another look</h3><div class="list">' +
          state.missed.slice(0, 8).map(ctx.wordRow).join("") + "</div>"
        : "") +
      '<button class="btn primary wide" id="againGame" style="margin-top:14px">' +
      "Play " + esc(game.name) + " again</button>" +
      '<button class="btn wide" id="menuGame" style="margin-top:10px">All games</button>';

    document.getElementById("againGame").addEventListener("click", () => start(state.id, view));
    document.getElementById("menuGame").addEventListener("click", () => {
      stop();
      renderMenu(view);
    });
  }

  window.WordGames = { mount, render, stop };
})();
