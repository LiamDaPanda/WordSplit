/* WordSplit — the peanut gallery.
 *
 * A reaction to every answer: a photo with a caption, or a drawn face and a
 * line of text when photos are turned off.
 *
 * Two rules the lines are written to:
 *  - a miss is never an insult. It teases the moment, not the person, and
 *    the streak-breaker lines are the only ones allowed to sting at all.
 *  - nothing here replaces information. The caption sits above the real
 *    feedback, never instead of it.
 */
(function () {
  /* Ordinary right answer. */
  const RIGHT = [
    { face: "grin", line: "Big brain energy" },
    { face: "cool", line: "Certified vocab moment" },
    { face: "smug", line: "Absolutely no notes" },
    { face: "grin", line: "The dictionary fears you" },
    { face: "cool", line: "Effortless. Suspiciously so." },
    { face: "smug", line: "Nailed it, obviously" },
    { face: "grin", line: "That's the one, chief" },
    { face: "cool", line: "Built different" },
    { face: "smug", line: "You knew that. Of course you knew that." },
    { face: "grin", line: "Vocabulary: acquired" },
    { face: "cool", line: "Smooth" },
    { face: "grin", line: "Correct, and a little smug about it" }
  ];

  /* Right answer while a streak is running. Index by how many in a row. */
  const STREAK = [
    { at: 3, face: "grin", line: "Three in a row. Warming up." },
    { at: 5, face: "cool", line: "Five straight. Save some for the test." },
    { at: 8, face: "cool", line: "Eight. The SSAT is filing a complaint." },
    { at: 12, face: "smug", line: "Twelve. This is just showing off now." },
    { at: 20, face: "smug", line: "Twenty. Genuinely, what are you doing here?" }
  ];

  /* First right answer after a miss. */
  const COMEBACK = [
    { face: "grin", line: "Redemption arc" },
    { face: "cool", line: "Back on the horse" },
    { face: "grin", line: "We do not speak of the last one" }
  ];

  /* Ordinary miss. */
  const WRONG = [
    { face: "dead", line: "Bruh." },
    { face: "cry", line: "Pain." },
    { face: "think", line: "Bold guess. Wrong, but bold." },
    { face: "dead", line: "Task failed successfully" },
    { face: "shock", line: "Not the one" },
    { face: "cry", line: "It's giving 'skipped that page'" },
    { face: "think", line: "Close. Well — adjacent." },
    { face: "dead", line: "This is fine." },
    { face: "shock", line: "The root is right there, buddy" },
    { face: "cry", line: "We've all been here" },
    { face: "think", line: "Confidently incorrect" },
    { face: "dead", line: "Respectfully: no" }
  ];

  /* Miss that ends a run worth mourning. */
  const BROKEN = [
    { at: 5, face: "shock", line: "And the streak dies here" },
    { at: 8, face: "cry", line: "Eight in a row, undone. Tragic." },
    { at: 12, face: "dead", line: "A twelve-streak walked so this could fall" }
  ];

  /* End of a study session, by percentage. */
  const SUMMARY = [
    { at: 95, face: "cool", line: "Flawless. Log off, you've won." },
    { at: 80, face: "smug", line: "Genuinely good at this" },
    { at: 60, face: "grin", line: "Solid. Rough edges, but solid." },
    { at: 40, face: "think", line: "Learning is happening. Slowly." },
    { at: 20, face: "cry", line: "Character development" },
    { at: 0, face: "dead", line: "We're going to pretend that didn't happen" }
  ];

  /* End of a game, by percentage. */
  const GAME_OVER = [
    { at: 90, face: "cool", line: "Someone has been studying" },
    { at: 70, face: "smug", line: "Respectable numbers" },
    { at: 50, face: "grin", line: "Middle of the pack, and proud" },
    { at: 30, face: "think", line: "It's a journey" },
    { at: 0, face: "dead", line: "Statistically, guessing would have gone better" }
  ];

  const BEST = [
    { face: "cool", line: "New best. Insufferable behaviour." },
    { face: "smug", line: "Record broken. Tell someone." },
    { face: "grin", line: "High score. You may gloat." }
  ];

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  /* Highest threshold at or below `value`; the tables are ordered high to low
   * for the summaries and low to high for the streaks, so each has its own. */
  function atMost(list, value) {
    for (const row of list) if (value >= row.at) return row;
    return null;
  }

  function atLeast(list, value) {
    let hit = null;
    for (const row of list) if (value >= row.at) hit = row;
    return hit;
  }

  /* An answer. `streak` is the run *including* this answer when right, and
   * the run this answer just ended when wrong. */
  function answer(correct, streak, hadMissed) {
    if (correct) {
      const milestone = atLeast(STREAK, streak || 0);
      if (milestone && streak === milestone.at) return milestone;
      if (hadMissed && streak === 1) return pick(COMEBACK);
      return pick(RIGHT);
    }
    const mourned = atLeast(BROKEN, streak || 0);
    if (mourned) return mourned;
    return pick(WRONG);
  }

  function summary(pct) {
    return atMost(SUMMARY, pct) || SUMMARY[SUMMARY.length - 1];
  }

  function gameOver(pct, isBest) {
    if (isBest) return pick(BEST);
    return atMost(GAME_OVER, pct) || GAME_OVER[GAME_OVER.length - 1];
  }

  /* ---------- the pictures ----------
   *
   * Photographs from Wikimedia Commons, under licences that allow sharing:
   * public domain, CC0, CC BY, CC BY-SA. Those last two ask for credit, so every
   * entry carries its author, licence and source, and Settings lists them all.
   * tools/fetch-memes.py downloads the set and refuses any other licence.
   *
   * plain: the caption is already in the picture, so show all of it and add
   * nothing. top: put the caption where it does not cover the joke. People can add their own as well; those stay on the device. */
  const BUILTIN = [
    { file: "memes/selfie.jpg", mood: "right", top: true,
      caption: "me when i know the root",
      title: "Monkey selfie",
      artist: "The macaque itself",
      license: "Public domain",
      source: "https://commons.wikimedia.org/wiki/File:Macaca_cropped_2.jpg" },
    { file: "memes/shiba.jpg", mood: "right",
      caption: "much vocab. very smart. wow.",
      title: "Shiba Inu",
      artist: "Wantiin",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:0O9A7873_%E6%8B%B7%E8%B4%9D.jpg" },
    { file: "memes/shibayell.jpg", mood: "right",
      caption: "LET'S GOOO",
      title: "Barking Shiba Inus",
      artist: "whity",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:2020-09-22_barking_Shiba_Inus.jpg" },
    { file: "memes/otter.jpg", mood: "right",
      caption: "too easy",
      title: "Sea otter, tongue out",
      artist: "Pacific Southwest Region USFWS",
      license: "Public domain",
      source: "https://commons.wikimedia.org/wiki/File:Celebrate_Sea_Otter_Awareness_Week!_(15259513562).jpg" },
    { file: "memes/otterhold.jpg", mood: "right",
      caption: "holding on to this one forever",
      title: "Sea otter and pup",
      artist: "NPS photo",
      license: "Public domain",
      source: "https://commons.wikimedia.org/wiki/File:A_sea_otter_floats_peacefully_on_its_back._(8eb19671-1dd8-b71b-0b26-b95026b7f95d).jpg" },
    { file: "memes/fennec.jpg", mood: "right",
      caption: "could do this asleep",
      title: "Fennec fox",
      artist: "Wildfeuer",
      license: "CC BY-SA 3.0",
      source: "https://commons.wikimedia.org/wiki/File:2009-03-07Vulpes_zerda016.jpg" },
    { file: "memes/moodeng.jpg", mood: "right",
      caption: "small. round. correct.",
      title: "Moo Deng",
      artist: "MGR ภาคกลาง ตะวันออก / MGR Online VDO",
      license: "CC BY 3.0",
      source: "https://commons.wikimedia.org/wiki/File:Moo_deng_%E0%B8%AB%E0%B8%A1%E0%B8%B9%E0%B9%80%E0%B8%94%E0%B9%89%E0%B8%87_(2024-09-10)_-_img_01.jpg" },
    { file: "memes/notbroken.jpg", mood: "right", plain: true,
      caption: "",
      title: "If not broken, y iz u fixing?",
      artist: "Doc Tropics, captioned by Microchip08",
      license: "CC BY-SA 3.0",
      source: "https://commons.wikimedia.org/wiki/File:Aalolcat_notbroken.jpg" },
    { file: "memes/sloth.jpg", mood: "right",
      caption: "took my time. got it right.",
      title: "Sloth",
      artist: "Nortondefeis",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Bicho-pregui%C3%A7a_(Folivora).jpg" },
    { file: "memes/raccoons.jpg", mood: "right",
      caption: "we knew that. both of us.",
      title: "Two raccoons",
      artist: "Ksenia3949",
      license: "CC BY-SA 3.0",
      source: "https://commons.wikimedia.org/wiki/File:3a7494fb935f47e1d80e804671e8605a.jpg" },
    { file: "memes/prairiedog.jpg", mood: "right",
      caption: "big word. bigger brain.",
      title: "Prairie dog",
      artist: "Paulbat4926",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Black_Tailed_Prairie_Dog_Greycliff_Montana_2007.jpg" },
    { file: "memes/grumpy.jpg", mood: "wrong",
      caption: "no.",
      title: "Grumpy Cat",
      artist: "Gage Skidmore",
      license: "CC BY-SA 3.0",
      source: "https://commons.wikimedia.org/wiki/File:Grumpy_Cat_by_Gage_Skidmore.jpg" },
    { file: "memes/seriouscat.jpg", mood: "wrong", plain: true,
      caption: "",
      title: "Serious Cat",
      artist: "Paulo Ordoveza",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:CatLolCatExample.jpg" },
    { file: "memes/nowwhat.jpg", mood: "wrong", plain: true,
      caption: "",
      title: "Now what..?",
      artist: "Guyon Morée, captioned by Yuval Y",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Now_what_kitty.jpg" },
    { file: "memes/manul.jpg", mood: "wrong",
      caption: "i saw that",
      title: "Pallas's cat",
      artist: "Henry Söderlund",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Otocolobus_manul_by_Henry_S%C3%B6derlund.jpg" },
    { file: "memes/shoebill.jpg", mood: "wrong",
      caption: "he is judging that answer",
      title: "Shoebill",
      artist: "Eric Inafuku",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Balaeniceps_rex_-East_Africa-8.jpg" },
    { file: "memes/meerkat.jpg", mood: "wrong",
      caption: "sorry, it means WHAT",
      title: "Meerkat",
      artist: "Luiz Pantoja",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:-i---i-_(6087261544).jpg" },
    { file: "memes/closed.jpg", mood: "wrong", top: true,
      caption: "brain is closed today",
      title: "Shiba Inu with a closed sign",
      artist: "lazyshirley",
      license: "CC BY-SA 2.0",
      source: "https://commons.wikimedia.org/wiki/File:2008-01-13_a_Shiba_Inu_in_Tainan.jpg" },
    { file: "memes/raccoonyell.jpg", mood: "wrong",
      caption: "WHAT DO YOU MEAN NO",
      title: "Yawning raccoon",
      artist: "zoofanatic",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:-3340-_Yawning_raccoon_(26247775177).jpg" },
    { file: "memes/moodengfloor.jpg", mood: "wrong",
      caption: "i live on the floor now",
      title: "Moo Deng, lying down",
      artist: "MGR ภาคกลาง ตะวันออก / MGR Online VDO",
      license: "CC BY 3.0",
      source: "https://commons.wikimedia.org/wiki/File:Moo_deng_%E0%B8%AB%E0%B8%A1%E0%B8%B9%E0%B9%80%E0%B8%94%E0%B9%89%E0%B8%87_(2024-09-14)_-_img.jpg" },
    { file: "memes/owl.jpg", mood: "wrong",
      caption: "read. the. root.",
      title: "Burrowing owl",
      artist: "icooke",
      license: "CC BY-SA 2.0",
      source: "https://commons.wikimedia.org/wiki/File:-i---i-_(3042813244).jpg" },
    { file: "memes/hedgehog.jpg", mood: "wrong",
      caption: "aaaaaaaaaa",
      title: "Yawning hedgehog",
      artist: "e29616",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:A_Yawn_of_My_Hedgehog_(2).jpg" },
    { file: "memes/rainraccoon.jpg", mood: "wrong",
      caption: "we move on",
      title: "Raccoon in the rain",
      artist: "Kate Perez",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:A_Raccoon_in_the_rain.jpg" },
    { file: "memes/retriever.jpg", mood: "right",
      caption: "good. very good.",
      title: "Golden retriever, tongue out",
      artist: "David Locke",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Golden_Retriever_with_tongue_out.jpg" },
    { file: "memes/bouncing.jpg", mood: "right",
      caption: "vocabulary acquired",
      title: "Maltipoo mid-bounce",
      artist: "Rhododendrites",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Maltipoo_dog_bouncing_(11875).jpg" },
    { file: "memes/tongueout.jpg", mood: "right",
      caption: "correct, obviously",
      title: "Dog, tongue slightly out",
      artist: "Rhododendrites",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Dog_sticking_its_tongue_out_a_little_bit_(24044).jpg" },
    { file: "memes/puppy.jpg", mood: "right",
      caption: "first try. no notes.",
      title: "Labradoodle puppy, yawning",
      artist: "Wolfmann",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Mixed-breed_dog_Labradoodle_Miniature_poodle_puppy_6_weeks_outdoors_grass_yawn_open_mouth_(hund_blandingsrase_puddel-valp_p%C3%A5_gress_gjesper_med_%C3%A5pen_munn)_Tj%C3%B8me_Norway_2022-06_DSC06973.jpg" },
    { file: "memes/istanbul.jpg", mood: "right",
      caption: "this is effortless for me",
      title: "Cat in Istanbul",
      artist: "Alexey Komarov",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:A_feral_cat_in_Istanbul-2014-01-23-2.jpg" },
    { file: "memes/outraged.jpg", mood: "wrong",
      caption: "absolutely not",
      title: "Cat, mid-yawn",
      artist: "Uli Herrmann",
      license: "CC BY-SA 2.0",
      source: "https://commons.wikimedia.org/wiki/File:2008-08-20_IMG_1883_Cat_just_yawning.jpg" },
    { file: "memes/badouzi.jpg", mood: "wrong",
      caption: "i was so sure",
      title: "Yawning cat at Badouzi",
      artist: "shih-chen yang",
      license: "CC BY-SA 2.0",
      source: "https://commons.wikimedia.org/wiki/File:2017-02-05_Yawning_cat_at_Badouzi.jpg" },
    { file: "memes/deadpan.jpg", mood: "wrong",
      caption: "unimpressed. mostly with myself.",
      title: "Tabby in a box",
      artist: "Famartin",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:2020-11-11_21_50_05_A_tabby_cat_yawning_while_lying_in_a_box_in_the_Franklin_Farm_section_of_Oak_Hill,_Fairfax_County,_Virginia.jpg" },
    { file: "memes/sneer.jpg", mood: "wrong",
      caption: "confidently incorrect",
      title: "Cat in the grass",
      artist: "Thomas Bresson",
      license: "CC BY 4.0",
      source: "https://commons.wikimedia.org/wiki/File:2021-04-03_16-39-15_chat.jpg" },
    { file: "memes/ava.jpg", mood: "wrong",
      caption: "pain.",
      title: "Ava, yawning",
      artist: "WoIfgang de Groot",
      license: "CC0",
      source: "https://commons.wikimedia.org/wiki/File:Ava_Yawning.jpg" },
    { file: "memes/bart.jpg", mood: "wrong",
      caption: "that is not what it means",
      title: "Bart",
      artist: "dcJohn from Live in DC, Work in Baltimore",
      license: "CC BY 2.0",
      source: "https://commons.wikimedia.org/wiki/File:Bart_-_Flickr_-_dcJohn.jpg" },
    { file: "memes/blini.jpg", mood: "wrong",
      caption: "we do not speak of this",
      title: "Blini",
      artist: "Pancakeman88",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Blini58673737.jpg" },
    { file: "memes/panda.jpg", mood: "right",
      caption: "correct. snack earned.",
      title: "A happy panda",
      artist: "Ashley98lee",
      license: "CC BY 4.0",
      source: "https://commons.wikimedia.org/wiki/File:A_Happy_Panda.jpg" },
    { file: "memes/fubao.jpg", mood: "right",
      caption: "that is the one",
      title: "Fubao",
      artist: "JY Kiki",
      license: "CC BY 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Fubao_Panda.jpg" },
    { file: "memes/redpanda.jpg", mood: "right",
      caption: "saw the root immediately",
      title: "Red panda",
      artist: "no rights reserved",
      license: "CC0",
      source: "https://commons.wikimedia.org/wiki/File:Chinese_Red_Panda_523440542.jpg" },
    { file: "memes/curiousred.jpg", mood: "right",
      caption: "and it was easy",
      title: "Red panda, Langtang National Park",
      artist: "Sunuwargr",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Curious_Red_Panda_in_Langtang_National_Park.jpg" },
    { file: "memes/quokka.jpg", mood: "right",
      caption: "certified word haver",
      title: "Curious quokka",
      artist: "Matthew.crompton",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Curious_Quokka.jpg" },
    { file: "memes/acrobat.jpg", mood: "wrong",
      caption: "everything is fine",
      title: "Giant panda, up a tree",
      artist: "Marian78ro",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Acrobatics_giant_Panda.jpg" },
    { file: "memes/capybara.jpg", mood: "wrong",
      caption: "unbothered. still wrong.",
      title: "Capybara by the river",
      artist: "Giles Laurent",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:046_Capybara_by_the_river_in_Encontro_das_%C3%81guas_State_Park_Photo_by_Giles_Laurent.jpg" },
    { file: "memes/ipe.jpg", mood: "wrong",
      caption: "walking it off",
      title: "Capybara and pink ip\u00ea trees",
      artist: "Giles Laurent",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:028_Capybara_and_Pink_Ip%C3%AA_trees_in_Encontro_das_%C3%81guas_State_Park_Photo_by_Giles_Laurent.jpg" },
  ];

  const DB_NAME = "wordsplit-memes";
  const STORE = "memes";
  let db = null;
  let loaded = [];
  let onChange = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      if (db) return resolve(db);
      if (!window.indexedDB) return reject(new Error("no indexeddb"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) {
          d.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(mode) {
    return openDB().then(d => d.transaction(STORE, mode).objectStore(STORE));
  }

  function request(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /* Object URLs are minted once per record and held for the life of the page,
   * so a card can be rendered synchronously from a string of HTML. */
  function decorate(rec) {
    return {
      id: rec.id,
      mood: rec.mood || "any",
      caption: rec.caption || "",
      name: rec.name || "",
      url: URL.createObjectURL(rec.blob)
    };
  }

  function load() {
    return tx("readonly")
      .then(store => request(store.getAll()))
      .then(rows => {
        loaded.forEach(m => URL.revokeObjectURL(m.url));
        loaded = rows.map(decorate);
        if (onChange) onChange(loaded);
        return loaded;
      })
      .catch(() => {
        /* private mode, or storage refused — the captions still work */
        loaded = [];
        return loaded;
      });
  }

  function add(blob, opts) {
    const o = opts || {};
    const rec = {
      blob,
      mood: o.mood || "any",
      caption: o.caption || "",
      name: o.name || "",
      added: Date.now()
    };
    return tx("readwrite").then(store => request(store.add(rec))).then(load);
  }

  function update(id, patch) {
    return tx("readwrite")
      .then(store => request(store.get(id)).then(rec => {
        if (!rec) return null;
        return request(store.put(Object.assign(rec, patch)));
      }))
      .then(load);
  }

  function remove(id) {
    return tx("readwrite").then(store => request(store.delete(id))).then(load);
  }

  function clear() {
    return tx("readwrite").then(store => request(store.clear())).then(load);
  }

  function list() {
    return loaded.slice();
  }

  /* A meme for this outcome, or null when the library has nothing that fits.
   * "any" images are eligible either way, so one uploaded meme still shows. */
  /* User images and the built-in photos draw from one pool, so adding your
   * own dilutes the built-ins rather than replacing them — unless you say
   * otherwise, which is what `useBuiltins` is for. */
  function pickImage(correct, useBuiltins) {
    const want = correct ? "right" : "wrong";
    const pool = useBuiltins === false ? [] : BUILTIN.map(b => ({
      id: "builtin:" + b.file,
      mood: b.mood,
      caption: b.caption,
      plain: !!b.plain,
      top: !!b.top,
      url: b.file,
      builtin: true
    }));
    const fits = pool.concat(loaded)
      .filter(m => m.mood === want || m.mood === "any");
    if (!fits.length) return null;
    return fits[Math.floor(Math.random() * fits.length)];
  }

  function licenseUrl(name) {
    const m = name.match(/^CC (BY(?:-SA)?) (\d\.\d)/);
    if (m) return "https://creativecommons.org/licenses/" + m[1].toLowerCase() + "/" + m[2] + "/";
    return name === "CC0" ? "https://creativecommons.org/publicdomain/zero/1.0/"
      : "https://creativecommons.org/publicdomain/mark/1.0/";
  }

  function credits() {
    return BUILTIN.map(b => ({
      title: b.title, artist: b.artist,
      file: b.file, license: b.license, licenseUrl: licenseUrl(b.license), source: b.source
    }));
  }

  /* Images are capped so one enormous screenshot cannot eat the device
   * storage budget and take the word lists down with it. */
  const MAX_BYTES = 4 * 1024 * 1024;

  function fromFile(file, opts) {
    if (!file || file.size > MAX_BYTES) {
      return Promise.reject(new Error("Image is over 4MB"));
    }
    if (!/^image\//.test(file.type)) {
      return Promise.reject(new Error("That is not an image"));
    }
    return add(file, Object.assign({ name: file.name }, opts));
  }

  /* Fetching someone else's image needs their server to allow it. When it
   * refuses there is nothing to be done from a page, so say so plainly
   * rather than failing silently — saving the image and picking the file
   * always works. */
  function fromURL(url, opts) {
    return fetch(url, { mode: "cors" })
      .then(res => {
        if (!res.ok) throw new Error("Server said " + res.status);
        return res.blob();
      })
      .then(blob => {
        if (!/^image\//.test(blob.type)) throw new Error("That URL is not an image");
        if (blob.size > MAX_BYTES) throw new Error("Image is over 4MB");
        return add(blob, Object.assign({ name: url.split("/").pop() }, opts));
      })
      .catch(err => {
        const msg = /Failed to fetch|NetworkError|CORS/i.test(String(err && err.message))
          ? "That site will not hand the image to another page. Save it, then add the file."
          : err.message || "Could not fetch that";
        throw new Error(msg);
      });
  }

  const Library = {
    load, list, add, update, remove, clear, credits,
    fromFile, fromURL, pick: pickImage,
    builtinCount: BUILTIN.length,
    get count() { return loaded.length; },
    set onChange(fn) { onChange = fn; }
  };

  window.WordMemes = { answer, summary, gameOver, Library };
})();
