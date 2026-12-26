/* node --test tests/browser.test.js      (needs Playwright)
 *
 * Drives the real app at phone size. Each test gets its own browser context, so
 * they run side by side. WS_URL points it at another copy, such as the live one. */
const { describe, test: one, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".woff2": "font/woff2" };
let server, browser, URL_;

function serve(edit) {
  return new Promise(done => {
    const s = http.createServer((req, res) => {
      const name = decodeURIComponent(req.url.split("?")[0]);
      const file = path.join(ROOT, name === "/" ? "index.html" : name);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      let body = fs.readFileSync(file);
      if (edit) body = edit(name, body);
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      res.end(body);
    }).listen(0, () => done(s));
  });
}

before(async () => {
  if (!process.env.WS_URL) server = await serve();
  URL_ = process.env.WS_URL || "http://localhost:" + server.address().port + "/";
  browser = await chromium.launch();
});
after(async () => { await browser.close(); if (server) server.close(); });

async function open(opts) {
  const o = opts || {};
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 375, height: 667 }, serviceWorkers: "block" }, o.context));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.problems = [];
  page.on("pageerror", e => page.problems.push(e.stack));
  page.on("console", m => { if (m.type() === "error") page.problems.push(m.text()); });
  if (o.seed) await ctx.addInitScript(o.seed);
  await page.goto(o.url || URL_);
  await page.waitForSelector("#startToday");
  return page;
}
async function close(page) {
  assert.deepStrictEqual(page.problems, []);
  await page.context().close();
}
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const settings = s => "localStorage.setItem('wordsplit.settings.v1', '" + JSON.stringify(s) + "')";

/* four at a time: quick, without starving the timers the app depends on */
describe("app", { concurrency: 4 }, () => {
const test = one;

["today", "synonyms", "analogies", "meaning", "word", "flashcards", "spell", "parts", "build"].forEach(mode =>
    test("study mode: " + mode, async () => {
      const page = await open({ seed: settings({ sessionLength: 10 }) });
      if (mode === "today") await page.click("#startToday");
      else {
        await page.click('[data-view="study"]');
        await page.click('[data-mode="' + mode + '"]');
      }
      let asked = 0;
      while (!(await page.$("#againBtn"))) {
        asked += 1;
        assert.ok(asked < 40, "never ends");
        assert.ok(await wide(page) <= 0, "scrolls sideways");
        if (await page.$(".flip")) {
          await page.click(".flip");
          await page.click(asked % 3 ? "#gotBtn" : "#missBtn");
          continue;
        }
        if (await page.$(".choice")) await page.click(".choice");
        else if (await page.$("#spellInput")) { await page.fill("#spellInput", "zzz"); await page.keyboard.press("Enter"); }
        else {
          for (let i = 0; i < 6; i++) {
            const tile = await page.$(".tileTray .tile:not(.placed):not(:disabled)");
            if (!tile || !(await page.$("#checkBuild:disabled"))) break;
            await tile.click();
          }
          await page.click("#checkBuild");
        }
        await page.waitForSelector(".nextBtn");
        assert.ok(await page.$(".choice.correct, .after"), "no explanation");
        await page.click(".nextBtn");
      }
      assert.match(await page.textContent(".doneNum"), /^\d+\/10$/);
      await page.click("#doneBtn");
      await close(page);
    }));

test("a missed word comes back in the same session, once", async () => {
  const page = await open({ seed: settings({ sessionLength: 10 }) });
  await page.click('[data-view="study"]');
  await page.click('[data-mode="meaning"]');
  const first = await page.textContent(".bigWord");
  for (const c of await page.$$(".choice")) {
    if (await page.$(".nextBtn")) break;
    await c.click();
    if (await page.$(".choice.wrong")) break;
  }
  const missed = !!(await page.$(".choice.wrong"));
  await page.click(".nextBtn");
  let seen = 0;
  while (!(await page.$("#againBtn"))) {
    if (await page.textContent(".bigWord") === first) seen += 1;
    await page.click(".choice");
    await page.click(".nextBtn");
  }
  assert.equal(seen, missed ? 1 : 0);
  await close(page);
});

test("practice test: skip, change, survive a reload, score", async () => {
  const page = await open();
  await page.click("#toTest");
  await page.click('[data-size="quick"]');
  await page.click(".choice >> nth=0");
  await page.click(".choice >> nth=2");
  assert.equal(await page.$$eval(".choice.picked", l => l.length), 1);
  await page.click("#testFlag");
  await page.click("#testNext");
  await page.click("#testNext");
  await page.reload();
  await page.click("#resumeTest");
  assert.equal(await page.textContent("#testGrid"), "3 of 10");
  await page.click("#testGrid");
  assert.equal(await page.$$eval(".testGrid .done", l => l.length), 1);
  assert.equal(await page.$$eval(".testGrid .flagged", l => l.length), 1);
  await page.click("#testDone");
  assert.match(await page.textContent(".doneNum"), /^(1|−0\.25)\/10$/);
  await page.click(".missed summary");
  assert.ok(await wide(page) <= 0);
  await page.click("#testAgain");
  assert.match(await page.textContent("#toTest"), /Last practice test/);
  await close(page);
});

test("practice test ends when time runs out", async () => {
  const page = await open();
  await page.click("#toTest");
  await page.click('[data-size="quick"]');
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 6 * 60000; });
  await page.waitForSelector(".doneNum");
  assert.equal(await page.textContent(".doneNum"), "0/10");
  await close(page);
});

