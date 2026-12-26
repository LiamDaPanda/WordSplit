/* WordSplit — settings and progress, persisted to localStorage.
 * How long each word will be remembered is estimated by FSRS (see "memory").
 */
(function () {
  const SETTINGS_KEY = "wordsplit.settings.v1";
  const PROGRESS_KEY = "wordsplit.progress.v1";
  const STATS_KEY = "wordsplit.stats.v1";
  const GAMES_KEY = "wordsplit.games.v1";
  const TESTS_KEY = "wordsplit.tests.v1";

  const DEFAULT_SETTINGS = {
    sessionLength: 20,
    theme: "system",
    showHints: true,
    speakWords: false,
    autoAdvanceMs: 0,
    dailyGoal: 20,
    sounds: true,
    adaptiveSplit: true,
    memes: true,
    builtinMemes: true,
    /* Seconds per question. The Upper Level SSAT verbal section is 60
     * questions in 30 minutes, so 30 is the real pace. 0 turns it off. */
    questionSeconds: 30
  };

  const DAY = 86400000;

  /* ---------- memory ----------
   *
   * FSRS-4.5, the open scheduler used by Anki, with its published default
   * parameters. Every word has a stability (days until recall falls to 90%)
   * and a difficulty (1-10). Getting a word right just as it was fading makes
   * it last much longer; getting it right a minute after seeing it proves
   * little, and the maths knows the difference. The old version moved words
   * through fixed boxes and could not tell those two apart.
   * https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm
   */
  const P = [0.5701, 1.4436, 4.1386, 10.9355, 5.1443, 1.2006, 0.8627, 0.0362, 1.629,
    0.1342, 1.0166, 2.1174, 0.0839, 0.3204, 1.4676, 0.219, 2.8237];
  const MISS = 1;
  const HARD = 2;
  const GOOD = 3;
  const EASY = 4;
  const between = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
  const firstDifficulty = g => between(1, P[4] - (g - 3) * P[5], 10);

  function fade(days, stability) {
    return Math.pow(1 + (19 / 81) * Math.max(0, days) / stability, -0.5);
  }

  function step(e, grade, now) {
    if (!e.s) {
      return { s: P[grade - 1], d: firstDifficulty(grade) };
    }
    const r = fade((now - (e.last || now)) / DAY, e.s);
    const d = between(1, P[7] * P[4] + (1 - P[7]) * (e.d - P[6] * (grade - 3)), 10);
    if (grade === MISS) {
      const s = P[11] * Math.pow(e.d, -P[12]) * (Math.pow(e.s + 1, P[13]) - 1) * Math.exp(P[14] * (1 - r));
      return { s: between(0.1, Math.min(s, e.s), 3650), d };
    }
    const bonus = grade === HARD ? P[15] : grade === EASY ? P[16] : 1;
    const grow = Math.exp(P[8]) * (11 - e.d) * Math.pow(e.s, -P[9]) * (Math.exp(P[10] * (1 - r)) - 1) * bonus;
    return { s: between(0.1, e.s * (1 + grow), 3650), d };
  }

  /* Words studied under the old boxes keep their history: the box's interval
   * was a guess at the same quantity. */
  const OLD_BOX_DAYS = [0.4, 1, 2, 4, 8, 16, 32];
  function adopt(e) {
    if (e.seen && !e.s) {
      e.s = OLD_BOX_DAYS[e.box] || 0.4;
      e.d = between(1, 4 + 5 * (e.wrong / e.seen), 10);
    }
    return e;
  }

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  let settings = Object.assign({}, DEFAULT_SETTINGS, read(SETTINGS_KEY, {}));
  let progress = read(PROGRESS_KEY, {});
  Object.keys(progress).forEach(w => adopt(progress[w]));
  let stats = Object.assign(
    { studied: 0, correct: 0, streak: 0, lastDay: null, days: [] },
    read(STATS_KEY, {})
  );
  let games = read(GAMES_KEY, {});

  function getSettings() {
    return Object.assign({}, settings);
  }

  function setSetting(key, value) {
    settings[key] = value;
    write(SETTINGS_KEY, settings);
  }

  function entry(word) {
    return progress[word] || { box: 0, due: 0, seen: 0, right: 0, wrong: 0 };
  }

  function isDue(word, now) {
    const e = progress[word];
    if (!e) return true;
    return e.due <= (now || Date.now());
  }

  /* Records one answer.
   *   how.recall  produced from memory (typed, built) rather than recognised
   *   how.slow    right, but only just inside the time
   *   how.hinted  right with help on screen
   *   how.mixup   the word whose answer was picked instead */
  function record(word, correct, how) {
    const h = how || {};
    const now = Date.now();
    const e = entry(word);
    const grade = !correct ? MISS : h.slow || h.hinted ? HARD : h.recall ? EASY : GOOD;
    if (!e.seen) noteFirst(word, correct, h);
    Object.assign(e, step(e, grade, now));
    e.seen += 1;
    if (correct) e.right += 1;
    else {
      e.wrong += 1;
      if (h.mixup && h.mixup !== word) {
        e.mix = e.mix || {};
        e.mix[h.mixup] = (e.mix[h.mixup] || 0) + 1;
      }
    }
    e.last = now;
    e.due = now + Math.max(correct ? 1 : 0.007, correct ? e.s : 0) * DAY;
    progress[word] = e;
    write(PROGRESS_KEY, progress);

    touch(correct);
  }

  /* Counts an answer toward the day, whether or not it was about one word. */
  function touch(correct) {
    stats.studied += 1;
    if (correct) stats.correct += 1;
    touchDay();
    stats.today = (stats.today || 0) + 1;
    stats.log = stats.log || {};
    stats.log[stats.lastDay] = stats.today;
    const kept = Object.keys(stats.log).sort().slice(-120);
    if (kept.length < Object.keys(stats.log).length) {
      stats.log = Object.fromEntries(kept.map(k => [k, stats.log[k]]));
    }
    write(STATS_KEY, stats);
  }

  /* First tries are the only clean evidence of what someone knew before the
   * app taught them, so they are tallied by how rare the word is. */
  let tierOf = () => 0;
  function noteFirst(word, correct, h) {
    if (h.recall || !h.options) return;
    const t = tierOf(word);
    stats.first = stats.first || {};
    const row = stats.first[t] || [0, 0, 0];
    stats.first[t] = [row[0] + (correct ? 1 : 0), row[1] + 1, row[2] + 1 / h.options];
  }

  /* The day is the student's, not Greenwich's. Counting in UTC ended a streak
   * at dinner time in California. */
  function dayKey(time) {
    const d = new Date(time);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }
  function dayBefore(key) {
    const [y, m, d] = key.split("-").map(Number);
    return dayKey(new Date(y, m - 1, d - 1, 12).getTime());
  }

  function touchDay() {
    const today = dayKey(Date.now());
    if (stats.lastDay === today) return;
    stats.streak = stats.lastDay === dayBefore(today) ? (stats.streak || 0) + 1 : 1;
    stats.lastDay = today;
    stats.today = 0;
    stats.days = (stats.days || []).concat([today]).slice(-120);
  }

  function getStats() {
    const today = dayKey(Date.now());
    const alive = stats.lastDay === today || stats.lastDay === dayBefore(today);
    return Object.assign({}, stats, {
      streak: alive ? stats.streak : 0,
      today: stats.lastDay === today ? stats.today || 0 : 0,
      log: Object.assign({}, stats.log)
    });
  }

  /* Chance the word would be remembered right now, or null if never seen. */
  function recall(word, now) {
    const e = progress[word];
    if (!e || !e.seen) return null;
    return fade(((now || Date.now()) - e.last) / DAY, e.s);
  }

  /* ---------- practice tests ---------- */
  let tests = read(TESTS_KEY, []);
  function getTests() {
    return tests.slice();
  }
  function recordTest(result) {
    tests = tests.concat([result]).slice(-30);
    write(TESTS_KEY, tests);
  }

  /* Per-game high scores. Returns whether this run beat the record so the
   * results screen can say so. */
  function getGameStats() {
    return Object.assign({}, games);
  }

  function recordGame(id, value) {
    const prev = games[id] || { best: 0, played: 0, last: 0 };
    const isBest = value > prev.best;
    games[id] = {
      best: Math.max(prev.best, value),
      played: prev.played + 1,
      last: value
    };
    write(GAMES_KEY, games);
    return { best: games[id].best, isBest, played: games[id].played };
  }

  function getProgress() {
    return progress;
  }

  /* Rough mastery bands used by the browser and stats views. */
  function level(word) {
    const e = progress[word];
    if (!e || !e.seen) return "new";
    if (e.s >= 21) return "mastered";
    if (e.s >= 3) return "learning";
    return "shaky";
  }

  function summary(words) {
    const out = { new: 0, shaky: 0, learning: 0, mastered: 0, due: 0 };
    const now = Date.now();
    words.forEach(w => {
      out[level(w)] += 1;
      if (progress[w] && progress[w].due <= now) out.due += 1;
    });
    return out;
  }

  function resetProgress() {
    progress = {};
    stats = { studied: 0, correct: 0, streak: 0, lastDay: null, days: [] };
    games = {};
    tests = [];
    write(TESTS_KEY, tests);
    write(PROGRESS_KEY, progress);
    write(STATS_KEY, stats);
    write(GAMES_KEY, games);
  }

  window.WordStore = {
    getSettings,
    setSetting,
    entry,
    isDue,
    record,
    recall,
    touch,
    fade,
    setTiers: fn => { tierOf = fn; },
    dayKey,
    getTests,
    recordTest,
    getStats,
    getGameStats,
    recordGame,
    getProgress,
    level,
    summary,
    resetProgress,
    DEFAULT_SETTINGS
  };
})();
