/* WordSplit — marks on the page.
 *
 * The app looks like a test paper, so its effects are what happens to one:
 * bubbles get filled in, answers get marked in pen, stars get stuck on, and a
 * hole punch supplies the confetti. Everything here is decoration. Nothing
 * waits for it, and with Reduce Motion on it simply appears.
 */
(function () {
  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let soundOn = () => true;

  /* ---------- drawings ---------- */

  const path = (cls, box, d) =>
    '<svg class="' + cls + '" viewBox="' + box + '" aria-hidden="true">' +
    d.map(x => '<path pathLength="1" d="' + x + '"/>').join("") + "</svg>";

  /* A headline word, sized so it never breaks across two lines. em: roughly
   * how wide this word sets, counted in ems. */
  function bigWord(safe, upper) {
    return '<div class="bigWord" style="--em:' + (safe.length * (upper ? 0.86 : 0.7)).toFixed(1) + '">' + safe + "</div>";
  }

  /* Three hands, so a column of filled bubbles does not look stamped. */
  const SCRIBBLES = [
    "M5 13 11 5 9.5 17 17 4 15.5 18 23 4 21.5 18 28.5 6 28 14",
    "M6 8 8 16 13 4.5 14 18 19 4 20 18.5 25 4.5 25.5 16 29.5 8",
    "M4.5 9 9 4 7.500 16.500 15 3.500 13.500 18.500 20.500 3.500 19 18 26.500 5 24.500 16.500 30 10"
  ];
  function bubble(letter, i) {
    return '<span class="bub"><b>' + letter + "</b>" +
      path("scrib", "0 0 34 22", [SCRIBBLES[(i || 0) % SCRIBBLES.length]]) + "</span>";
  }

  /* One answer row. attrs is ready-made HTML, already escaped. */
  function option(i, attrs, html) {
    return '<button class="choice" ' + attrs + ">" + bubble("ABCDEFGH"[i], i) +
      '<span class="optText"><span>' + html + "</span></span></button>";
  }

  const CHECK = ["M4 19C7 21 10 26 12 30 17 18 26 8 36 3"];
  const CROSS = ["M6 5C14 12 24 23 33 30", "M32 4C24 12 13 22 5 31"];
  const RING = ["M58 9C28 3 6 14 6 32 6 52 34 61 66 59 100 57 116 46 115 30 114 13 88 5 48 11"];
  const ring = () => path("ring", "0 0 122 66", RING);
  const STAR = "M20 2.5 25.2 13.6 37.3 15 28.4 23.3 30.8 35.3 20 29.3 9.2 35.3 11.6 23.3 2.7 15 14.8 13.6Z";
  function star(text) {
    return '<svg class="star" viewBox="0 0 40 40" aria-hidden="true"><path d="' + STAR + '"/>' +
      (text ? '<text x="20" y="25.5" text-anchor="middle">' + text + "</text>" : "") + "</svg>";
  }

  /* A classroom clock. The hand goes round once in the time allowed. */
  function clock(id, labelId, left, secs) {
    return '<div class="wallClock" id="' + id + '" style="--left:' + left + '">' +
      '<span id="' + labelId + '">' + secs + '</span><i class="face"><i class="hand"></i></i></div>';
  }

  /* ---------- marking an answer ---------- */

  function grade(btn, correct, picked) {
    btn.classList.add(correct ? "correct" : "wrong");
    if (picked) btn.classList.add("picked");
    if (correct || picked) {
      btn.insertAdjacentHTML("beforeend", path("mark", "0 0 40 34", correct ? CHECK : CROSS));
    }
    if (picked) {
      sound(correct ? "right" : "wrong");
      if (correct) punch(btn.querySelector(".bub"), 9);
    }
  }

  /* Paper dots out of a hole punch. */
  const DOTS = ["--hl-prefix", "--hl-root", "--hl-suffix", "--hl-good", "--form"];
  function punch(from, n) {
    if (still() || !from || !from.animate) return;
    const box = from.getBoundingClientRect();
    const host = document.createElement("div");
    host.className = "punch";
    host.style.left = box.left + box.width / 2 + "px";
    host.style.top = box.top + box.height / 2 + "px";
    document.body.appendChild(host);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const dot = document.createElement("i");
      dot.style.background = "var(" + DOTS[i % DOTS.length] + ")";
      host.appendChild(dot);
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const speed = 50 + Math.random() * (n > 20 ? 190 : 70);
      const x = Math.cos(angle) * speed;
      const y = Math.sin(angle) * speed;
      const time = 620 + Math.random() * 520;
      last = Math.max(last, time);
      const spin = "rotateX(" + (200 + Math.random() * 700) + "deg)";
      dot.animate([
        { transform: "translate(0,0) scale(.3)", opacity: 1 },
        { transform: "translate(" + x + "px," + y + "px) " + spin, opacity: 1, offset: 0.35, easing: "cubic-bezier(.4,0,1,1)" },
        { transform: "translate(" + x * 1.35 + "px," + (y + 190) + "px) rotateX(1000deg)", opacity: 0 }
      ], { duration: time, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" });
    }
    setTimeout(() => host.remove(), last + 60);
  }

  /* The split itself: the word starts whole, then its pieces slide apart and
   * get highlighted. Only when it fits one line, since the pieces have to
   * start out touching. */
  function cut(row) {
    if (still()) return;
    const texts = [...row.querySelectorAll(".pieceText")];
    const boxes = texts.map(t => t.getBoundingClientRect());
    if (boxes.length < 2 || !boxes[0].width || boxes.some(b => Math.abs(b.top - boxes[0].top) > 4)) return;
    row.classList.add("cut");
    let x = boxes[0].left;
    texts.forEach((t, i) => {
      const from = "translateX(" + (x - boxes[i].left) + "px)";
      x += boxes[i].width - boxes[i].height * 0.16;
      t.animate([{ transform: from }, { transform: from, offset: 0.42 }, { transform: "none" }],
        { duration: 620, easing: "cubic-bezier(.3,1.25,.5,1)" });
    });
  }
  const page = document.getElementById("view");
  if (page && window.MutationObserver) {
    new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1) return;
      (n.matches(".pieces") ? [n] : [...n.querySelectorAll(".pieces")]).forEach(r => {
        if (!r.matches(".quiz") && !r.closest("details:not([open])")) cut(r);
      });
    }))).observe(page, { childList: true, subtree: true });
  }

  /* A new page sliding in over the last one. */
  function turn(el) {
    const done = () => { el.classList.remove("turn"); el.parentNode.classList.remove("turning"); };
    done();
    void el.offsetWidth;
    el.classList.add("turn");
    el.parentNode.classList.add("turning"); /* no sideways scroll meanwhile */
    el.onanimationend = e => { if (e.target === el) done(); };
  }

  /* ---------- sounds ----------
   * Made on the spot from noise and a couple of tones, so there is nothing to
   * download. Quiet on purpose, and they mix with music rather than stop it. */

  let audio = null;
  let noise = null;
  function wake() {
    if (audio) return audio.state === "suspended" ? audio.resume() : null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (navigator.audioSession) navigator.audioSession.type = "ambient";
      audio = new Ctx();
      noise = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) { audio = null; }
    return null;
  }
  function scratch(at, length, pitch, loud) {
    const src = audio.createBufferSource();
    const band = audio.createBiquadFilter();
    const vol = audio.createGain();
    src.buffer = noise;
    band.type = "bandpass";
    band.frequency.value = pitch;
    band.Q.value = 1.1;
    vol.gain.setValueAtTime(0, at);
    vol.gain.linearRampToValueAtTime(loud, at + length * 0.3);
    vol.gain.linearRampToValueAtTime(0, at + length);
    src.connect(band).connect(vol).connect(audio.destination);
    src.start(at, Math.random() * 0.3, length + 0.02);
  }
  function tone(at, from, to, length, loud) {
    const osc = audio.createOscillator();
    const vol = audio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    vol.gain.setValueAtTime(loud, at);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(vol).connect(audio.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
  const PLAY = {
    pencil: t => [0, 0.06, 0.12].forEach(d => scratch(t + d, 0.055, 3400, 0.1)),
    right: t => { scratch(t, 0.05, 2600, 0.12); scratch(t + 0.07, 0.13, 3200, 0.12); tone(t + 0.1, 660, 664, 0.16, 0.07); tone(t + 0.19, 990, 994, 0.3, 0.07); },
    wrong: t => { scratch(t, 0.09, 1900, 0.13); scratch(t + 0.13, 0.09, 1900, 0.13); tone(t + 0.02, 190, 110, 0.2, 0.1); },
    snip: t => { scratch(t, 0.035, 5200, 0.16); scratch(t + 0.07, 0.045, 6400, 0.2); },
    star: t => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.07, f, f, 0.32, 0.06)),
    page: t => scratch(t, 0.2, 1500, 0.07)
  };
  function sound(name) {
    if (!soundOn() || !audio || audio.state !== "running") return;
    try { PLAY[name](audio.currentTime + 0.005); } catch (e) { /* a sound is never worth an error */ }
  }
  /* browsers only allow sound after a touch */
  ["pointerdown", "keydown"].forEach(e => window.addEventListener(e, () => { if (soundOn()) wake(); }, { passive: true }));

  window.WordInk = { bigWord, bubble, option, grade, punch, turn, star, ring, clock, sound, listen: fn => { soundOn = fn; } };
})();