test("looking words up", async () => {
  const page = await open();
  await page.click('[data-view="explore"]');
  const look = async w => { await page.fill("#splitInput", w); await page.keyboard.press("Enter"); await page.waitForTimeout(350); return page.textContent("#splitResult"); };
  assert.match(await look("benevolent"), /kind and generous/);
  assert.match(await look("duties"), /plural of/);
  assert.match(await look("benevolant"), /Did you mean:\s*benevolent/);
  assert.match(await look("blorption"), /Not/);
  const extra = await page.evaluate(() => window.WS_COMMON.split(" ").find(w => w.length === 7));
  assert.match(await look(extra), /Meaning:/i);
  assert.match(await look("<img src=x onerror=alert(1)>"), /Not|Letters|letters/);
  await close(page);
});

test("an answer is marked on the page, and Reduce Motion drops the confetti", async () => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await open({ context: { reducedMotion } });
    await page.click('[data-view="study"]');
    await page.click('[data-mode="meaning"]');
    const word = await page.textContent(".bigWord");
    await page.click('.choice[data-word="' + word + '"]');
    assert.equal(await page.locator(".choice.correct.picked svg.mark").count(), 1);
    assert.equal(await page.locator(".punch").count(), reducedMotion === "reduce" ? 0 : 1);
    await page.waitForFunction(() => !document.querySelector(".punch"));
    await page.click(".nextBtn");
    assert.equal(await page.locator(".answers .right").count(), 1);
    await close(page);
  }
});

test("a split word is cut into its parts, in order", async () => {
  const page = await open();
  await page.click('[data-view="explore"]');
  await page.fill("#splitInput", "incredible");
  await page.click("#splitGo");
  assert.equal((await page.locator(".pieceText").allTextContents()).join(""), "incredible");
  await page.waitForSelector(".pieces.cut");
  await close(page);
});

test("sounds can be turned off, and stay off", async () => {
  const page = await open();
  await page.click('[data-view="settings"]');
  await page.uncheck("#sounds");
  await page.reload();
  await page.click('[data-view="settings"]');
  assert.equal(await page.isChecked("#sounds"), false);
  await close(page);
});

test("links open and Back unwinds them", async () => {
  const page = await open();
  await page.click(".daily");
  await page.click(".piece");
  await page.click(".listItem[data-open]");
  await page.click("#backBtn");
  await page.click("#backBtn");
  await page.click("#backBtn");
  await page.waitForSelector("#startToday");
  await page.click('[data-view="explore"]');
  await page.click('[data-sub="words"]');
  await page.fill("#browseSearch", "gener");
  await page.click(".listItem[data-open]");
  await page.click("#backBtn");
  assert.equal(await page.inputValue("#browseSearch"), "gener");
  await page.click('[data-sub="roots"]');
  await page.waitForSelector(".listItem");
  await close(page);
});

test("pairs: meaning first, then build, then honest about neither", async () => {
  const page = await open();
  await page.click('[data-view="explore"]');
  await page.click('[data-sub="pairs"]');
  const ask = async (a, b) => { await page.fill("#pairA", a); await page.fill("#pairB", b); await page.keyboard.press("Enter"); await page.waitForTimeout(900); return page.textContent("#subview"); };
  assert.match(await ask("puppy", "dog"), /A puppy is a young dog/);
  assert.match(await ask("benevolent", "malevolent"), /prefix/i);
  assert.match(await ask("lawyer", "banana"), /No link found/);
  await close(page);
});

[0, 1, 2].forEach(n => test("game " + n, async () => {
    const page = await open();
    await page.click('[data-view="play"]');
    await page.click("[data-game] >> nth=" + n);
    const start = await page.$("#startGame");
    if (start) await start.click();
    for (let i = 0; i < 3; i++) {
      await page.waitForSelector(".choice:not(:disabled), .tile");
      const c = await page.$(".choice:not(:disabled)");
      if (!c) break;
      await c.click();
      await page.waitForTimeout(1200);
    }
    assert.ok(await wide(page) <= 0);
    await page.click('[data-view="today"]');
    await close(page);
  }));

test("correcting a split changes it everywhere", async () => {
  const page = await open();
  await page.click('[data-view="explore"]');
  await page.fill("#splitInput", "adamant");
  await page.keyboard.press("Enter");
  const before = await page.$$eval("#splitResult .piece", l => l.map(p => p.innerText).join());
  await page.click('#splitResult [data-teach="other"]');
  await page.click(".altPanel [data-pick]:not(.current) >> nth=1");
  await page.waitForTimeout(300);
  const now = await page.$$eval(".piece", l => l.map(p => p.innerText).join());
  assert.notEqual(now, before);
  await close(page);
});

test("settings save, and every tab fits a small phone in dark mode", async () => {
  const page = await open({ context: { viewport: { width: 320, height: 568 }, colorScheme: "dark" } });
  for (const v of ["study", "play", "explore", "settings", "today"]) {
    await page.click('[data-view="' + v + '"]');
    assert.ok(await wide(page) <= 0, v + " scrolls sideways");
  }
  await page.click('[data-view="settings"]');
  await page.selectOption("#dailyGoal", "40");
  await page.click(".credits summary");
  await page.reload();
  assert.match(await page.textContent(".goal"), /of 40/);
  await close(page);
});

test("works with no connection after one visit", async () => {
  const page = await open({ context: { serviceWorkers: "allow" } });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.context().setOffline(true);
  await page.reload();
  await page.click('[data-view="explore"]');
  const extra = await page.evaluate(() => window.WS_COMMON.split(" ").find(w => w.length === 8));
  await page.fill("#splitInput", extra);
  await page.keyboard.press("Enter");
  await page.waitForSelector("#splitResult .defText");
  const memes = await page.evaluate(async () => (await Promise.all(WordMemes.Library.credits().map(async c =>
    (await fetch(c.file)).status))).filter(s => s !== 200).length);
  assert.equal(memes, 0);
  await close(page);
});
});
